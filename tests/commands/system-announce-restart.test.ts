import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { parseRestartDelaySeconds } from "../../src/commands/system"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

const announced = {
  announcementId: "restart-0123",
  scheduledAt: "2026-12-28T08:05:00Z",
  serverStartedAt: "2026-12-27T20:00:00Z",
}

describe("parseRestartDelaySeconds", () => {
  it("reads seconds, or a number with s, m, h or d", () => {
    expect(parseRestartDelaySeconds("90")).toBe(90)
    expect(parseRestartDelaySeconds("5m")).toBe(300)
    expect(parseRestartDelaySeconds("2h")).toBe(7200)
    expect(parseRestartDelaySeconds("1d")).toBe(86400)
  })

  it("accepts the edges, 1 second and 24 hours", () => {
    expect(parseRestartDelaySeconds("1s")).toBe(1)
    expect(parseRestartDelaySeconds("24h")).toBe(86400)
  })

  it.each(["0s", "0", "86401", "25h", "1.5m", "soon", "5x", ""])("refuses %s as a usage error", (value) => {
    expect(() => parseRestartDelaySeconds(value)).toThrow(/--in/)
  })
})

describe("hagi system announce-restart", () => {
  it("announces a restart five minutes ahead by default", async () => {
    const { dependencies, api, stdout } = createDependencies({ announceRestart: vi.fn().mockResolvedValue(announced) })

    expect(await runCli(["node", "hagi", "system", "announce-restart"], dependencies)).toBe(0)
    expect(api.announceRestart).toHaveBeenCalledWith({ delaySeconds: 300, note: undefined })
    const output = stdout.join("")
    expect(output).toMatch(/^announcementId\s+restart-0123$/m)
    expect(output).toMatch(/^scheduledAt\s+2026-12-28T08:05:00Z$/m)
  })

  it("sends the delay and the note as given", async () => {
    const { dependencies, api } = createDependencies({ announceRestart: vi.fn().mockResolvedValue(announced) })

    expect(await runCli(["node", "hagi", "system", "announce-restart", "--in", "2h", "--note", "  upgrade  "], dependencies)).toBe(0)
    expect(api.announceRestart).toHaveBeenCalledWith({ delaySeconds: 7200, note: "upgrade" })
  })

  it("prints the announcement as JSON with --json", async () => {
    const { dependencies, stdout } = createDependencies({ announceRestart: vi.fn().mockResolvedValue(announced) })

    expect(await runCli(["node", "hagi", "system", "announce-restart", "--in", "30s", "--json"], dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(announced)
  })

  it.each(["0s", "25h", "soon"])("refuses --in %s before any request with the usage exit code", async (value) => {
    const { dependencies, api } = createDependencies({ announceRestart: vi.fn() })

    expect(await runCli(["node", "hagi", "system", "announce-restart", "--in", value], dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.announceRestart).not.toHaveBeenCalled()
  })
})
