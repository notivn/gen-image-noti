// GET /api/updates/status (update-system.md §6): live update state for /settings/updates (polled every 2.5 s while an
// update runs, 30 s otherwise). 401 signed out, 404 for staff (the page does not exist for them), 503 on DB errors.
// Always no-store.
import { getActiveSession } from "@/server/auth/session"
import { getUpdateStatus } from "@/server/updates/service"

export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "no-store" }

export async function GET() {
  let session
  try {
    session = await getActiveSession()
  } catch {
    return Response.json(
      { error: "unavailable" },
      { status: 503, headers: NO_STORE }
    )
  }
  if (!session)
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: NO_STORE }
    )
  if (session.user.role !== "admin")
    return Response.json(
      { error: "not_found" },
      { status: 404, headers: NO_STORE }
    )
  try {
    return Response.json(await getUpdateStatus(session.user), {
      headers: NO_STORE,
    })
  } catch {
    return Response.json(
      { error: "unavailable" },
      { status: 503, headers: NO_STORE }
    )
  }
}
