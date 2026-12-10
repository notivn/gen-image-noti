// Release check (no DB): GitHub answers -> LatestRelease, friendly errors, notes sanitising, update_state transitions.
import { describe, expect, it } from "vitest"

import { settingDefault } from "@/server/settings/app-settings"

import {
  checkLatestRelease,
  checkOutcomeSince,
  DEFAULT_UPDATE_REPO,
  fetchLatestRelease,
  latestFromState,
  nextUpdateState,
  notesPreview,
  readUpdateSource,
  runningVersion,
  sanitizeNotes,
} from "./check"

const NOW = new Date("2026-12-09T10:00:00Z")
const SRC = {
  repo: "Acme/Gen-Image",
  token: "ghp_secretTokenValue0123456789abcdef",
}

type Route = {
  status: number
  body?: unknown
  headers?: Record<string, string>
}
function fakeFetch(routes: Record<string, Route>) {
  const calls: Array<{ url: string; auth: string | null }> = []
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, auth: new Headers(init?.headers).get("authorization") })
    const path = url.replace("https://api.github.com/repos/Acme/Gen-Image", "")
    const r = routes[path] ?? { status: 404, body: { message: "Not Found" } }
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), {
      status: r.status,
      headers: r.headers,
    })
  }) as typeof fetch
  return { impl, calls }
}

describe("fetchLatestRelease", () => {
  it("reads the latest published release with its notes", async () => {
    const f = fakeFetch({
      "/releases/latest": {
        status: 200,
        body: {
          tag_name: "v0.2.0",
          body: "Gen Image by noti.vn - phiên bản 0.2.0\r\n‮đảo\u0000\nTÍNH NĂNG",
          html_url: "https://github.com/Acme/Gen-Image/releases/tag/v0.2.0",
          published_at: "2026-12-01T00:00:00Z",
        },
      },
    })
    const r = await fetchLatestRelease({
      source: SRC,
      fetchImpl: f.impl,
      now: NOW,
    })
    expect(r).toMatchObject({
      version: "0.2.0",
      tag: "v0.2.0",
      publishedAt: "2026-12-01T00:00:00.000Z",
    })
    expect(r.notes).toBe(
      "Gen Image by noti.vn - phiên bản 0.2.0\nđảo\nTÍNH NĂNG"
    )
    expect(f.calls[0]!.auth).toBe(`Bearer ${SRC.token}`)
  })

  it("falls back to the highest strict semver tag (no -rc) when there is no release", async () => {
    const f = fakeFetch({
      "/tags?per_page=100": {
        status: 200,
        body: [
          { name: "v0.3.0-rc.1" },
          { name: "v0.2.1" },
          { name: "v0.10.0" },
          { name: "latest" },
        ],
      },
    })
    const r = await fetchLatestRelease({
      source: SRC,
      fetchImpl: f.impl,
      now: NOW,
    })
    expect(r.version).toBe("0.10.0")
  })

  it("skips a pre-release marked latest", async () => {
    const f = fakeFetch({
      "/releases/latest": {
        status: 200,
        body: { tag_name: "v0.3.0", prerelease: true },
      },
      "/tags?per_page=100": { status: 200, body: [{ name: "v0.2.0" }] },
    })
    expect(
      (await fetchLatestRelease({ source: SRC, fetchImpl: f.impl })).version
    ).toBe("0.2.0")
  })

  it("maps GitHub errors to Vietnamese messages without the token", async () => {
    const limited = fakeFetch({
      "/releases/latest": {
        status: 403,
        headers: {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(NOW.getTime() / 1000 + 600),
        },
      },
    })
    const r = await checkLatestRelease({
      source: SRC,
      fetchImpl: limited.impl,
      now: NOW,
    })
    expect(r).toMatchObject({ ok: false, code: "rate_limited" })
    expect(!r.ok && r.message).toContain("10 phút")
    const unauthorized = fakeFetch({ "/releases/latest": { status: 401 } })
    const u = await checkLatestRelease({
      source: SRC,
      fetchImpl: unauthorized.impl,
    })
    expect(u).toMatchObject({ ok: false, code: "unauthorized" })
    expect(JSON.stringify(u)).not.toContain(SRC.token)
  })

  it("defaults to the project repo, UPDATE_REPO overrides, none turns checks off", () => {
    expect(readUpdateSource({}).repo).toBe(DEFAULT_UPDATE_REPO)
    expect(readUpdateSource({ UPDATE_REPO: "  " }).repo).toBe(
      DEFAULT_UPDATE_REPO
    )
    expect(readUpdateSource({ UPDATE_REPO: "acme/fork" }).repo).toBe(
      "acme/fork"
    )
    expect(readUpdateSource({ UPDATE_REPO: "None" }).repo).toBeNull()
    expect(readUpdateSource({}).token).toBeNull()
  })

  it("requires a configured, valid repo", async () => {
    expect(
      await checkLatestRelease({ source: { repo: null, token: null } })
    ).toMatchObject({ code: "no_repo" })
    expect(
      await checkLatestRelease({ source: { repo: "../x", token: null } })
    ).toMatchObject({ code: "bad_repo" })
  })

  it("never follows a redirect outside api.github.com", async () => {
    const f = fakeFetch({
      "/releases/latest": {
        status: 302,
        headers: { location: "https://evil.example/x" },
      },
    })
    const r = await checkLatestRelease({ source: SRC, fetchImpl: f.impl })
    expect(r).toMatchObject({ ok: false, code: "unavailable" })
    expect(f.calls).toHaveLength(1)
  })

  it("reports network failures", async () => {
    const r = await checkLatestRelease({
      source: SRC,
      fetchImpl: (async () => {
        throw new TypeError("fetch failed")
      }) as typeof fetch,
    })
    expect(r).toMatchObject({ ok: false, code: "network" })
  })
})

