// Pure updater logic: versions, .env editing, redaction, health/drain decisions, signature identity, pruning.
import { describe, expect, it } from "vitest"

import {
  LogBuffer,
  checkTargetVersion,
  collectSecretValues,
  composeDefinesService,
  enabledGateways,
  evaluateDrain,
  evaluateHealth,
  explainDockerFailure,
  isValidImageName,
  makeRedactor,
  parseComposePs,
  readEnvVar,
  repoDigestsFor,
  selectOldImageTags,
  selectOldUpdateBackups,
  setEnvVar,
  signatureMode,
  signerIdentity,
} from "./updater-core"

describe("versions", () => {
  it("accepts only a strictly newer x.y.z target", () => {
    expect(checkTargetVersion("0.2.0", ["0.1.0", "0.1.5"]).ok).toBe(true)
    expect(checkTargetVersion("0.1.0", ["0.1.0"]).ok).toBe(false)
    expect(checkTargetVersion("v0.2.0", []).ok).toBe(false)
    expect(checkTargetVersion("0.2.0-rc.1", []).ok).toBe(false)
    expect(checkTargetVersion("0.2.0", ["dev", null, "v0.1.9"]).ok).toBe(true)
  })

  it("validates image names (no tag, no shell characters)", () => {
    expect(isValidImageName("ghcr.io/acme/gen-image")).toBe(true)
    expect(isValidImageName("ghcr.io/acme/gen-image:0.1.0")).toBe(false)
    expect(isValidImageName("ghcr.io/acme/x;rm -rf")).toBe(false)
  })
})

describe(".env editing", () => {
  const env =
    "# comment\r\nAPP_VERSION=0.1.0\r\nUPDATE_REPO='Acme/Gen-Image'\r\n"
  it("reads quoted / unquoted values", () => {
    expect(readEnvVar(env, "APP_VERSION")).toBe("0.1.0")
    expect(readEnvVar(env, "UPDATE_REPO")).toBe("Acme/Gen-Image")
    expect(readEnvVar(env, "MISSING")).toBeNull()
  })
  it("changes only the key's line and keeps CRLF", () => {
    expect(setEnvVar(env, "APP_VERSION", "0.2.0")).toBe(
      env.replace("0.1.0", "0.2.0")
    )
    expect(setEnvVar("A=1", "APP_VERSION", "0.2.0")).toBe(
      "A=1\nAPP_VERSION=0.2.0\n"
    )
    expect(() => setEnvVar(env, "APP_VERSION", "1; rm -rf /")).toThrow()
  })
  it("reads enabled gateway profiles", () => {
    expect(
      enabledGateways(
        "COMPOSE_PROFILES=updater, gemini-gateway,chatgpt-gateway"
      )
    ).toEqual(["chatgpt-gateway", "gemini-gateway"])
    expect(enabledGateways("")).toEqual([])
  })
  it("detects services defined in a compose file", () => {
    const yaml = "services:\n  web:\n    image: x\n  gemini-gateway: # g\n"
    expect(composeDefinesService(yaml, "gemini-gateway")).toBe(true)
    expect(composeDefinesService(yaml, "chatgpt-gateway")).toBe(false)
  })
})

describe("redaction", () => {
  it("masks every secret of .env and known token shapes", () => {
    const secrets = collectSecretValues(
      "POSTGRES_PASSWORD=supersecret1\nDATABASE_URL=postgres://u:pwd12345678@db/x\nAPP_DOMAIN=example.com\n"
    )
    const r = makeRedactor(secrets)
    const out = r(
      "pw supersecret1 url postgres://u:pwd12345678@db/x token ghp_abcdefghijklmnopqrstuvwxyz API_KEY=zzz host example.com"
    )
    expect(out).not.toContain("supersecret1")
    expect(out).not.toContain("pwd12345678")
    expect(out).not.toContain("ghp_abcdefghij")
    expect(out).not.toContain("zzz")
    expect(out).toContain("example") // nothing else is touched
  })
  it("keeps only the newest lines within the byte budget", () => {
    const b = new LogBuffer((s) => s, 30)
    for (let i = 0; i < 10; i++) b.add(`line-${i}`)
    expect(b.tail().endsWith("line-9")).toBe(true)
    expect(Buffer.byteLength(b.tail())).toBeLessThanOrEqual(30)
  })
})

