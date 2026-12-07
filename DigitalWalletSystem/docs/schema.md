# Schema

## Nouns considered

| Noun | Table | Reason |
|---|---|---|
| User | `users` | Directly stores identity and KYC state. |
| Wallet | `wallets` | A user can own multiple named wallets. |
| Account | `accounts` | One row represents a wallet or a system account. |
| Transfer | `transfers` | The business event that moves paise. |
| Ledger entry | `ledger_entries` | Append-only debit or credit line. |
| Idempotency key | `idempotency_keys` | Stored per user and request key. |
| Risk rule | `risk_rules` | Database-configurable fraud thresholds. |
| Risk flag | `risk_flags` | Stores a held/allowed result and LLM explanation. |
| Reconciliation run/problem | `reconciliation_runs`, `reconciliation_problems` | Nightly audit results. |
| Job lock | `job_locks` | Prevents concurrent reconciliation runs. |
| Status audit | `transfer_status_audit` | Immutable transfer status history. |

## Cardinality

- User 1:M Wallet.
- Wallet 1:1 Account. A wallet account is optional from the account side.
- Account 1:M Ledger entry.
- Transfer 1:M Ledger entry.
- Transfer 1:M Status audit.
- Transfer 1:M Risk flag.
- Reconciliation run 1:M Reconciliation problem.
- Transfer reversal: Transfer 0/1:M Transfer through `reverses_transfer_id`.

## ER diagram

```text
users ──1:N── wallets ──1:1── accounts ──1:N── ledger_entries ──N:1── transfers
                                                               │
                                                               ├──1:N── transfer_status_audit
                                                               └──1:N── risk_flags

idempotency_keys ──N:1── users
risk_flags ──N:1── risk_rules
reconciliation_runs ──1:N── reconciliation_problems
```

## Balance trade-off

Balances are stored on `accounts` for O(1) reads and guarded by row locks. Ledger entries remain the source of truth for reconciliation. This is faster for reads but can drift after an implementation bug or direct database change; the nightly job detects and records drift. Ledger entries are append-only.

Why one account table: wallet and system accounts share balance/ledger behavior and can participate in the same debit/credit schema.

Email and phone are mutable user attributes, not primary keys. BIGINT identity keys avoid leaking data and avoid natural-key changes.
