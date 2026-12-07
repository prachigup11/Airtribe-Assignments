import express, { NextFunction, Request, Response } from "express";
import { randomUUID } from "crypto";
import { PoolClient } from "pg";
import { getSystemActorId, pool, runIdempotent } from "./db";

export const app = express();
app.use(express.json());

function error(code: string, message: string, status = 400) {
  const e: any = new Error(message);
  e.status = status;
  e.code = code;
  return e;
}

function requireIdempotency(req: Request) {
  const key = req.header("Idempotency-Key");
  if (!key || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
    throw error("IDEMPOTENCY_KEY_REQUIRED", "A valid UUID Idempotency-Key header is required", 400);
  }
  return key;
}

function positiveId(value: unknown, name: string): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw error("VALIDATION_ERROR", `${name} must be a positive integer`);
  return id;
}

function amountPaise(value: unknown): number {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw error("VALIDATION_ERROR", "amount must be a positive integer number of paise");
  }
  return amount;
}

async function assertWalletOwner(client: PoolClient, userId: number, walletId: number) {
  const result = await client.query("SELECT id FROM wallets WHERE id=$1 AND user_id=$2", [walletId, userId]);
  if (!result.rowCount) throw error("NOT_FOUND", "Wallet not found for this user", 404);
}

async function addAudit(client: PoolClient, transferId: number, oldStatus: string | null, newStatus: string, changedBy: string) {
  await client.query(
    "INSERT INTO transfer_status_audit(transfer_id,old_status,new_status,changed_by) VALUES($1,$2,$3,$4)",
    [transferId, oldStatus, newStatus, changedBy]
  );
}

async function applyFraud(client: PoolClient, amount: number, sourceWalletId: number | null) {
  const rules = await client.query("SELECT * FROM risk_rules WHERE enabled=true");
  for (const rule of rules.rows) {
    if (rule.code === "large_transfer" && amount >= rule.threshold) {
      return rule;
    }
    if (rule.code === "high_velocity" && sourceWalletId) {
      const count = await client.query(
        "SELECT count(*)::int count FROM transfers WHERE source_wallet_id=$1 AND created_at >= now()-interval '10 minutes'",
        [sourceWalletId]
      );
      if (count.rows[0].count >= rule.threshold) return rule;
    }
  }
  return null;
}

