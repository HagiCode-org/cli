import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { createDependencies } from "./testHelpers"

const continuation = (...args: string[]) => ["node", "hagi", "session", "continuation", ...args]

describe("hagi session continuation", () => {
  it("reads the continuation for a target with trimmed ids and prints the response as JSON", async () => {
    const response = {
      outcome: "ready",
      text: "Carry the telemetry work into a proposal.",
      sourceSessionId: "session-1",
      projectId: "project-1",
      editScope: { repositories: [{ path: "repos/cli", name: "cli", missing: false, projectId: null }], vaults: [] },
      referenceScope: { repositories: [], vaults: [] },
    }
    const made = createDependencies({ getSessionContinuation: vi.fn().mockResolvedValue(response) })

    expect(
      await runCli(
        continuation("--session-id", " session-1 ", "--target-kind", "Proposal", "--locale", " zh-CN ", "--next-step", "Write tests", "--next-step", "Update docs", "--json"),
        made.dependencies,
      ),
    ).toBe(0)
    expect(made.api.getSessionContinuation).toHaveBeenCalledExactlyOnceWith("session-1", {
      targetKind: "proposal",
      locale: "zh-CN",
      nextSteps: ["Write tests", "Update docs"],
    })
    expect(JSON.parse(made.stdout.join(""))).toEqual(response)
    for (const [name, method] of Object.entries(made.api)) {
      if (name !== "getSessionContinuation") expect(method).not.toHaveBeenCalled()
    }
  })

  it("prints the outcome, both scopes and the text in human form", async () => {
    const made = createDependencies({
      getSessionContinuation: vi.fn().mockResolvedValue({
        outcome: "ready",
        text: "Carry the telemetry work into a proposal.",
        sourceSessionId: "session-1",
        projectId: "project-1",
        editScope: { repositories: [{ path: "repos/cli", name: "cli", missing: true }], vaults: [] },
        referenceScope: { repositories: [], vaults: [{ id: "vault-1", name: "Notes", missing: false }] },
      }),
    })

    expect(await runCli(continuation("--session-id", "session-1", "--target-kind", "session"), made.dependencies)).toBe(0)
    const output = made.stdout.join("")
    expect(output).toContain("Source session")
    expect(output).toContain("repository repos/cli (cli) [missing]")
    expect(output).toContain("vault vault-1 (Notes)")
    expect(output).toContain("Carry the telemetry work into a proposal.")
  })

  it.each([
    ["an unknown target", ["--target-kind", "chat"]],
    ["a missing target", []],
  ])("refuses %s with a usage error before any network call", async (_label, targetArgs) => {
    const made = createDependencies()

    expect(await runCli(continuation("--session-id", "session-1", ...targetArgs), made.dependencies)).toBe(2)
    expect(made.api.getSessionContinuation).not.toHaveBeenCalled()
  })
})
