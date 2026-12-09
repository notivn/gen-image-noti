// Batch progress poll: GET /api/batches/<id>/status (architecture.md §5.4, team-brief contract). The batch page polls it
// every 2 s while the batch runs. Signed-in users only; visibility = owner, admin, or everyone when team_can_view is on.
// 404 for missing / deleted / invisible batches (no existence oracle). Never cached.
import { getActiveSession } from "@/server/auth/session"
import { getBatchStatus } from "@/server/services/library"

export const dynamic = "force-dynamic"

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const NO_STORE = { "Cache-Control": "no-store" }

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await getActiveSession()
  if (!session)
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: NO_STORE }
    )
  const { id } = await ctx.params
  if (!UUID_RE.test(id))
    return Response.json(
      { error: "not_found" },
      { status: 404, headers: NO_STORE }
    )
  const payload = await getBatchStatus(session.user, id.toLowerCase())
  if (!payload)
    return Response.json(
      { error: "not_found" },
      { status: 404, headers: NO_STORE }
    )
  return Response.json(payload, { headers: NO_STORE })
}
