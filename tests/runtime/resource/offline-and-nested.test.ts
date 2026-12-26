import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it } from "vite-plus/test"
import { EXIT_CODES } from "../../../src/runtime/errors"
import { builtinResourceNames, directoryResourceKey, findBuiltinResource } from "../../../src/runtime/resource/definitions"
import {
  decideOffline,
  readResourceCache,
  rememberResolution,
  resourceCachePath,
  writeResourceCache,
  type ResourceCache,
} from "../../../src/runtime/resource/offlineCache"
import { outerLeaseEnvironment, parseScopeUnitListing, readOuterLease, residualUnitsForKey } from "../../../src/runtime/resource/nested"

const roots: string[] = []
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

describe("built-in resources and directory keys (design D2)", () => {
  it("knows domain-test, test and build as directory resources, and nothing else", () => {
    expect(builtinResourceNames()).toEqual(["domain-test", "test", "build"])
    expect(findBuiltinResource("domain-test")?.scope).toBe("directory")
    expect(findBuiltinResource("Domain-Test")).toBeUndefined()
  })

  it("derives the same key as the server: project, 12-hex SHA-256 of the top-level path, name", () => {
    // The same path and hash the server test pins against sha256sum.
    const path = "/home/newbe36524/repos/hagi/hagicode-mono/repos/cli"
    expect(directoryResourceKey("domain-test", path, "846f9076-3f3f-4757-88c7-1ca802a51ada")).toBe("846f9076-3f3f-4757-88c7-1ca802a51ada/3d1e782e55ff/domain-test")
    expect(directoryResourceKey("domain-test", path, undefined)).toBe("local/3d1e782e55ff/domain-test")
    expect(directoryResourceKey("domain-test", path, "  ")).toBe("local/3d1e782e55ff/domain-test")
  })
})

describe("offline decision (design D10)", () => {
  const empty: ResourceCache = {}

  it("refuses host and global scopes with exit 60, whatever the cache says", () => {
    expect(decideOffline({ name: "gpu", scope: "host", builtin: false, cache: empty })).toMatchObject({ action: "refuse", exitCode: EXIT_CODES.TRANSPORT })
    expect(decideOffline({ name: "vram", scope: "global", builtin: false, cache: empty })).toMatchObject({ action: "refuse", exitCode: EXIT_CODES.TRANSPORT })
  })

  it("refuses a name the cache marks remote, with exit 60", () => {
    const cache = rememberResolution(empty, "rig", "host", new Date("2026-12-25T00:00:00Z"))
    expect(decideOffline({ name: "rig", scope: "directory", builtin: false, cache })).toMatchObject({ action: "refuse", exitCode: EXIT_CODES.TRANSPORT })
  })

  it("runs a built-in name with a warning and no record", () => {
    const decision = decideOffline({ name: "domain-test", scope: "directory", builtin: true, cache: empty })
    expect(decision.action).toBe("run-unrecorded")
    expect(decision.action === "run-unrecorded" ? decision.warning : "").toContain("without a lease or a run record")
  })

  it("runs a name the cache marks local with a warning", () => {
    const cache = rememberResolution(empty, "lint-box", "directory", new Date("2026-12-25T00:00:00Z"))
    expect(decideOffline({ name: "lint-box", scope: "directory", builtin: false, cache }).action).toBe("run-unrecorded")
  })

  it("refuses an unknown name, because offline it cannot be told apart from a remote one", () => {
    expect(decideOffline({ name: "mystery", scope: "directory", builtin: false, cache: empty })).toMatchObject({ action: "refuse", exitCode: EXIT_CODES.TRANSPORT })
  })
})

describe("resource cache", () => {
  it("is found under XDG_STATE_HOME and round-trips through a file", () => {
    const home = mkdtempSync(join(tmpdir(), "hagi-cache-test-"))
    roots.push(home)
    expect(resourceCachePath({ XDG_STATE_HOME: home })).toBe(join(home, "hagi", "resource-cache.json"))

    const path = resourceCachePath({ XDG_STATE_HOME: home })
    expect(readResourceCache(path)).toEqual({})
    const cache = rememberResolution({}, "domain-test", "directory", new Date("2026-12-25T10:00:00Z"))
    writeResourceCache(path, cache)
    expect(readResourceCache(path)).toEqual({ "domain-test": { scope: "directory", locality: "local", updatedAt: "2026-12-25T10:00:00.000Z" } })
  })

  it("marks host and global resources remote", () => {
    const at = new Date("2026-12-25T10:00:00Z")
    expect(rememberResolution({}, "gpu", "host", at)["gpu"]?.locality).toBe("remote")
    expect(rememberResolution({}, "vram", "global", at)["vram"]?.locality).toBe("remote")
  })
})

describe("nested runs and residual scopes (design D2, D4)", () => {
  it("reads the outer lease from the environment and nothing otherwise", () => {
    expect(readOuterLease({})).toBeNull()
    expect(readOuterLease({ HAGI_RESOURCE_LEASE_ID: "  " })).toBeNull()
    expect(readOuterLease(outerLeaseEnvironment("res-1", ["local/abc/domain-test", "host/gpu"]))).toEqual({
      leaseId: "res-1",
      keys: ["local/abc/domain-test", "host/gpu"],
    })
  })

  it("parses the scope listing and finds only the units of one key", () => {
    const listing = [
      "hagi-res-res-1.scope loaded active running hagi-res local/3d1e782e55ff/domain-test",
      "hagi-res-res-2.scope loaded active running hagi-res local/other/domain-test",
      "app.slice loaded active active Application slice",
      "",
    ].join("\n")
    const units = parseScopeUnitListing(listing)
    expect(units).toEqual([
      { unit: "hagi-res-res-1.scope", description: "hagi-res local/3d1e782e55ff/domain-test" },
      { unit: "hagi-res-res-2.scope", description: "hagi-res local/other/domain-test" },
    ])
    expect(residualUnitsForKey(units, "local/3d1e782e55ff/domain-test")).toEqual(["hagi-res-res-1.scope"])
  })
})