async function executeTransfer(
  client: PoolClient,
  userId: number,
  type: string,
  amount: number,
  sourceWalletId: number | null,
  destinationWalletId: number | null,
  note: string | null = null,
  reversesTransferId: number | null = null
) {
  if (sourceWalletId) await assertWalletOwner(client, userId, sourceWalletId);
  if (destinationWalletId) await assertWalletOwner(client, userId, destinationWalletId);
  const sourceAccount = sourceWalletId
    ? (await client.query("SELECT * FROM accounts WHERE wallet_id=$1", [sourceWalletId])).rows[0]
    : null;
  const destinationAccount = destinationWalletId
    ? (await client.query("SELECT * FROM accounts WHERE wallet_id=$1", [destinationWalletId])).rows[0]
    : null;
  if ((sourceWalletId && !sourceAccount) || (destinationWalletId && !destinationAccount)) {
    throw error("NOT_FOUND", "Wallet account not found", 404);
  }
  if (sourceWalletId && destinationWalletId && sourceWalletId === destinationWalletId) {
    throw error("VALIDATION_ERROR", "A wallet cannot transfer to itself");
  }

  let accountIds: number[] = [];
  if (type === "top_up") {
    accountIds = [(await client.query("SELECT id FROM accounts WHERE kind='cash_in'")).rows[0].id];
  } else if (type === "withdrawal") {
    accountIds = [(await client.query("SELECT id FROM accounts WHERE kind='cash_out'")).rows[0].id];
  }
  if (sourceAccount) accountIds.push(sourceAccount.id);
  if (destinationAccount) accountIds.push(destinationAccount.id);

  const uniqueIds = [...new Set(accountIds)].sort((a, b) => a - b);
  const locked = await client.query(
    "SELECT id,wallet_id,balance FROM accounts WHERE id=ANY($1::bigint[]) ORDER BY id FOR UPDATE",
    [uniqueIds]
  );

  if (sourceAccount) {
    const sourceLocked = locked.rows.find((row: any) => row.id === sourceAccount.id);
    if (!sourceLocked || sourceLocked.balance < amount) {
      throw error("INSUFFICIENT_FUNDS", "Insufficient wallet balance", 422);
    }
  }

  const rule = await applyFraud(client, amount, sourceWalletId);
  const held = !!rule && rule.action === "hold";
  const status = held ? "held" : "completed";

  const transfer = await client.query(
    `INSERT INTO transfers(type,status,amount,source_wallet_id,destination_wallet_id, reverses_transfer_id,note)
     VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [type, status, amount, sourceWalletId, destinationWalletId, reversesTransferId, note]
  );
  const transferRow = transfer.rows[0];
  await addAudit(client, transferRow.id, null, status, `user:${userId}`);

  if (rule) {
    await client.query(
      "INSERT INTO risk_flags(transfer_id,rule_id,status) VALUES($1,$2,$3)",
      [transferRow.id, rule.id, held ? "held" : "allowed_flagged"]
    );
  }

  if (!held) {
    let debitAccountId: number;
    let creditAccountId: number;
    if (type === "top_up") {
      debitAccountId = (await client.query("SELECT id FROM accounts WHERE kind='cash_in'")).rows[0].id;
      creditAccountId = destinationAccount.id;
    } else if (type === "withdrawal") {
      debitAccountId = sourceAccount.id;
      creditAccountId = (await client.query("SELECT id FROM accounts WHERE kind='cash_out'")).rows[0].id;
    } else {
      debitAccountId = sourceAccount.id;
      creditAccountId = destinationAccount.id;
    }

    await client.query(
      "INSERT INTO ledger_entries(transfer_id,account_id,direction,amount) VALUES($1,$2,'debit',$3),($1,$4,'credit',$3)",
      [transferRow.id, debitAccountId, amount, creditAccountId]
    );
    await client.query(
      "UPDATE accounts SET balance=balance-$1 WHERE id=$2",
      [amount, debitAccountId]
    );
    await client.query(
      "UPDATE accounts SET balance=balance+$1 WHERE id=$2",
      [amount, creditAccountId]
    );
  }

  return {
    code: held ? 202 : 201,
    body: { id: transferRow.id, type, status, amount, source_wallet_id: sourceWalletId, destination_wallet_id: destinationWalletId },
  };
}

async function reverseTransfer(client: PoolClient, transferId: number, userId: number) {
  const originalResult = await client.query("SELECT * FROM transfers WHERE id=$1 FOR UPDATE", [transferId]);
  const original = originalResult.rows[0];
  if (!original) throw error("NOT_FOUND", "Transfer not found", 404);
  if (original.status !== "completed") throw error("INVALID_TRANSFER_STATUS", "Only completed transfers can be reversed", 409);

  const existing = await client.query("SELECT id FROM transfers WHERE reverses_transfer_id=$1", [transferId]);
  if (existing.rowCount) throw error("ALREADY_REVERSED", "Transfer already has a reversal", 409);

  const ownerWalletId = original.source_wallet_id || original.destination_wallet_id;
  await assertWalletOwner(client, userId, ownerWalletId);

  let debitWalletId: number | null;
  let creditWalletId: number | null;
  let debitSystemKind: string | null = null;
  let creditSystemKind: string | null = null;

  switch (original.type) {
    case "top_up":
      debitWalletId = original.destination_wallet_id;
      creditWalletId = null;
      creditSystemKind = "cash_in";
      break;
    case "withdrawal":
      debitWalletId = null;
      creditWalletId = original.source_wallet_id;
      debitSystemKind = "cash_out";
      break;
    default:
      debitWalletId = original.destination_wallet_id;
      creditWalletId = original.source_wallet_id;
  }

  const debitAccount = debitWalletId
    ? (await client.query("SELECT id,balance FROM accounts WHERE wallet_id=$1", [debitWalletId])).rows[0]
    : (await client.query("SELECT id,balance FROM accounts WHERE kind=$1", [debitSystemKind])).rows[0];
  const creditAccount = creditWalletId
    ? (await client.query("SELECT id,balance FROM accounts WHERE wallet_id=$1", [creditWalletId])).rows[0]
    : (await client.query("SELECT id,balance FROM accounts WHERE kind=$1", [creditSystemKind])).rows[0];
  if (!debitAccount || !creditAccount) throw error("ACCOUNT_NOT_FOUND", "A transfer account is missing", 500);

  const locked = await client.query(
    "SELECT id,balance FROM accounts WHERE id=ANY($1::bigint[]) ORDER BY id FOR UPDATE",
    [[debitAccount.id, creditAccount.id]]
  );
  const lockedDebit = locked.rows.find((row: any) => row.id === debitAccount.id);
  if (debitWalletId && Number(lockedDebit.balance) < Number(original.amount)) {
    throw error("INSUFFICIENT_FUNDS", "Insufficient wallet balance to reverse transfer", 422);
  }

  const reversal = await client.query(
    `INSERT INTO transfers(type,status,amount,source_wallet_id,destination_wallet_id,reverses_transfer_id,note)
     VALUES('reversal','completed',$1,$2,$3,$4,$5) RETURNING id`,
    [original.amount, debitWalletId, creditWalletId, transferId, `Reversal of transfer ${transferId}`]
  );
  const reversalId = reversal.rows[0].id;
  await client.query(
    "INSERT INTO ledger_entries(transfer_id,account_id,direction,amount) VALUES($1,$2,'debit',$3),($1,$4,'credit',$3)",
    [reversalId, debitAccount.id, original.amount, creditAccount.id]
  );
  await client.query("UPDATE accounts SET balance=balance-$1 WHERE id=$2", [original.amount, debitAccount.id]);
  await client.query("UPDATE accounts SET balance=balance+$1 WHERE id=$2", [original.amount, creditAccount.id]);
  await client.query("UPDATE transfers SET status='reversed' WHERE id=$1", [transferId]);
  await addAudit(client, transferId, "completed", "reversed", `user:${userId}`);
  await addAudit(client, reversalId, null, "completed", `user:${userId}`);
  return {
    code: 201,
    body: { id: reversalId, type: "reversal", status: "completed", amount: Number(original.amount), reverses_transfer_id: transferId },
  };
}

app.post("/users", async (req, res, next) => {
  try {
    const key = requireIdempotency(req);
    const { name, email, phone, kyc_status = "pending" } = req.body;
    if (!name || !email || !phone) throw error("VALIDATION_ERROR", "name, email and phone are required");
    const result = await runIdempotent(await getSystemActorId(), key, req.body, async (client) => {
      const created = await client.query(
        "INSERT INTO users(name,email,phone,kyc_status) VALUES($1,$2,$3,$4) RETURNING id,name,email,phone,kyc_status",
        [name, email, phone, kyc_status]
      );
      return { code: 201, body: created.rows[0] };
    });
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

app.post("/users/:id/wallets", async (req, res, next) => {
  try {
    requireIdempotency(req);
    const userId = positiveId(req.params.id, "user id");
    const result = await runIdempotent(userId, req.header("Idempotency-Key")!, req.body, async (client) => {
      const wallet = await client.query(
        "INSERT INTO wallets(user_id,name,currency) VALUES($1,$2,'INR') RETURNING *",
        [userId, req.body.name || "Main"]
      );
      const account = await client.query(
        "INSERT INTO accounts(wallet_id,kind,name,currency,balance) VALUES($1,'wallet',$2,'INR',0) RETURNING *",
        [wallet.rows[0].id, req.body.name || "Main"]
      );
      return { code: 201, body: { wallet: wallet.rows[0], account_id: account.rows[0].id } };
    });
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

app.post("/users/:id/wallets/:walletId/topup", async (req, res, next) => {
  try {
    const key = requireIdempotency(req);
    const userId = positiveId(req.params.id, "user id");
    const result = await runIdempotent(userId, key, req.body, (client) =>
      executeTransfer(client, userId, "top_up", amountPaise(req.body.amount), null, positiveId(req.params.walletId, "wallet id"), req.body.note)
    );
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

app.post("/users/:id/wallets/:walletId/transfers", async (req, res, next) => {
  try {
    const key = requireIdempotency(req);
    const userId = positiveId(req.params.id, "user id");
    const result = await runIdempotent(userId, key, req.body, (client) =>
      executeTransfer(client, userId, "peer_transfer", amountPaise(req.body.amount), positiveId(req.params.walletId, "wallet id"), positiveId(req.body.destination_wallet_id, "destination_wallet_id"), req.body.note)
    );
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

app.post("/users/:id/wallets/:walletId/withdraw", async (req, res, next) => {
  try {
    const key = requireIdempotency(req);
    const userId = positiveId(req.params.id, "user id");
    const result = await runIdempotent(userId, key, req.body, (client) =>
      executeTransfer(client, userId, "withdrawal", amountPaise(req.body.amount), positiveId(req.params.walletId, "wallet id"), null, req.body.note)
    );
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

app.post("/transfers/topup", async (req, res, next) => {
  try {
    const key = requireIdempotency(req);
    const userId = positiveId(req.body.user_id, "user_id");
    const walletId = positiveId(req.body.wallet_id, "wallet_id");
    const result = await runIdempotent(userId, key, req.body, (client) =>
      executeTransfer(client, userId, "top_up", amountPaise(req.body.amount), null, walletId, req.body.note)
    );
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

app.post("/transfers", async (req, res, next) => {
  try {
    const key = requireIdempotency(req);
    const userId = positiveId(req.body.user_id, "user_id");
    const result = await runIdempotent(userId, key, req.body, (client) =>
      executeTransfer(
        client,
        userId,
        "peer_transfer",
        amountPaise(req.body.amount),
        positiveId(req.body.source_wallet_id, "source_wallet_id"),
        positiveId(req.body.destination_wallet_id, "destination_wallet_id"),
        req.body.note
      )
    );
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

app.post("/transfers/withdraw", async (req, res, next) => {
  try {
    const key = requireIdempotency(req);
    const userId = positiveId(req.body.user_id, "user_id");
    const walletId = positiveId(req.body.wallet_id, "wallet_id");
    const result = await runIdempotent(userId, key, req.body, (client) =>
      executeTransfer(client, userId, "withdrawal", amountPaise(req.body.amount), walletId, null, req.body.note)
    );
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

const releaseTransfer = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const key = requireIdempotency(req);
    const adminUser = await getSystemActorId();
    const transferId = positiveId(req.params.id, "transfer id");
    const result = await runIdempotent(adminUser, key, req.body, async (client) => {
      const status = await releaseHeldTransfer(client, transferId);
      return { code: 200, body: { id: transferId, status } };
    });
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
};

app.post("/admin/transfers/:id/release", releaseTransfer);

app.post("/admin/risk/:transfer_id/decision", async (req, res, next) => {
  try {
    const key = requireIdempotency(req);
    const adminUser = await getSystemActorId();
    const transferId = positiveId(req.params.transfer_id, "transfer_id");
    const result = await runIdempotent(adminUser, key, req.body, async (client) => {
      if (req.body.decision === "release") {
        const transfer = (await client.query("SELECT status FROM transfers WHERE id=$1", [transferId])).rows[0];
        if (transfer?.status !== "held") throw error("INVALID_TRANSFER_STATUS", "Transfer is not held", 409);
        const releaseResult = await releaseHeldTransfer(client, transferId);
        return { code: 200, body: { id: transferId, status: releaseResult } };
      }
      if (req.body.decision === "reverse") {
        const transfer = (await client.query("SELECT status FROM transfers WHERE id=$1 FOR UPDATE", [transferId])).rows[0];
        if (!transfer) throw error("NOT_FOUND", "Transfer not found", 404);
        if (transfer.status !== "held") throw error("INVALID_TRANSFER_STATUS", "Only held transfers can be rejected by risk decision", 409);
        await client.query("UPDATE transfers SET status='rejected' WHERE id=$1", [transferId]);
        await addAudit(client, transferId, "held", "rejected", "admin");
        await client.query("UPDATE risk_flags SET status='rejected' WHERE transfer_id=$1", [transferId]);
        return { code: 200, body: { id: transferId, status: "rejected" } };
      }
      throw error("VALIDATION_ERROR", "decision must be release or reverse");
    });
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

async function releaseHeldTransfer(client: PoolClient, transferId: number) {
  const transfer = (await client.query("SELECT * FROM transfers WHERE id=$1 FOR UPDATE", [transferId])).rows[0];
  if (!transfer || transfer.status !== "held") throw error("INVALID_TRANSFER_STATUS", "Transfer is not held", 409);
  const sourceAccount = transfer.source_wallet_id
    ? (await client.query("SELECT * FROM accounts WHERE wallet_id=$1", [transfer.source_wallet_id])).rows[0]
    : null;
  const destAccount = transfer.destination_wallet_id
    ? (await client.query("SELECT * FROM accounts WHERE wallet_id=$1", [transfer.destination_wallet_id])).rows[0]
    : null;
  let debit: number;
  let credit: number;
  if (transfer.type === "top_up") {
    debit = (await client.query("SELECT id FROM accounts WHERE kind='cash_in'")).rows[0].id;
    credit = destAccount.id;
  } else if (transfer.type === "withdrawal") {
    debit = sourceAccount.id;
    credit = (await client.query("SELECT id FROM accounts WHERE kind='cash_out'")).rows[0].id;
  } else {
    debit = sourceAccount.id;
    credit = destAccount.id;
  }
  const locked = await client.query(
    "SELECT id,balance FROM accounts WHERE id=ANY($1::bigint[]) ORDER BY id FOR UPDATE",
    [[debit, credit]]
  );
  const debitRow = locked.rows.find((row: any) => row.id === debit);
  if (sourceAccount && Number(debitRow.balance) < Number(transfer.amount)) {
    throw error("INSUFFICIENT_FUNDS", "Insufficient wallet balance", 422);
  }
  await client.query("INSERT INTO ledger_entries(transfer_id,account_id,direction,amount) VALUES($1,$2,'debit',$3),($1,$4,'credit',$3)", [transfer.id, debit, transfer.amount, credit]);
  await client.query("UPDATE accounts SET balance=balance-$1 WHERE id=$2", [transfer.amount, debit]);
  await client.query("UPDATE accounts SET balance=balance+$1 WHERE id=$2", [transfer.amount, credit]);
  await client.query("UPDATE transfers SET status='completed' WHERE id=$1", [transfer.id]);
  await addAudit(client, transfer.id, "held", "completed", "admin");
  await client.query("UPDATE risk_flags SET status='released' WHERE transfer_id=$1", [transfer.id]);
  return "completed";
}

const getBalance = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const walletId = positiveId(req.params.walletId || req.params.id, "wallet id");
    const result = await pool.query("SELECT id,balance,currency FROM accounts WHERE wallet_id=$1", [walletId]);
    if (!result.rowCount) throw error("NOT_FOUND", "Wallet not found", 404);
    res.json({ wallet_id: walletId, balance_paise: result.rows[0].balance, currency: result.rows[0].currency });
  } catch (e) { next(e); }
};
app.get("/users/:id/wallets/:walletId/balance", getBalance);
app.get("/wallets/:id/balance", getBalance);

const getStatement = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const walletId = positiveId(req.params.walletId || req.params.id, "wallet id");
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
    const cursorAt = req.query.cursor_created_at;
    const cursorId = req.query.cursor_id;
    let result;
    let pagination: Record<string, unknown>;
    if (cursorAt || cursorId) {
      if (typeof cursorAt !== "string" || !cursorAt || !cursorId) {
        throw error("VALIDATION_ERROR", "cursor_created_at and cursor_id must be provided together");
      }
      result = await pool.query(
        `WITH page AS MATERIALIZED (
           SELECT le.id,le.created_at,le.transfer_id,le.direction,le.amount
           FROM ledger_entries le
           WHERE le.account_id=(SELECT id FROM accounts WHERE wallet_id=$1)
             AND (le.created_at,le.id)<($2::timestamptz,$3::bigint)
           ORDER BY le.created_at DESC,le.id DESC
           LIMIT $4
         )
         SELECT page.id,page.created_at,t.id transfer_id,t.type,t.status,t.note,page.direction,page.amount
         FROM page
         JOIN transfers t ON t.id=page.transfer_id
         ORDER BY page.created_at DESC,page.id DESC`,
        [walletId, cursorAt, cursorId, limit]
      );
      const last = result.rows[result.rows.length - 1];
      pagination = { limit, mode: "cursor", next_cursor: result.rows.length === limit ? { created_at: last.created_at, id: last.id } : null };
    } else {
      const offset = Math.max(Number(req.query.offset) || 0, 0);
      result = await pool.query(
        `WITH page AS MATERIALIZED (
           SELECT le.id,le.created_at,le.transfer_id,le.direction,le.amount
           FROM ledger_entries le
           WHERE le.account_id=(SELECT id FROM accounts WHERE wallet_id=$1)
           ORDER BY le.created_at DESC,le.id DESC
           LIMIT $2 OFFSET $3
         )
         SELECT page.id,page.created_at,t.id transfer_id,t.type,t.status,t.note,page.direction,page.amount
         FROM page
         JOIN transfers t ON t.id=page.transfer_id
         ORDER BY page.created_at DESC,page.id DESC`,
        [walletId, limit, offset]
      );
      pagination = { limit, offset, mode: "offset" };
    }
    res.json({ entries: result.rows, ...pagination });
  } catch (e) { next(e); }
};
app.get("/users/:id/wallets/:walletId/statement", getStatement);
app.get("/wallets/:id/statement", getStatement);

app.get("/transfers/:id", async (req, res, next) => {
  try {
    const transferId = positiveId(req.params.id, "transfer id");
    const transfer = await pool.query("SELECT * FROM transfers WHERE id=$1", [transferId]);
    if (!transfer.rowCount) throw error("NOT_FOUND", "Transfer not found", 404);
    const [entries, history] = await Promise.all([
      pool.query(
        `SELECT le.id,le.account_id,a.name account_name,le.direction,le.amount,le.created_at
         FROM ledger_entries le JOIN accounts a ON a.id=le.account_id
         WHERE le.transfer_id=$1 ORDER BY le.id`,
        [transferId]
      ),
      pool.query(
        "SELECT id,old_status,new_status,changed_by,created_at FROM transfer_status_audit WHERE transfer_id=$1 ORDER BY id",
        [transferId]
      ),
    ]);
    res.json({ transfer: transfer.rows[0], entries: entries.rows, status_history: history.rows });
  } catch (e) { next(e); }
});

app.post("/transfers/:id/reverse", async (req, res, next) => {
  try {
    const key = requireIdempotency(req);
    const transferId = positiveId(req.params.id, "transfer id");
    const userId = positiveId(req.body.user_id, "user_id");
    const result = await runIdempotent(userId, key, req.body, (client) =>
      reverseTransfer(client, transferId, userId)
    );
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

app.get("/admin/risk/queue", async (_req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT rf.id flag_id,rf.status flag_status,rf.created_at flagged_at,
              rr.code rule_code,rr.name rule_name,
              t.id transfer_id,t.type,t.status transfer_status,t.amount,
              t.source_wallet_id,t.destination_wallet_id,t.note
       FROM risk_flags rf
       JOIN risk_rules rr ON rr.id=rf.rule_id
       JOIN transfers t ON t.id=rf.transfer_id
       WHERE rf.status IN ('held','allowed_flagged')
       ORDER BY rf.created_at DESC,rf.id DESC`
    );
    res.json({ items: result.rows });
  } catch (e) { next(e); }
});

