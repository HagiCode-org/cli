import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

describe.each(["chat", "proposal"])("hagi %s list paging", (group) => {
  const list = (...args: string[]) => ["node", "hagi", group, "list", ...args]

  it("passes the four paging options and prints nextCursor", async () => {
    const { dependencies, api, stdout } = createDependencies({
      listSessions: vi.fn().mockResolvedValue({ sessions: [], nextCursor: "next" }),
    })

    const args = ["--active-after", "2026-01-01T00:00:00.1234567Z", "--active-before", "2026-02-01", "--limit", "20", "--cursor", "abc", "--json"]
    expect(await runCli(list(...args), dependencies)).toBe(0)
    expect(api.listSessions).toHaveBeenCalledWith(
      expect.objectContaining({ activeAfter: "2026-01-01T00:00:00.1234567Z", activeBefore: "2026-02-01", limit: 20, cursor: "abc" }),
    )
    expect(JSON.parse(stdout.join(""))).toEqual({ sessions: [], nextCursor: "next" })
  })

  it("prints a null nextCursor on the last page and none without paging options", async () => {
    const { dependencies, stdout } = createDependencies({ listSessions: vi.fn().mockResolvedValue({ sessions: [] }) })

    expect(await runCli(list("--limit", "5", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual({ sessions: [], nextCursor: null })
    stdout.length = 0
    expect(await runCli(list("--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual({ sessions: [] })
  })

  it.each([
    ["--active-after", "yesterday"],
    ["--active-before", "2026-13-45"],
    ["--limit", "0"],
    ["--limit", "51"],
    ["--cursor", " "],
  ])("rejects %s %j as a usage error before any call", async (flag, value) => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(list(flag, value), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.listSessions).not.toHaveBeenCalled()
  })
})
