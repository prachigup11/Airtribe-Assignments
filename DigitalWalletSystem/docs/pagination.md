# Statement pagination and query plans

The API supports both required `LIMIT/OFFSET` pagination and cursor pagination.
Statements are always ordered by `created_at DESC, id DESC`.

## Reproduce the benchmark

The general application seed distributes transfers across wallets, so it does not give
one wallet enough rows to measure a 100,000-row offset. Instead, the dedicated benchmark
fixture creates one wallet with 100,100 top-ups (and matching double-entry ledger rows).
It is safe to rerun: transfer notes identify the fixture rows, and existing entries are
not duplicated.

From `DigitalWalletSystem/`, with the PostgreSQL service running:

```bash
docker compose exec -T postgres psql -U wallet -d wallet \
  < scripts/seed-pagination-benchmark.sql
docker compose exec -T postgres psql -U wallet -d wallet \
  < scripts/explain-pagination.sql
```

The explain script finds the cursor at the 100,000th statement row, so the two queries
measure the same page boundary. It uses the wallet-scoped index, joins the transfer
details just like the API, and prints both actual execution plans.

## OFFSET query

```sql
EXPLAIN (ANALYZE, BUFFERS)
WITH page AS MATERIALIZED (
  SELECT le.id, le.created_at, le.transfer_id, le.direction, le.amount
  FROM ledger_entries le
  WHERE le.account_id = (SELECT id FROM accounts WHERE wallet_id = 1)
  ORDER BY le.created_at DESC, le.id DESC
  LIMIT 20 OFFSET 100000
)
SELECT page.id, page.created_at, t.id AS transfer_id, t.type, t.status,
       t.note, page.direction, page.amount
FROM page
JOIN transfers t ON t.id = page.transfer_id
ORDER BY page.created_at DESC, page.id DESC;
```

The `(account_id, created_at DESC, id DESC)` index supports filtering and order, but
PostgreSQL still has to walk and discard the first 100,000 matching entries before returning
20. The cost therefore grows with the requested page depth. The observed execution time
depends on hardware and cache state; use the script output for the target environment rather
than treating one timing as universal.

## Cursor query

Use the last row from the prior page as `:created_at` and `:id`:

```sql
EXPLAIN (ANALYZE, BUFFERS)
WITH page AS MATERIALIZED (
  SELECT le.id, le.created_at, le.transfer_id, le.direction, le.amount
  FROM ledger_entries le
  WHERE le.account_id = (SELECT id FROM accounts WHERE wallet_id = 1)
    AND (le.created_at, le.id) < (:created_at::timestamptz, :id::bigint)
  ORDER BY le.created_at DESC, le.id DESC
  LIMIT 20
)
SELECT page.id, page.created_at, t.id AS transfer_id, t.type, t.status,
       t.note, page.direction, page.amount
FROM page
JOIN transfers t ON t.id = page.transfer_id
ORDER BY page.created_at DESC, page.id DESC;
```

The row comparison lets PostgreSQL seek to the next part of the composite index and read
only the next page, avoiding a scan proportional to page number. Cursor pagination is
available as `GET /wallets/:id/statement?limit=20&cursor_created_at=...&cursor_id=...`;
the response includes `next_cursor` when another page may exist.

On the PostgreSQL 15 benchmark run, the OFFSET index scan read 100,020 rows from
`idx_ledger_account_created`; the cursor index scan read 20 rows using the tuple comparison
as an index condition. Their measured execution times were 20.933 ms and 0.166 ms,
respectively, with 1,892 and 67 shared buffer hits. The offset scan work grows with the
requested page depth; the cursor seeks directly to the boundary. These timings are one
warm-cache run and are not universal. Exact node choices, buffer counts, and timing vary by
PostgreSQL version, statistics, and cache state.

`EXPLAIN ANALYZE` executes the query, so run it against a representative non-production
environment or a read replica when possible.
