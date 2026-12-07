\set ON_ERROR_STOP on

SELECT w.id AS wallet_id
FROM wallets w
JOIN users u ON u.id = w.user_id
WHERE u.email = 'pagination-benchmark@wallet.local'
  AND w.name = 'Pagination Benchmark'
\gset

SELECT le.created_at AS cursor_created_at, le.id AS cursor_id
FROM ledger_entries le
WHERE le.account_id = (SELECT id FROM accounts WHERE wallet_id = :wallet_id)
ORDER BY le.created_at DESC, le.id DESC
LIMIT 1 OFFSET 99999
\gset

\echo 'OFFSET plan: page after skipping 100,000 rows'
EXPLAIN (ANALYZE, BUFFERS)
WITH page AS MATERIALIZED (
  SELECT le.id, le.created_at, le.transfer_id, le.direction, le.amount
  FROM ledger_entries le
  WHERE le.account_id = (SELECT id FROM accounts WHERE wallet_id = :wallet_id)
  ORDER BY le.created_at DESC, le.id DESC
  LIMIT 20 OFFSET 100000
)
SELECT page.id, page.created_at, t.id AS transfer_id, t.type, t.status,
       t.note, page.direction, page.amount
FROM page
JOIN transfers t ON t.id = page.transfer_id
ORDER BY page.created_at DESC, page.id DESC;

\echo 'Cursor plan: same page boundary as OFFSET'
EXPLAIN (ANALYZE, BUFFERS)
WITH page AS MATERIALIZED (
  SELECT le.id, le.created_at, le.transfer_id, le.direction, le.amount
  FROM ledger_entries le
  WHERE le.account_id = (SELECT id FROM accounts WHERE wallet_id = :wallet_id)
    AND (le.created_at, le.id) < (:'cursor_created_at'::timestamptz, :'cursor_id'::bigint)
  ORDER BY le.created_at DESC, le.id DESC
  LIMIT 20
)
SELECT page.id, page.created_at, t.id AS transfer_id, t.type, t.status,
       t.note, page.direction, page.amount
FROM page
JOIN transfers t ON t.id = page.transfer_id
ORDER BY page.created_at DESC, page.id DESC;
