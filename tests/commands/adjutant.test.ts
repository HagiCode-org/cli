import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

const report = {
  id: "r1",
  createdAt: "2027-01-01T00:00:00.000Z",
  changed: false,
  needsUser: [],
  quota: [{ platform: "claude", remainingPercent: 61, pace: "fast" }],
  stillInEffect: [],
  actions: [],
}

describe("hagi adjutant", () => {
  it("submits a report and prints the server's verdict", async () => {
    const { dependencies, api, stdout } = createDependencies({ submitAdjutantReport: vi.fn().mockResolvedValue(report) })

    expect(
      await runCli(["node", "hagi", "adjutant", "report", "--quota", "claude:61:fast", "--needs-user", "reply", "--needs-user", "review"], dependencies),
    ).toBe(0)
    expect(api.submitAdjutantReport).toHaveBeenCalledWith({
      needsUser: ["reply", "review"],
      quota: [{ platform: "claude", remainingPercent: 61, pace: "fast" }],
      stillInEffect: [],
      note: undefined,
    })
    expect(stdout.join("")).toContain("No change")
  })

  it.each(["claude:61", "claude:x:fast", "claude:61:quick", ":61:ok"])("refuses --quota %s before any request", async (value) => {
    const { dependencies, api } = createDependencies({ submitAdjutantReport: vi.fn() })

    expect(await runCli(["node", "hagi", "adjutant", "report", "--quota", value], dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.submitAdjutantReport).not.toHaveBeenCalled()
  })

  it("lists the stored reports", async () => {
    const { dependencies, api, stdout } = createDependencies({ listAdjutantReports: vi.fn().mockResolvedValue([report]) })

    expect(await runCli(["node", "hagi", "adjutant", "reports", "--limit", "5"], dependencies)).toBe(0)
    expect(api.listAdjutantReports).toHaveBeenCalledWith(5)
    expect(stdout.join("")).toContain("claude 61% fast")
  })
})
