import { pool } from "./db";

async function seed() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO users(name,email,phone,kyc_status)
       SELECT 'User '||g,'user'||g||'@example.com','900000'||lpad(g::text,4,'0'),
              CASE WHEN g % 5=0 THEN 'verified' ELSE 'pending' END
       FROM generate_series(1,1000) g
       ON CONFLICT(email) DO NOTHING`
    );
    await client.query(
      `INSERT INTO wallets(user_id,name,currency)
       SELECT u.id, CASE WHEN g % 2=1 THEN 'Main' ELSE 'Savings' END,'INR'
       FROM users u CROSS JOIN generate_series(1, CASE WHEN u.id % 2=0 THEN 2 ELSE 1 END) g
       ON CONFLICT DO NOTHING`
    );
    await client.query(
      `INSERT INTO accounts(wallet_id,kind,name,currency,balance)
       SELECT w.id,'wallet',w.name,'INR',100000
       FROM wallets w
       ON CONFLICT(wallet_id) DO NOTHING`
    );
    await client.query(
      `INSERT INTO transfers(type,status,amount,source_wallet_id,destination_wallet_id,note)
       SELECT 'peer_transfer','completed',100,
              sw.id,dw.id,'seed transfer'
       FROM generate_series(1,100000) g
       JOIN LATERAL (SELECT id FROM wallets ORDER BY id OFFSET ((g-1)%2000) LIMIT 1) sw ON true
       JOIN LATERAL (SELECT id FROM wallets ORDER BY id OFFSET (g%2000) LIMIT 1) dw ON true`
    );
    await client.query(
      `INSERT INTO ledger_entries(transfer_id,account_id,direction,amount)
       SELECT t.id,sa.id,'debit',t.amount FROM transfers t JOIN accounts sa ON sa.wallet_id=t.source_wallet_id
       WHERE t.note='seed transfer'`
    );
    await client.query(
      `INSERT INTO ledger_entries(transfer_id,account_id,direction,amount)
       SELECT t.id,da.id,'credit',t.amount FROM transfers t JOIN accounts da ON da.wallet_id=t.destination_wallet_id
       WHERE t.note='seed transfer'`
    );
    await client.query(
      `INSERT INTO transfers(type,status,amount,destination_wallet_id,note)
       SELECT 'top_up','completed',100000,w.id,'seed topup'
       FROM wallets w`
    );
    await client.query(
      `INSERT INTO ledger_entries(transfer_id,account_id,direction,amount)
       SELECT t.id,(SELECT id FROM accounts WHERE kind='cash_in'),'debit',100000
       FROM transfers t WHERE t.note='seed topup'`
    );
    await client.query(
      `INSERT INTO ledger_entries(transfer_id,account_id,direction,amount)
       SELECT t.id,a.id,'credit',100000
       FROM transfers t JOIN accounts a ON a.wallet_id=t.destination_wallet_id
       WHERE t.note='seed topup'`
    );
    await client.query(
      `UPDATE accounts a SET balance =
       COALESCE((SELECT sum(CASE WHEN direction='credit' THEN amount ELSE -amount END) FROM ledger_entries le WHERE le.account_id=a.id),0)
       WHERE wallet_id IS NOT NULL`
    );
    await client.query("COMMIT");
  } finally {
    client.release();
  }
  await pool.end();
  console.log("Seeded users and wallets");
}

seed().catch((error) => { console.error(error); process.exit(1); });
