// Liveness for the Docker healthcheck and the updater: never a version, a time, an id or an error text.
// 200 {ok:true, db:"ok"} / 503 {ok:false, db:"down"}. Depends on the database only.
import { pool } from "@/server/db"

export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "no-store" }

export async function GET() {
  try {
    await pool().query("select 1")
  } catch {
    return Response.json(
      { ok: false, db: "down" },
      { status: 503, headers: NO_STORE }
    )
  }
  return Response.json({ ok: true, db: "ok" }, { headers: NO_STORE })
}
