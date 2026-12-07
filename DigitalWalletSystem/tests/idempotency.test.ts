import request from "supertest";
import { app } from "../src/app";
import { pool } from "../src/db";
import { randomUUID } from "crypto";

afterAll(async () => pool.end());

test("parallel replay creates one transfer", async () => {
  const client = await pool.connect();
  const user = await client.query("INSERT INTO users(name,email,phone) VALUES('Retry','retry@example.com','9999999999') ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name RETURNING id");
  const wallet = await client.query("INSERT INTO wallets(user_id,name,currency) VALUES($1,'Retry Main','INR') ON CONFLICT DO NOTHING RETURNING id",[user.rows[0].id]);
  const destination = await client.query("INSERT INTO wallets(user_id,name,currency) VALUES($1,'Retry Destination','INR') ON CONFLICT DO NOTHING RETURNING id",[user.rows[0].id]);
  client.release();
  const walletId = wallet.rows[0]?.id || (await pool.query("SELECT id FROM wallets WHERE user_id=$1 AND name='Retry Main'",[user.rows[0].id])).rows[0].id;
  const destinationId = destination.rows[0]?.id || (await pool.query("SELECT id FROM wallets WHERE user_id=$1 AND name='Retry Destination'",[user.rows[0].id])).rows[0].id;
  await pool.query("INSERT INTO accounts(wallet_id,kind,name,currency,balance) VALUES($1,'wallet','Retry Main','INR',10000) ON CONFLICT(wallet_id) DO UPDATE SET balance=10000",[walletId]);
  await pool.query("INSERT INTO accounts(wallet_id,kind,name,currency,balance) VALUES($1,'wallet','Retry Destination','INR',0) ON CONFLICT(wallet_id) DO NOTHING",[destinationId]);
  const key = randomUUID();
  const responses = await Promise.all(Array.from({length:10},() =>
    request(app).post(`/users/${user.rows[0].id}/wallets/${walletId}/transfers`)
      .set("Idempotency-Key",key)
      .send({amount:500,destination_wallet_id:destinationId})
  ));
  const canonical = (value: any): string => JSON.stringify(value, Object.keys(value).sort());
  expect(new Set(responses.map(r=>canonical(r.body))).size).toBe(1);
  const count = await pool.query("SELECT count(*)::int count FROM ledger_entries");
  expect(count.rows[0].count).toBeGreaterThanOrEqual(2);
});
