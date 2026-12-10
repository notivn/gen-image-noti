import { describe, expect, it } from "vitest"

import { hashSharePassword, verifySharePassword } from "./password"

describe("share password (scrypt)", () => {
  it("verifies the right password and refuses a wrong one", async () => {
    const stored = await hashSharePassword("mật-khẩu-đúng-123")
    expect(stored).toMatch(
      /^scrypt\$16384\$16\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{86}$/
    )
    expect(stored).not.toContain("mật-khẩu")
    await expect(
      verifySharePassword("mật-khẩu-đúng-123", stored)
    ).resolves.toBe(true)
    await expect(
      verifySharePassword("mật-khẩu-đúng-124", stored)
    ).resolves.toBe(false)
    await expect(verifySharePassword("", stored)).resolves.toBe(false)
  })

  it("salts every hash (same password, different stored values)", async () => {
    const a = await hashSharePassword("cung-mat-khau")
    const b = await hashSharePassword("cung-mat-khau")
    expect(a).not.toBe(b)
    await expect(verifySharePassword("cung-mat-khau", b)).resolves.toBe(true)
  })

  it("treats composed and decomposed Vietnamese the same (NFC)", async () => {
    const composed = "Tết2027ảnh".normalize("NFC")
    const decomposed = composed.normalize("NFD")
    expect(decomposed).not.toBe(composed)
    const stored = await hashSharePassword(decomposed)
    await expect(verifySharePassword(composed, stored)).resolves.toBe(true)
  })

  it("refuses malformed or tampered stored values without throwing", async () => {
    const good = await hashSharePassword("abcdefgh")
    const parts = good.split("$")
    const variants = [
      null,
      undefined,
      "",
      "plain",
      good.replace("scrypt", "bcrypt"),
      // a tampered cost must never make the server allocate huge memory
      ["scrypt", String(2 ** 24), ...parts.slice(2)].join("$"),
      ["scrypt", parts[1], "64", ...parts.slice(3)].join("$"),
      [...parts.slice(0, 4), "c2hvcnQ", parts[5]].join("$"),
      [...parts.slice(0, 5), "AAAA"].join("$"),
      `${good}$extra`,
    ]
    for (const v of variants)
      await expect(verifySharePassword("abcdefgh", v)).resolves.toBe(false)
  })
})
