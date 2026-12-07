\set ON_ERROR_STOP on

BEGIN;

INSERT INTO users(name, email, phone, kyc_status)
VALUES ('Pagination Benchmark', 'pagination-benchmark@wallet.local', '0000000001', 'verified')
ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name;

INSERT INTO wallets(user_id, name, currency)
SELECT u.id, 'Pagination Benchmark', 'INR'
FROM users u
WHERE u.email = 'pagination-benchmark@wallet.local'
  AND NOT EXISTS (
    SELECT 1
    FROM wallets w
    WHERE w.user_id = u.id AND w.name = 'Pagination Benchmark'
  );

INSERT INTO accounts(wallet_id, kind, name, currency, balance)
SELECT w.id, 'wallet', w.name, w.currency, 0
FROM wallets w
JOIN users u ON u.id = w.user_id
WHERE u.email = 'pagination-benchmark@wallet.local'
  AND w.name = 'Pagination Benchmark'
ON CONFLICT (wallet_id) DO NOTHING;

WITH new_transfers AS (
  INSERT INTO transfers(type, status, amount, destination_wallet_id, note, created_at)
  SELECT 'top_up', 'completed', 100, w.id, 'pagination-benchmark:' || series.n,
         TIMESTAMPTZ '2026-01-01 00:00:00+00' + series.n * INTERVAL '1 second'
  FROM users u
  JOIN wallets w ON w.user_id = u.id AND w.name = 'Pagination Benchmark'
  CROSS JOIN generate_series(1, 100100) AS series(n)
  WHERE u.email = 'pagination-benchmark@wallet.local'
    AND NOT EXISTS (
      SELECT 1
      FROM transfers t
      WHERE t.note = 'pagination-benchmark:1'
    )
  RETURNING id, destination_wallet_id, amount, created_at
),
new_entries AS (
  INSERT INTO ledger_entries(transfer_id, account_id, direction, amount, created_at)
  SELECT nt.id, cash_in.id, 'debit', nt.amount, nt.created_at
  FROM new_transfers nt
  CROSS JOIN (SELECT id FROM accounts WHERE kind = 'cash_in') cash_in
  UNION ALL
  SELECT nt.id, wallet_account.id, 'credit', nt.amount, nt.created_at
  FROM new_transfers nt
  JOIN accounts wallet_account ON wallet_account.wallet_id = nt.destination_wallet_id
  RETURNING account_id, direction, amount
)
UPDATE accounts a
SET balance = a.balance + changes.delta
FROM (
  SELECT account_id,
         SUM(CASE WHEN direction = 'credit' THEN amount ELSE -amount END) AS delta
  FROM new_entries
  GROUP BY account_id
) changes
WHERE a.id = changes.account_id;

ANALYZE ledger_entries;
ANALYZE accounts;

COMMIT;