describe("health + drain", () => {
  const ps = parseComposePs(
    '{"Service":"web","State":"running","Health":"healthy","Image":"i:0.2.0"}\n{"Service":"worker","State":"running","Health":"","Image":"i:0.2.0"}'
  )
  it("ready when every service runs the tag and web is healthy", () => {
    expect(evaluateHealth(ps, ["web", "worker"], "0.2.0").state).toBe("ready")
    expect(evaluateHealth(ps, ["web", "worker"], "0.3.0").state).toBe("pending")
    expect(
      evaluateHealth(ps, ["web", "worker", "gemini-gateway"], null).state
    ).toBe("pending")
  })
  it("failed for exited / unhealthy containers", () => {
    expect(
      evaluateHealth(
        [{ Service: "web", State: "exited", ExitCode: 1 }],
        ["web"],
        null
      ).state
    ).toBe("failed")
    expect(
      evaluateHealth(
        [{ Service: "web", State: "running", Health: "unhealthy" }],
        ["web"],
        null
      ).state
    ).toBe("failed")
  })
  it("parses the JSON-array form of old compose versions", () => {
    expect(parseComposePs('[{"Service":"web"}]')).toEqual([{ Service: "web" }])
  })
  it("drain verdicts", () => {
    expect(
      evaluateDrain({ drained: { requestId: "a" }, busyItems: 3 }, "a")
    ).toBe("drained")
    expect(
      evaluateDrain({ drained: { requestId: "b" }, busyItems: 0 }, "a")
    ).toBe("idle")
    expect(evaluateDrain({ drained: null, busyItems: 2 }, "a")).toBe("waiting")
    expect(evaluateDrain({ drained: null, busyItems: null }, "a")).toBe(
      "waiting"
    )
  })
})

describe("signature", () => {
  it("verifies only the GHCR image of UPDATE_REPO", () => {
    const env = "UPDATE_REPO=Acme/Gen-Image\n"
    expect(signatureMode("ghcr.io/acme/gen-image", env)).toBe("verify")
    expect(
      signatureMode(
        "ghcr.io/acme/gen-image",
        `${env}UPDATER_VERIFY_SIGNATURE=0\n`
      )
    ).toBe("skip-env")
    expect(signatureMode("ghcr.io/fork/gen-image", env)).toBe("skip-image")
    expect(signatureMode("ghcr.io/acme/gen-image", "")).toBe("skip-image")
  })
  it("builds the exact workflow identity", () => {
    expect(signerIdentity("Acme/Gen-Image", "1.2.3")).toBe(
      "https://github.com/Acme/Gen-Image/.github/workflows/docker.yml@refs/tags/v1.2.3"
    )
    expect(() => signerIdentity("Acme/Gen-Image", "1.2")).toThrow()
  })
  it("extracts registry digests of the right repository only", () => {
    const d = `sha256:${"a".repeat(64)}`
    expect(
      repoDigestsFor(
        JSON.stringify([`r/x@${d}`, `other/y@${d}`, "r/x@bad"]),
        "r/x"
      )
    ).toEqual([d])
    expect(repoDigestsFor("not json", "r/x")).toEqual([])
  })
})

describe("pruning + messages", () => {
  it("keeps the 3 newest pre-update dumps and drops partial leftovers", () => {
    const names = [
      "pre-update-20260101-000000.dump",
      "pre-update-20260201-000000.dump",
      "pre-update-20260301-000000.dump",
      "pre-update-20260401-000000.dump",
      "pre-update-20260402-000000.dump.partial",
      "genimage_2026-04-01_000000.dump",
      "media_2026-04-01_000000.tar.gz",
    ]
    expect(selectOldUpdateBackups(names)).toEqual([
      "pre-update-20260101-000000.dump",
      "pre-update-20260402-000000.dump.partial",
    ])
  })
  it("selects old version tags only", () => {
    expect(
      selectOldImageTags(
        ["0.1.0", "v0.0.9", "main", "0.2.0", "<none>"],
        ["0.2.0", "0.1.0"]
      )
    ).toEqual(["v0.0.9"])
  })
  it("explains common docker failures in Vietnamese", () => {
    expect(explainDockerFailure(["manifest unknown"])).toContain(
      "chưa có phiên bản"
    )
    expect(explainDockerFailure(["no space left on device"])).toContain(
      "hết dung lượng"
    )
    expect(explainDockerFailure(["something else"])).toBeNull()
  })
})