app.post("/admin/reconciliation/run", async (req, res, next) => {
  try {
    const key = requireIdempotency(req);
    const adminUser = await getSystemActorId();
    const result = await runIdempotent(adminUser, key, req.body, async () => {
      const { runReconciliation } = await import("./reconciliation");
      const report = await runReconciliation();
      return { code: 202, body: report };
    });
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

app.get("/admin/reconciliation/runs/:id", async (req, res, next) => {
  try {
    const runId = positiveId(req.params.id, "run id");
    const run = await pool.query("SELECT * FROM reconciliation_runs WHERE id=$1", [runId]);
    if (!run.rowCount) throw error("NOT_FOUND", "Reconciliation run not found", 404);
    const problems = await pool.query(
      "SELECT id,check_name,entity_id,expected,actual,created_at FROM reconciliation_problems WHERE run_id=$1 ORDER BY id",
      [runId]
    );
    res.json({ run: run.rows[0], problems: problems.rows });
  } catch (e) { next(e); }
});

app.post("/users/:id/statement/ask", async (req, res, next) => {
  try {
    const key = requireIdempotency(req);
    const userId = positiveId(req.params.id, "user id");
    const result = await runIdempotent(userId, key, req.body, async (client) => {
      const question = String(req.body.question || "");
      const { parseStatementQuestion } = await import("./llm");
      const parsed = await parseStatementQuestion(question);
      if (!parsed || ![1, 2, 3, 4].includes(parsed.type)) {
        throw error("UNSUPPORTED_QUESTION", "I can answer totals, largest transfer, or transfer count in a date range", 422);
      }
      const rows = await client.query(
        `SELECT t.id,t.amount,t.created_at,w1.user_id source_user_id,w2.user_id destination_user_id
         FROM transfers t
         LEFT JOIN wallets w1 ON w1.id=t.source_wallet_id
         LEFT JOIN wallets w2 ON w2.id=t.destination_wallet_id
         WHERE (w1.user_id=$1 OR w2.user_id=$1)
           AND EXISTS (
             SELECT 1 FROM ledger_entries le
             JOIN accounts a ON a.id=le.account_id
             JOIN wallets own_wallet ON own_wallet.id=a.wallet_id
             WHERE le.transfer_id=t.id AND own_wallet.user_id=$1
           )
           AND t.created_at >= $2::date AND t.created_at < ($3::date + interval '1 day')
         ORDER BY t.created_at DESC`,
        [userId, parsed.from || "1970-01-01", parsed.to || "2100-01-01"]
      );
      let callerRows = rows.rows.filter((t: any) =>
        parsed.type === 1 ? Number(t.source_user_id) === userId : parsed.type === 2 ? Number(t.destination_user_id) === userId : true
      );
      if (parsed.counterparty) {
        const counterparties = await client.query(
          "SELECT id FROM users WHERE lower(name) LIKE $1",
          [`%${parsed.counterparty.toLowerCase()}%`]
        );
        const ids = new Set(counterparties.rows.map((row: any) => Number(row.id)));
        callerRows = callerRows.filter((t: any) =>
          parsed.type === 1 ? ids.has(Number(t.destination_user_id)) : parsed.type === 2 ? ids.has(Number(t.source_user_id)) : true
        );
      }
      let answer: number;
      let transferIds: number[];
      if (parsed.type === 1 || parsed.type === 2) {
        answer = callerRows.reduce((sum: number, t: any) => sum + Number(t.amount), 0);
        transferIds = callerRows.map((t: any) => Number(t.id));
      } else if (parsed.type === 3) {
        const largest = callerRows.reduce((max: any, t: any) => !max || Number(t.amount) > Number(max.amount) ? t : max, null);
        answer = largest ? Number(largest.amount) : 0;
        transferIds = largest ? [Number(largest.id)] : [];
      } else {
        answer = callerRows.length;
        transferIds = callerRows.map((t: any) => Number(t.id));
      }
      return { code: 200, body: { answer_paise: answer, transfer_ids: transferIds, parsed } };
    });
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

app.use((_req, res) => {
  res.status(404).json({
    code: "NOT_FOUND",
    message: "Route not found",
    request_id: randomUUID(),
  });
});

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  const status = err.status || (err.type === "entity.parse.failed" ? 400 : err.code === "23505" ? 409 : 500);
  const code = err.type === "entity.parse.failed"
    ? "INVALID_JSON"
    : err.code === "23505"
      ? "CONFLICT"
      : /^[0-9A-Z_]+$/.test(err.code || "")
        ? err.code
        : status >= 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR";
  res.status(status).json({
    code,
    message: err.message || "Unexpected error",
    request_id: randomUUID(),
  });
});
