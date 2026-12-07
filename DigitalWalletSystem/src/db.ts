import { Pool, PoolClient } from "pg";

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL || "postgres://wallet:wallet@localhost:5432/wallet",
});

export async function getSystemActorId(): Promise<number> {
  const result = await pool.query(
    `INSERT INTO users(name,email,phone,kyc_status)
     VALUES('System API','system-api@wallet.local','0000000000','verified')
     ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name
     RETURNING id`
  );
  return Number(result.rows[0].id);
}

export interface IdempotencyResult {
  replay: boolean;
  code: number;
  body: any;
}

async function waitForIdempotency(userId: number, key: string, requestHash: string): Promise<IdempotencyResult> {
  const crypto = await import("crypto");
  for (let i = 0; i < 100; i++) {
    const row = await pool.query(
      "SELECT request_hash,status,response_code,response_body FROM idempotency_keys WHERE user_id=$1 AND key=$2::uuid",
      [userId, key]
    );
    if (!row.rowCount) {
      await new Promise(resolve => setTimeout(resolve, 20));
      continue;
    }
    const current = row.rows[0];
    if (current.request_hash !== requestHash) {
      return { replay: true, code: 422, body: { code: "IDEMPOTENCY_KEY_REUSED", message: "The key was used with a different request body", request_id: crypto.randomUUID() } };
    }
    if (current.status === "completed") {
      return { replay: true, code: current.response_code, body: current.response_body };
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  return { replay: true, code: 409, body: { code: "REQUEST_IN_PROGRESS", message: "The original request is still processing", request_id: crypto.randomUUID() } };
}

export async function runIdempotent(
  userId: number,
  key: string,
  body: unknown,
  operation: (client: PoolClient) => Promise<{ code: number; body: any }>
): Promise<IdempotencyResult> {
  const crypto = await import("crypto");
  const hash = crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex");
  const client = await pool.connect();
  let wonKey = false;
  let replayOnConflict: IdempotencyResult | null = null;
  try {
    await client.query("BEGIN");
    const existing = await client.query(
      "SELECT key, request_hash, status, response_code, response_body FROM idempotency_keys WHERE user_id=$1 AND key=$2 FOR UPDATE",
      [userId, key]
    );
    if (existing.rowCount) {
      const row = existing.rows[0];
      await client.query("ROLLBACK");
      if (row.request_hash !== hash) {
        return { replay: true, code: 422, body: { code: "IDEMPOTENCY_KEY_REUSED", message: "The key was used with a different request body", request_id: crypto.randomUUID() } };
      }
      if (row.status !== "completed") {
        return await waitForIdempotency(userId, key, hash);
      }
      return { replay: true, code: row.response_code, body: row.response_body };
    }

    await client.query(
      "INSERT INTO idempotency_keys(user_id,key,request_hash,status) VALUES($1,$2::uuid,$3,'processing')",
      [userId, key, hash]
    );
    await client.query("COMMIT");
    wonKey = true;
  } catch (error: any) {
    await client.query("ROLLBACK");
    if (error.code !== "23505") throw error;
    const replay = await pool.query(
      "SELECT request_hash,status,response_code,response_body FROM idempotency_keys WHERE user_id=$1 AND key=$2::uuid",
      [userId, key]
    );
    if (replay.rowCount) {
      const row = replay.rows[0];
      if (row.request_hash !== hash) {
        replayOnConflict = { replay: true, code: 422, body: { code: "IDEMPOTENCY_KEY_REUSED", message: "The key was used with a different request body", request_id: crypto.randomUUID() } };
      } else if (row.status === "completed") {
        replayOnConflict = { replay: true, code: row.response_code, body: row.response_body };
      } else {
        replayOnConflict = await waitForIdempotency(userId, key, hash);
      }
    }
  } finally {
    client.release();
  }

  if (!wonKey) {
    if (replayOnConflict) return replayOnConflict;
    throw new Error("Could not reserve idempotency key");
  }

  // Commit the processing key separately, then run the operation in its own transaction.
  const operationClient = await pool.connect();
  try {
    await operationClient.query("BEGIN");
    await operationClient.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    const result = await operation(operationClient);
    await operationClient.query(
      "UPDATE idempotency_keys SET status='completed',response_code=$1,response_body=$2::jsonb,updated_at=now() WHERE user_id=$3 AND key=$4::uuid",
      [result.code, JSON.stringify(result.body), userId, key]
    );
    await operationClient.query("COMMIT");
    return { replay: false, code: result.code, body: result.body };
  } catch (error: any) {
    await operationClient.query("ROLLBACK");
    const status = error.status || (error.code === "23505" ? 409 : error.code?.startsWith("22") ? 400 : 500);
    const responseCode = error.status
      ? error.code || "REQUEST_ERROR"
      : error.code === "23505"
        ? "CONFLICT"
        : error.code?.startsWith("22")
          ? "VALIDATION_ERROR"
          : "INTERNAL_ERROR";
    const body = {
      code: responseCode,
      message: error.message || "Unexpected error",
      request_id: crypto.randomUUID(),
    };
    await operationClient.query(
      "UPDATE idempotency_keys SET status='completed',response_code=$1,response_body=$2::jsonb,updated_at=now() WHERE user_id=$3 AND key=$4::uuid",
      [status, JSON.stringify(body), userId, key]
    );
    // The update itself must be committed outside the operation transaction.
    await operationClient.query("COMMIT");
    return { replay: false, code: status, body };
  } finally {
    operationClient.release();
  }
}
