import { pool } from "./db";

export async function runReconciliation() {
  const client = await pool.connect();
  const started = new Date();
  let runId = 0;
  try {
    await client.query("BEGIN");
    await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await client.query("SELECT name FROM job_locks WHERE name='reconciliation' FOR UPDATE NOWAIT");
    const run = await client.query(
      "INSERT INTO reconciliation_runs(started_at,status) VALUES(now(),'running') RETURNING id"
    );
    runId = run.rows[0].id;

    const problems: { checkName: string; entityId: string | null; expected: string; actual: string }[] = [];

    const totals = await client.query(
      `SELECT COALESCE(sum(amount) FILTER (WHERE direction='debit'),0)::bigint debit_total,
              COALESCE(sum(amount) FILTER (WHERE direction='credit'),0)::bigint credit_total
       FROM ledger_entries`
    );
    if (totals.rows[0].debit_total !== totals.rows[0].credit_total) {
      problems.push({ checkName: "everything_balances", entityId: null, expected: totals.rows[0].credit_total, actual: totals.rows[0].debit_total });
    }

    const transfers = await client.query(
      `SELECT t.id,
              COALESCE(sum(le.amount) FILTER (WHERE le.direction='debit'),0)::bigint debits,
              COALESCE(sum(le.amount) FILTER (WHERE le.direction='credit'),0)::bigint credits
       FROM transfers t LEFT JOIN ledger_entries le ON le.transfer_id=t.id
       GROUP BY t.id
       HAVING COALESCE(sum(le.amount) FILTER (WHERE le.direction='debit'),0) <>
              COALESCE(sum(le.amount) FILTER (WHERE le.direction='credit'),0)`
    );
    for (const row of transfers.rows) {
      problems.push({ checkName: "transfer_balances", entityId: row.id, expected: row.credits, actual: row.debits });
    }

    const balances = await client.query(
      `SELECT a.id,a.balance,
              COALESCE(sum(CASE WHEN le.direction='credit' THEN le.amount ELSE -le.amount END),0)::bigint computed
       FROM accounts a LEFT JOIN ledger_entries le ON le.account_id=a.id
       GROUP BY a.id,a.balance
       HAVING a.balance <> COALESCE(sum(CASE WHEN le.direction='credit' THEN le.amount ELSE -le.amount END),0)`
    );
    for (const row of balances.rows) {
      problems.push({ checkName: "stored_balance", entityId: row.id, expected: row.computed, actual: row.balance });
    }

    const overdrafts = await client.query(
      `SELECT a.id,
              COALESCE(sum(CASE WHEN le.direction='credit' THEN le.amount ELSE -le.amount END),0)::bigint computed
       FROM accounts a JOIN wallets w ON w.id=a.wallet_id
       LEFT JOIN ledger_entries le ON le.account_id=a.id
       GROUP BY a.id
       HAVING COALESCE(sum(CASE WHEN le.direction='credit' THEN le.amount ELSE -le.amount END),0) < 0`
    );
    for (const row of overdrafts.rows) {
      problems.push({ checkName: "no_overdraft", entityId: row.id, expected: ">=0", actual: row.computed });
    }

    const orphanTransfers = await client.query(
      "SELECT t.id FROM transfers t LEFT JOIN ledger_entries le ON le.transfer_id=t.id WHERE le.id IS NULL AND t.status NOT IN ('held','rejected','pending')"
    );
    for (const row of orphanTransfers.rows) {
      problems.push({ checkName: "orphan_transfer", entityId: row.id, expected: "at least one ledger entry", actual: "none" });
    }
    const orphanEntries = await client.query(
      "SELECT le.id FROM ledger_entries le LEFT JOIN transfers t ON t.id=le.transfer_id WHERE t.id IS NULL"
    );
    for (const row of orphanEntries.rows) {
      problems.push({ checkName: "orphan_entry", entityId: row.id, expected: "transfer exists", actual: "none" });
    }

    for (const problem of problems) {
      await client.query(
        "INSERT INTO reconciliation_problems(run_id,check_name,entity_id,expected,actual) VALUES($1,$2,$3,$4,$5)",
        [runId, problem.checkName, problem.entityId, problem.expected, problem.actual]
      );
    }
    await client.query(
      "UPDATE reconciliation_runs SET ended_at=now(),status=$1,problem_count=$2,transfer_count=(SELECT count(*) FROM transfers),ledger_count=(SELECT count(*) FROM ledger_entries) WHERE id=$3",
      [problems.length ? "problems_found" : "passed", problems.length, runId]
    );
    await client.query("COMMIT");
    return { id: runId, started_at: started.toISOString(), ended_at: new Date().toISOString(), status: problems.length ? "problems_found" : "passed", problem_count: problems.length, problems };
  } catch (error: any) {
    await client.query("ROLLBACK");
    if (error.code === "55P03") return { status: "skipped", reason: "Another reconciliation run holds the lock" };
    throw error;
  } finally {
    client.release();
  }
}
