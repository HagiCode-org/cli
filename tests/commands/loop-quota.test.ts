import { describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

async function run(...args: string[]) {
  const context = createDependencies()
  const code = await runCli(["node", "hagi", ...args], context.dependencies)
  return { ...context, code, out: context.stdout.join(""), err: context.stderr.join("") }
}

describe("hagi loop", () => {
  it("lists and shows Loops", async () => {
    const list = await run("loop", "list", "--project-id", "project-1")
    expect(list.code).toBe(0)
    expect(list.api.listLoops).toHaveBeenCalledWith({ projectId: "project-1", includeArchived: undefined })
    expect(list.out).toContain("Translate docs")

    const get = await run("loop", "get", "--id", "loop-1")
    expect(get.code).toBe(0)
    expect(get.out).toContain("Ledger (revision 7)")
    expect(get.out).toContain("decision-1")

    const json = await run("loop", "get", "--id", "loop-1", "--json")
    expect(JSON.parse(json.out).ledger.revision).toBe(7)
  })

  it("creates and converts", async () => {
    const create = await run("loop", "create", "--project-id", "project-1", "--hero-id", "hero-1", "--goal", "g", "--acceptance", "a", "--repository", "repos/web", "--repository", "repos/cli")
    expect(create.code).toBe(0)
    expect(create.api.createLoop).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "project-1", heroId: "hero-1", goal: "g", acceptanceCriteria: "a", writableRepositories: ["repos/web", "repos/cli"] }),
    )

    const convert = await run("loop", "convert", "--session-id", "chat-1", "--goal", "g", "--acceptance", "a", "--max-cost-usd-per-day", "2.5")
    expect(convert.code).toBe(0)
    expect(convert.api.convertSessionToLoop).toHaveBeenCalledWith("chat-1", expect.objectContaining({ maxCostUsdPerDay: 2.5 }))
  })

  it("sends only the changed settings and refuses contradicting ones", async () => {
    const set = await run("loop", "settings", "--id", "loop-1", "--interval-minutes", "0", "--no-allow-push", "--clear-repositories")
    expect(set.code).toBe(0)
    const body = JSON.parse(JSON.stringify(set.api.updateLoopSettings.mock.calls[0][1]))
    expect(body).toEqual({ intervalMinutes: 0, allowPush: false, writableRepositories: [], replaceWritableRepositories: true })

    for (const args of [[], ["--repository", "a", "--clear-repositories"]]) {
      const refused = await run("loop", "settings", "--id", "loop-1", ...args)
      expect(refused.code).toBe(EXIT_CODES.USAGE)
      expect(refused.api.updateLoopSettings).not.toHaveBeenCalled()
    }
  })

  it("edits the ledger against a revision", async () => {
    const set = await run("loop", "ledger", "set", "--id", "loop-1", "--revision", "7", "--next-step", "")
    expect(set.code).toBe(0)
    expect(set.api.updateLoopLedger).toHaveBeenCalledWith("loop-1", expect.objectContaining({ expectedRevision: 7, nextStep: "", replaceDone: undefined }))

    const empty = await run("loop", "ledger", "set", "--id", "loop-1", "--revision", "7")
    expect(empty.code).toBe(EXIT_CODES.USAGE)
  })

  it("controls Loops, decisions and notes", async () => {
    expect((await run("loop", "disable", "--id", "loop-1")).api.setLoopEnabled).toHaveBeenCalledWith("loop-1", false)
    expect((await run("loop", "run", "--id", "loop-1")).api.runLoopNow).toHaveBeenCalledWith("loop-1")
    expect((await run("loop", "pause-all")).api.pauseAllLoops).toHaveBeenCalled()
    expect((await run("loop", "resolve-decision", "--id", "loop-1", "--decision-id", "d", "--ignore")).api.resolveLoopDecision).toHaveBeenCalledWith("loop-1", "d", {
      answer: undefined,
      ignore: true,
    })
    expect((await run("loop", "resolve-decision", "--id", "loop-1", "--decision-id", "d")).code).toBe(EXIT_CODES.USAGE)
    expect((await run("loop", "note", "--id", "loop-1", "--clear")).api.setLoopNextRoundNote).toHaveBeenCalledWith("loop-1", "")
  })

  it("passes the Loop options of session reads", async () => {
    const list = await run("chat", "list", "--include-loop-sessions")
    expect(list.api.listSessions).toHaveBeenCalledWith(expect.objectContaining({ includeLoopSessions: true }))

    const messages = await run("chat", "messages", "--session-id", "s", "--from-message-id", "m1", "--before-message-id", "m2")
    expect(messages.api.getSessionMessages).toHaveBeenCalledWith("s", { page: 1, order: "desc", fromMessageId: "m1", beforeMessageId: "m2" })
  })
})

describe("hagi quota", () => {
  it("lists, saves and deletes profiles", async () => {
    expect((await run("quota", "profile", "list")).out).toContain("Yield")
    const save = await run("quota", "profile", "save", "--name", "Mine", "--pause-percent", "30")
    expect(save.api.saveQuotaProfile).toHaveBeenCalledWith(expect.objectContaining({ name: "Mine", pausePercent: 30, enablesSurplusParallel: false }))
    expect((await run("quota", "profile", "delete", "--id", "x")).api.deleteQuotaProfile).toHaveBeenCalledWith("x")
  })

  it("maps override actions and requires a profile only when switching", async () => {
    const override = await run("quota", "override", "--session-id", "s", "--action", "continue-this-window")
    expect(override.api.applySessionQuotaOverride).toHaveBeenCalledWith("s", "ContinueThisWindow", undefined)
    expect((await run("quota", "override", "--session-id", "s", "--action", "switch-profile")).code).toBe(EXIT_CODES.USAGE)
  })

  it("sends the profile with a HagiTask session", async () => {
    const created = await run("hagitask", "create", "--title", "t", "--project-id", "p", "--prompt-id", "x", "--quota-profile-id", "yield", "--quota-parent-session-id", "parent")
    expect(created.api.createHagiTaskSession).toHaveBeenCalledWith(expect.objectContaining({ quotaProfileId: "yield", quotaParentSessionId: "parent" }))
  })
})

describe("hagi system release-notes", () => {
  it("lists the entries of each repository", async () => {
    const notes = await run("system", "release-notes")
    expect(notes.code).toBe(0)
    expect(notes.out).toContain("loop: add Loop commands (abc1234)")
  })
})

describe("hagi config repository-selection", () => {
  it("records paths", async () => {
    const record = await run("config", "repository-selection", "record", "--project-key", "p", "--path", "repos/web")
    expect(record.api.recordRepositorySelections).toHaveBeenCalledWith({ projectKey: "p", taskType: undefined, paths: ["repos/web"] })
    expect(record.out).toContain("repos/web")
  })
})
