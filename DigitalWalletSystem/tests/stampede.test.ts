import request from "supertest";
import { app } from "../src/app";
import { pool } from "../src/db";
import { randomUUID } from "crypto";

afterAll(async () => {
  await pool.end();
});

test("100 concurrent transfers leave exactly 50 successes", async () => {
  const client = await pool.connect();
  let userId: number;
  let walletId: number;
  let destinationId: number;
  try {
    const user = await client.query(
      "INSERT INTO users(name,email,phone) VALUES('Stampede','stampede@example.com','9999999999') ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name RETURNING id"
    );
    userId = user.rows[0].id;
    const wallet = await client.query(
      "INSERT INTO wallets(user_id,name,currency) VALUES($1,'Stampede Main','INR') ON CONFLICT DO NOTHING RETURNING id",
      [userId]
    );
    if (!wallet.rowCount) {
      walletId = (await client.query("SELECT id FROM wallets WHERE user_id=$1 ORDER BY id LIMIT 1",[userId])).rows[0].id;
    } else walletId = wallet.rows[0].id;
    await client.query("INSERT INTO accounts(wallet_id,kind,name,currency,balance) VALUES($1,'wallet','Stampede Main','INR',50000) ON CONFLICT(wallet_id) DO UPDATE SET balance=50000",[walletId]);
    const destination = await client.query(
      "INSERT INTO wallets(user_id,name,currency) VALUES($1,'Stampede Destination','INR') ON CONFLICT DO NOTHING RETURNING id",
      [userId]
    );
    if (destination.rowCount) destinationId = destination.rows[0].id;
    else destinationId = (await client.query("SELECT id FROM wallets WHERE user_id=$1 AND name='Stampede Destination'",[userId])).rows[0].id;
    await client.query("INSERT INTO accounts(wallet_id,kind,name,currency,balance) VALUES($1,'wallet','Stampede Destination','INR',0) ON CONFLICT(wallet_id) DO NOTHING",[destinationId]);
  } finally {
    client.release();
  }

  const responses = await Promise.all(
    Array.from({length:100},(_,i) =>
      request(app)
        .post(`/users/${userId!}/wallets/${walletId!}/transfers`)
        .set("Idempotency-Key", randomUUID())
        .send({amount:1000,destination_wallet_id:destinationId!})
    )
  );
  const successes = responses.filter(r => r.status === 201);
  expect(successes.length).toBe(50);
  const balance = await pool.query("SELECT balance FROM accounts WHERE wallet_id=$1",[walletId]);
  expect(Number(balance.rows[0].balance)).toBe(0);
});