describe("notes + state", () => {
  it("caps notes at 4000 chars", () => {
    const s = sanitizeNotes("a".repeat(5000))
    expect(s.length).toBe(4000)
    expect(s.endsWith("…")).toBe(true)
  })
  it("previews the first non-empty lines", () => {
    expect(notesPreview("\nA\n\n B \nC\nD")).toEqual(["A", "B", "C"])
    expect(notesPreview(null)).toEqual([])
  })
  it("preview skips section titles and list markers", () => {
    expect(
      notesPreview(
        "Gen Image by noti.vn - phiên bản 0.2.0\n\nTÍNH NĂNG\n\n- Ghép UGC nhanh hơn.\n## Sửa lỗi\n* Sửa lỗi logo"
      )
    ).toEqual([
      "Gen Image by noti.vn - phiên bản 0.2.0",
      "Ghép UGC nhanh hơn.",
      "Sửa lỗi logo",
    ])
  })
  it("success replaces the release, failure keeps it and stores the error", () => {
    const empty = settingDefault("update_state")
    const ok = nextUpdateState(empty, {
      ok: true,
      release: {
        version: "0.2.0",
        tag: "v0.2.0",
        publishedAt: null,
        notes: "n",
        url: "https://github.com/x/y",
        checkedAt: NOW.toISOString(),
      },
    })
    expect(latestFromState(ok)?.version).toBe("0.2.0")
    const later = new Date(NOW.getTime() + 1000)
    const failed = nextUpdateState(
      ok,
      { ok: false, code: "network", message: "mạng lỗi" },
      later
    )
    expect(latestFromState(failed)?.version).toBe("0.2.0")
    expect(failed.checkError).toEqual({
      at: later.toISOString(),
      message: "mạng lỗi",
      code: "network",
    })
    expect(checkOutcomeSince(failed, later)).toEqual({
      state: "failed",
      message: "mạng lỗi",
    })
    expect(checkOutcomeSince(ok, NOW)).toEqual({ state: "ok" })
    expect(checkOutcomeSince(ok, later)).toBeNull()
  })
  it("running version: baked build version wins over package.json", () => {
    expect(runningVersion({ APP_BUILD_VERSION: "v1.2.3" })).toBe("1.2.3")
    expect(runningVersion({ APP_BUILD_VERSION: "dev" })).toBe("dev")
    expect(runningVersion({})).toMatch(/^\d+\.\d+\.\d+$/)
  })
})
