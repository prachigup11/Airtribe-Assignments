# Digital Wallet Backend

A PostgreSQL-backed digital wallet with append-only double-entry ledger entries, idempotent writes, fraud holds, reconciliation, and statement Q&A.

## Run

```bash
docker compose up --build
```

API: `http://localhost:3000`

Optional seed:

```bash
docker compose exec api npm run seed
```

The seed creates 1,000 users, 2,000 wallets, and 100,000 peer transfers plus top-up entries.

## Endpoints

See the full [API contract](docs/api.md). It documents all required routes, body fields,
idempotency behavior, and the compatibility wallet-scoped routes.

## Design answers

- Money is stored as integer paise in `BIGINT`.
- Both stored balances and ledger entries are used. Stored balances make balance reads cheap; ledger entries are the source of truth.
- User wallet accounts and system accounts share the `accounts` table because they both debit/credit ledger entries.
- Email and phone are data controlled by users and can change, so neither is a primary key.
- Transfers run at Read Committed with ordered row locks. Serializable would add retry/serialization overhead and is unnecessary when both touched rows are locked deterministically.
- Reconciliation runs in Repeatable Read and serializes with `SELECT ... FOR UPDATE NOWAIT`.
- Fraud rules are database rows. A `large_transfer` rule holds transfers at/above the threshold; a `high_velocity` rule records an allowed flag.
- The LLM interface defaults to a deterministic mock. It only parses supported statement questions and explains rules; application code executes parameterized SQL.
- Offset pagination remains supported; cursor pagination on `(created_at,id)` is also available.
  See [pagination plans](docs/pagination.md) for the reproducible 100,100-row fixture,
  measured `EXPLAIN ANALYZE` comparison, and trade-offs.

## Demo

See [demo-video.mp4](demo-video.mp4). This is a live terminal/API recording built from real
Docker and HTTP responses; run `scripts/record-live-demo.sh` while the stack is running to
recapture the same demo flow, then regenerate the video from `demo-captures/`.

## Tests

```bash
npm test
docker compose exec api npm run test:stampede
```
