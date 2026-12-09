// GET /api/batches/[id]/download and /status: access, no-store, a valid STORE zip with camera names and only output JPGs.
import { rmSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

vi.hoisted(() => {
  const tmp = process.env.TMPDIR || process.env.TEMP || "/tmp"
  process.env.MEDIA_DIR = `${tmp}/gen-image-zip-${Date.now()}-${Math.random().toString(36).slice(2)}`
})

const session = vi.hoisted(() => ({
  current: null as null | {
    user: { id: string; role: "admin" | "staff"; email: string }
  },
}))
vi.mock("@/server/auth/session", () => ({
  getActiveSession: async () => session.current,
}))

import { db, withTx } from "@/server/db"
import { appSettings } from "@/server/db/schema"
import {
  holdTestLock,
  isTestDbReady,
  TEAM_SETTING_TEST_LOCK,
} from "@/server/db/test-utils"
import {
  makeBatch,
  makeUsers,
  removeUsers,
  type FixtureUser,
} from "@/server/services/library-test-fixtures"
import { setSetting } from "@/server/settings/app-settings"
import { readAssetBuffer } from "@/server/storage/media-store"

import { GET as getStatus } from "../status/route"
import { GET as getZip } from "./route"

/** Entries of a zip from its central directory: name + stored bytes (method must be STORE). */
function readZip(
  buf: Buffer
): { name: string; data: Buffer; method: number }[] {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (eocd < 0) throw new Error("no EOCD")
  const total = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const out: { name: string; data: Buffer; method: number }[] = []
  for (let i = 0; i < total; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50)
      throw new Error("bad central header")
    const method = buf.readUInt16LE(p + 10)
    const size = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8")
    const lNameLen = buf.readUInt16LE(local + 26)
    const lExtraLen = buf.readUInt16LE(local + 28)
    const start = local + 30 + lNameLen + lExtraLen
    out.push({ name, method, data: buf.subarray(start, start + size) })
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const req = (url: string) => new Request(`http://localhost${url}`)

const hasDb = isTestDbReady()
const tag = randomUUID().slice(0, 8)
let owner: FixtureUser
let stranger: FixtureUser
let batchId = ""
let itemIds: string[] = []

describe.skipIf(!hasDb)("batch routes", () => {
  // team_can_view is one global row: files that change it must not overlap
  let releaseTeamLock: () => Promise<void> = async () => {}
  beforeAll(async () => {
    releaseTeamLock = await holdTestLock(TEAM_SETTING_TEST_LOCK)
    ;[owner, stranger] = await makeUsers(tag, ["staff", "staff"])
    const b = await makeBatch(
      owner.id,
      [
        { status: "done" },
        { status: "done" },
        { status: "failed", errorMessage: "x" },
      ],
      {
        status: "partial",
      }
    )
    batchId = b.batch.id
    itemIds = b.itemIds
    await withTx((tx) =>
      setSetting(tx, "team_can_view", false, null, { log: false })
    )
  })

  afterAll(async () => {
    if (!hasDb) return
    await removeUsers([owner.id, stranger.id])
    await db.delete(appSettings).where(eq(appSettings.key, "team_can_view"))
    rmSync(process.env.MEDIA_DIR!, { recursive: true, force: true })
    await releaseTeamLock()
  })

  it("401 signed out, 404 for invalid / invisible batches, all no-store", async () => {
    session.current = null
    let res = await getZip(
      req(`/api/batches/${batchId}/download`),
      ctx(batchId)
    )
    expect(res.status).toBe(401)
    res = await getStatus(req(`/api/batches/${batchId}/status`), ctx(batchId))
    expect(res.status).toBe(401)
    session.current = { user: stranger }
    res = await getZip(req(`/api/batches/${batchId}/download`), ctx(batchId))
    expect(res.status).toBe(404)
    res = await getStatus(req(`/api/batches/${batchId}/status`), ctx(batchId))
    expect(res.status).toBe(404)
    expect(res.headers.get("cache-control")).toBe("no-store")
    res = await getStatus(req(`/api/batches/nope/status`), ctx("nope"))
    expect(res.status).toBe(404)
    session.current = { user: owner }
    res = await getZip(
      req(`/api/batches/${batchId}/download?items=x`),
      ctx(batchId)
    )
    expect(res.status).toBe(400)
  })

  it("status: JSON payload of the contract", async () => {
    session.current = { user: owner }
    const res = await getStatus(
      req(`/api/batches/${batchId}/status`),
      ctx(batchId)
    )
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("no-store")
    const body = await res.json()
    expect(body).toMatchObject({
      id: batchId,
      status: "partial",
      count: 3,
      doneCount: 2,
      failedCount: 1,
    })
    expect(body.items).toHaveLength(3)
  })

  it("zip: every finished image, camera names, STORE, bytes equal the output JPGs", async () => {
    session.current = { user: owner }
    const res = await getZip(
      req(`/api/batches/${batchId}/download`),
      ctx(batchId)
    )
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("application/zip")
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="lo-anh-\d{8}-\d{4}\.zip"/
    )
    const buf = Buffer.from(await res.arrayBuffer())
    expect(Number(res.headers.get("content-length"))).toBe(buf.length)
    const entries = readZip(buf)
    expect(entries).toHaveLength(2)
    for (const e of entries) {
      expect(e.name).toMatch(/^IMG_\d{8}_\d{6}(_\d+)?\.jpg$/)
      expect(e.method).toBe(0)
      expect(e.data.subarray(0, 2).toString("hex")).toBe("ffd8")
    }
    const detail = await (
      await import("@/server/services/library")
    ).getBatchDetail(owner, batchId)
    const first = await readAssetBuffer(detail!.items[0]!.outputAssetId!)
    expect(entries.some((e) => Buffer.compare(e.data, first!) === 0)).toBe(true)
    // no PNG (master) inside
    expect(
      entries.some((e) => e.data.subarray(1, 4).toString() === "PNG")
    ).toBe(false)
  })

  it("zip of selected items; 404 when nothing is downloadable", async () => {
    session.current = { user: owner }
    let res = await getZip(
      req(`/api/batches/${batchId}/download?items=${itemIds[1]}`),
      ctx(batchId)
    )
    expect(readZip(Buffer.from(await res.arrayBuffer()))).toHaveLength(1)
    res = await getZip(
      req(`/api/batches/${batchId}/download?items=${itemIds[2]}`),
      ctx(batchId)
    )
    expect(res.status).toBe(404)
  })
})
