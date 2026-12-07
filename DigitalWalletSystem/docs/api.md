# API contract

Every POST requires a UUID `Idempotency-Key` header. Amounts are positive integer paise.
Errors use one response shape: `{"code":"...","message":"...","request_id":"..."}`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/users` | Create a user |
| POST | `/users/:id/wallets` | Open a wallet |
| GET | `/wallets/:id/balance` | Current balance |
| GET | `/wallets/:id/statement` | Newest-first statement, paginated |
| POST | `/transfers/topup` | Cash-in to wallet |
| POST | `/transfers` | Wallet-to-wallet transfer |
| POST | `/transfers/withdraw` | Wallet to cash-out |
| POST | `/transfers/:id/reverse` | Append a reversal transfer |
| GET | `/transfers/:id` | Transfer, ledger entries, and status history |
| POST | `/admin/reconciliation/run` | Manual reconciliation; returns 202 |
| GET | `/admin/reconciliation/runs/:id` | Reconciliation report and problems |
| GET | `/admin/risk/queue` | Held and flagged transfers |
| POST | `/admin/risk/:transfer_id/decision` | `{"decision":"release"}` or `{"decision":"reverse"}` |
| POST | `/users/:id/statement/ask` | Plain-English statement Q&A |

The transfer endpoints accept `user_id` in the body to identify the caller in this
authentication-free assignment service. Top-up and withdrawal accept `wallet_id`; peer
transfers accept `source_wallet_id` and `destination_wallet_id`. The caller must own every
wallet they debit or credit. The older nested wallet paths remain supported as aliases.

Example:

```bash
curl -X POST http://localhost:3000/transfers \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 8bc3054e-2b2e-42d2-8f02-dae64d0ed762' \
  -d '{"user_id":1,"source_wallet_id":1,"destination_wallet_id":2,"amount":500}'
```
