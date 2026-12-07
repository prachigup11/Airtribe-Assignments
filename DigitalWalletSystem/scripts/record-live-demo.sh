#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
mkdir -p demo-captures

echo "$ docker compose ps"
docker compose ps | tee demo-captures/09_docker_status.txt

echo "$ curl GET /users/1/wallets/1/balance"
curl -sS http://localhost:3000/users/1/wallets/1/balance | tee demo-captures/01_balance.json

topup_key=$(python3 -c 'import uuid; print(uuid.uuid4())')
echo "$ curl POST /users/1/wallets/1/topup"
curl -sS -X POST http://localhost:3000/users/1/wallets/1/topup \
  -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $topup_key" \
  -d '{"amount":50000}' | tee demo-captures/02_topup.json

transfer_key=$(python3 -c 'import uuid; print(uuid.uuid4())')
echo "$ curl POST /users/1/wallets/1/transfers"
curl -sS -X POST http://localhost:3000/users/1/wallets/1/transfers \
  -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $transfer_key" \
  -d '{"amount":5000,"destination_wallet_id":2}' | tee demo-captures/03_transfer.json

echo "$ retry the same POST with the same key"
curl -sS -X POST http://localhost:3000/users/1/wallets/1/transfers \
  -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $transfer_key" \
  -d '{"amount":5000,"destination_wallet_id":2}' | tee demo-captures/04_retry.json

held_key=$(python3 -c 'import uuid; print(uuid.uuid4())')
echo "$ curl POST .../transfers (large transfer)"
curl -sS -X POST http://localhost:3000/users/1/wallets/1/transfers \
  -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $held_key" \
  -d '{"amount":150000,"destination_wallet_id":2,"note":"large live demo transfer"}' \
  | tee demo-captures/11_large_held.json

recon_key=$(python3 -c 'import uuid; print(uuid.uuid4())')
echo "$ curl POST /admin/reconciliation/run"
curl -sS -X POST http://localhost:3000/admin/reconciliation/run \
  -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $recon_key" -d '{}' | tee demo-captures/06_reconciliation.json

qa_key=$(python3 -c 'import uuid; print(uuid.uuid4())')
echo "$ curl POST /users/1/statement/ask"
curl -sS -X POST http://localhost:3000/users/1/statement/ask \
  -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $qa_key" \
  -d '{"question":"How many transfers did I make in 2026-08-01 to 2026-12-31?"}' \
  | tee demo-captures/07_qa.json
