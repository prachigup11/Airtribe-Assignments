# Isolation and row-lock lab

Run the examples from two `psql` sessions. Replace `1` with a wallet account id.

## Read Committed

```sql
-- session A
BEGIN;
SELECT balance FROM accounts WHERE id=1;
-- session B
BEGIN;
UPDATE accounts SET balance=balance+100 WHERE id=1;
COMMIT;
-- session A
SELECT balance FROM accounts WHERE id=1;
COMMIT;
```

After B commits, A's second read sees the new committed value because each statement gets a fresh snapshot.

## Repeatable Read

Repeat with `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ` in session A before the first read. A's second read keeps the original snapshot even after B commits.

## Serializable

```sql
-- both sessions
BEGIN TRANSACTION ISOLATION LEVEL SERIALABLE;
SELECT balance FROM accounts WHERE id=1;
UPDATE accounts SET balance=balance-10 WHERE id=1;
COMMIT;
```

One transaction may receive `could not serialize access due to concurrent update`; the application retries the complete transfer.

## Repeatable Read join

The join guarantee is also snapshot-wide: both the account and linked wallet/ledger rows use the same snapshot. Index choices and MVCC visibility still apply.

The transfer implementation uses Read Committed with `SELECT ... FOR UPDATE`, locking account rows in ascending ID order and re-reading balances while holding the locks. This prevents lost updates and deadlocks with lower latency than Serializable; each POST is retried safely through its idempotency key.
