import { describe, expect, it } from "vitest"

import { SHARE_LINK_MODES as DB_MODES } from "@/server/db/enums"

import {
  computeShareExpiry,
  createShareLinkSchema,
  expiryMinutes,
  parseShareListFilter,
  SHARE_LINK_MODES,
  shareExpirySchema,
  updateShareLinkSchema,
} from "./share-links"

const ITEM = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"

describe("share-link expiry", () => {
  it.each([
    [{ kind: "in", amount: 4, unit: "minutes" }, false],
    [{ kind: "in", amount: 5, unit: "minutes" }, true],
    [{ kind: "in", amount: 1, unit: "hours" }, true],
    [{ kind: "in", amount: 365, unit: "days" }, true],
    [{ kind: "in", amount: 366, unit: "days" }, false],
    [{ kind: "in", amount: 8760, unit: "hours" }, true],
    [{ kind: "in", amount: 8761, unit: "hours" }, false],
    [{ kind: "in", amount: 0, unit: "days" }, false],
    [{ kind: "in", amount: -1, unit: "days" }, false],
    [{ kind: "in", amount: 1.5, unit: "days" }, false],
    [{ kind: "in", amount: Number.NaN, unit: "days" }, false],
    [{ kind: "in", amount: 1, unit: "weeks" }, false],
    [{ kind: "never" }, true],
    [{ kind: "forever" }, false],
  ])("%j -> valid=%s", (input, valid) => {
    expect(shareExpirySchema.safeParse(input).success).toBe(valid)
  })

  it("computes the absolute expiry from now (null = never)", () => {
    const now = new Date("2026-12-10T00:00:00Z")
    expect(computeShareExpiry({ kind: "never" }, now)).toBeNull()
    expect(
      computeShareExpiry({ kind: "in", amount: 90, unit: "minutes" }, now)
    ).toEqual(new Date("2026-12-10T01:30:00Z"))
    expect(
      computeShareExpiry({ kind: "in", amount: 2, unit: "days" }, now)
    ).toEqual(new Date("2026-12-12T00:00:00Z"))
    expect(expiryMinutes({ kind: "in", amount: 24, unit: "hours" })).toBe(1440)
  })
})

describe("createShareLinkSchema", () => {
  const base = {
    itemId: ITEM,
    mode: "public",
    expiry: { kind: "never" },
    allowDownload: true,
  }

  it("drops the password unless the mode needs it", () => {
    const r = createShareLinkSchema.parse({ ...base, password: "ignored-pass" })
    expect(r.password).toBeNull()
  })

  it("requires a password of 8..128 chars in mode password", () => {
    const missing = createShareLinkSchema.safeParse({
      ...base,
      mode: "password",
    })
    expect(missing.success).toBe(false)
    expect(missing.error?.issues[0]?.path).toEqual(["password"])
    expect(
      createShareLinkSchema.safeParse({
        ...base,
        mode: "password",
        password: "1234567",
      }).success
    ).toBe(false)
    expect(
      createShareLinkSchema.safeParse({
        ...base,
        mode: "password",
        password: "x".repeat(129),
      }).success
    ).toBe(false)
    const ok = createShareLinkSchema.parse({
      ...base,
      mode: "password",
      password: "Tết".normalize("NFD") + "12345",
    })
    expect(ok.password).toBe("Tết12345".normalize("NFC"))
  })

  it("refuses unknown modes and malformed ids", () => {
    expect(
      createShareLinkSchema.safeParse({ ...base, mode: "everyone" }).success
    ).toBe(false)
    expect(
      createShareLinkSchema.safeParse({ ...base, itemId: "../etc" }).success
    ).toBe(false)
  })
})

describe("updateShareLinkSchema", () => {
  it("accepts keep + an empty password (= keep the current one)", () => {
    const r = updateShareLinkSchema.parse({
      linkId: ITEM,
      mode: "password",
      password: "",
      expiry: { kind: "keep" },
      allowDownload: false,
    })
    expect(r.password).toBeNull()
    expect(r.expiry).toEqual({ kind: "keep" })
  })

  it("validates a new password", () => {
    expect(
      updateShareLinkSchema.safeParse({
        linkId: ITEM,
        mode: "password",
        password: "short",
        expiry: { kind: "keep" },
        allowDownload: true,
      }).success
    ).toBe(false)
  })
})

describe("share list filter + modes", () => {
  it("parses ?status= with a safe default", () => {
    expect(parseShareListFilter("revoked")).toBe("revoked")
    expect(parseShareListFilter("nope")).toBe("all")
    expect(parseShareListFilter(["active"])).toBe("all")
    expect(parseShareListFilter(undefined)).toBe("all")
  })

  it("client modes are the database CHECK values", () => {
    expect([...SHARE_LINK_MODES]).toEqual([...DB_MODES])
  })
})
