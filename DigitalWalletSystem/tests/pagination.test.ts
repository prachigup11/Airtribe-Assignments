import { randomUUID } from "crypto";
import request from "supertest";
import { app } from "../src/app";
import { pool } from "../src/db";

const fixture = randomUUID();
let walletId: number;

beforeAll(async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const user = await client.query(
      "INSERT INTO users(name,email,phone,kyc_status) VALUES('Pagination Test',$1,$2,'verified') RETURNING id",
      [`pagination-${fixture}@example.com`, fixture.slice(0, 10)]
    );
    const wallet = await client.query(
      "INSERT INTO wallets(user_id,name,currency) VALUES($1,'Pagination Test','INR') RETURNING id",
      [user.rows[0].id]
    );
    walletId = Number(wallet.rows[0].id);
    await client.query(
      "INSERT INTO accounts(wallet_id,kind,name,currency,balance) VALUES($1,'wallet','Pagination Test','INR',0)",
      [walletId]
    );
    await client.query(
      `WITH new_transfers AS (
         INSERT INTO transfers(type,status,amount,destination_wallet_id,note,created_at)
         SELECT 'top_up','completed',100,$1,'pagination-test:' || $2 || ':' || series.n,
                TIMESTAMPTZ '2026-01-01 00:00:00+00' + series.n * INTERVAL '1 second'
         FROM generate_series(1,30) AS series(n)
         RETURNING id,amount,created_at
       ),
       new_entries AS (
         INSERT INTO ledger_entries(transfer_id,account_id,direction,amount,created_at)
         SELECT nt.id,cash_in.id,'debit',nt.amount,nt.created_at
         FROM new_transfers nt
         CROSS JOIN (SELECT id FROM accounts WHERE kind='cash_in') cash_in
         UNION ALL
         SELECT nt.id,wallet_account.id,'credit',nt.amount,nt.created_at
         FROM new_transfers nt
         JOIN accounts wallet_account ON wallet_account.wallet_id=$1
         RETURNING account_id,direction,amount
       )
       UPDATE accounts a
       SET balance=a.balance+changes.delta
       FROM (
         SELECT account_id,
                SUM(CASE WHEN direction='credit' THEN amount ELSE -amount END) AS delta
         FROM new_entries
         GROUP BY account_id
       ) changes
       WHERE a.id=changes.account_id`,
      [walletId, fixture]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

afterAll(async () => pool.end());

test("cursor statement page matches the page after the equivalent offset", async () => {
  const firstPage = await request(app)
    .get(`/wallets/${walletId}/statement`)
    .query({ limit: 5, offset: 10 });
  expect(firstPage.status).toBe(200);
  expect(firstPage.body.entries).toHaveLength(5);
  expect(firstPage.body.mode).toBe("offset");

  const cursor = firstPage.body.entries[4];
  const cursorPage = await request(app)
    .get(`/wallets/${walletId}/statement`)
    .query({ limit: 5, cursor_created_at: cursor.created_at, cursor_id: cursor.id });
  const nextOffsetPage = await request(app)
    .get(`/wallets/${walletId}/statement`)
    .query({ limit: 5, offset: 15 });

  expect(cursorPage.status).toBe(200);
  expect(cursorPage.body.mode).toBe("cursor");
  expect(cursorPage.body.entries.map((entry: { id: string }) => entry.id))
    .toEqual(nextOffsetPage.body.entries.map((entry: { id: string }) => entry.id));
});
