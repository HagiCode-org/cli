import { describe, expect, it, vi } from "vite-plus/test"
import { parseEventCallback } from "../../src/commands/hagitask/create"
import { runCli } from "../../src/main"
import { createDependencies } from "./testHelpers"

async function run(api: Parameters<typeof createDependencies>[0], args: string[]) {
  const made = createDependencies(api)
  const out: string[] = []
  made.dependencies.io = { ...made.dependencies.io, stdout: (text: string) => void out.push(text) }
  const exitCode = await runCli(["node", "hagi", ...args], made.dependencies)
  return { exitCode, stdout: out.join("") }
}

describe("session inbox commands", () => {
  it("lists unread sessions", async () => {
    const listUnreadSessions = vi.fn(async () => [{ sessionId: "s-1", reason: "waiting" }])
    const result = await run({ listUnreadSessions }, ["session", "unread", "--json"])
    expect(result.exitCode).toBe(0)
    expect(JSON.parse(result.stdout)).toEqual({ sessions: [{ sessionId: "s-1", reason: "waiting" }] })
  })

  it("marks a session read", async () => {
    const markSessionRead = vi.fn(async () => {})
    const result = await run({ markSessionRead }, ["session", "read", "--session-id", "s-1"])
    expect(result.exitCode).toBe(0)
    expect(markSessionRead).toHaveBeenCalledWith("s-1")
  })

  it("clears the portrait choice with auto and refuses another word", async () => {
    const setSessionPortraitVisibility = vi.fn(async () => ({ sessionId: "s-1", metadata: null }) as never)
    expect((await run({ setSessionPortraitVisibility }, ["session", "portrait", "--session-id", "s-1", "--visibility", "auto"])).exitCode).toBe(0)
    expect(setSessionPortraitVisibility).toHaveBeenCalledWith("s-1", undefined)
    expect((await run({ setSessionPortraitVisibility }, ["session", "portrait", "--session-id", "s-1", "--visibility", "maybe"])).exitCode).toBe(2)
    expect(setSessionPortraitVisibility).toHaveBeenCalledTimes(1)
  })
})

describe("catalog reads", () => {
  it("lists planning directions without icons", async () => {
    const listPlanningDirections = vi.fn(async () => [
      { id: "ui", label: "UI", description: "", artifacts: "", accent: "", icon: "data:image/avif;base64,AAAA", defaultEnabled: true },
    ])
    const result = await run({ listPlanningDirections }, ["system", "planning-directions", "list", "--locale", "zh-CN", "--json"])
    expect(listPlanningDirections).toHaveBeenCalledWith("zh-CN")
    expect(result.stdout).not.toContain("base64")
    expect(result.stdout).toContain('"ui"')
  })

  it("lists Loop templates with the files that were not used", async () => {
    const listLoopTemplates = vi.fn(async () => ({ templates: [], problems: [{ filePath: "a.md", message: "no goal" }] }))
    const result = await run({ listLoopTemplates }, ["loop", "templates", "--project-id", "p-1"])
    expect(listLoopTemplates).toHaveBeenCalledWith("p-1")
    expect(result.stdout).toContain("Not used: a.md: no goal")
  })

  it("says when an avatar has no portrait", async () => {
    const getHeroAvatarPortrait = vi.fn(async () => undefined)
    const result = await run({ getHeroAvatarPortrait }, ["hero", "avatar", "portrait", "--id", "a-1"])
    expect(result.stdout).toContain("has no portrait")
  })
})

describe("hagitask create --event", () => {
  it("parses the type and repeated parameters", () => {
    expect(parseEventCallback("session.state;session=a;session=b")).toEqual({ type: "session.state", params: [{ name: "session", values: ["a", "b"] }] })
    expect(() => parseEventCallback("session=a")).toThrow(/event type/)
  })

  it("sends the callbacks and reports the ones that were not registered", async () => {
    const createHagiTaskSession = vi.fn(async () => ({
      sessionId: "s-1",
      metadata: null,
      eventSubscriptionFailures: [{ type: "commit.completed", code: "bad", message: "unknown repo" }],
    }) as never)
    const result = await run({ createHagiTaskSession }, [
      "hagitask", "create", "--title", "t", "--project-id", "p", "--prompt-id", "x", "--event", "commit.completed;repo=repos/cli",
    ])
    expect(result.exitCode).toBe(0)
    expect(createHagiTaskSession).toHaveBeenCalledWith(
      expect.objectContaining({ eventSubscriptions: [{ type: "commit.completed", params: [{ name: "repo", values: ["repos/cli"] }] }] }),
    )
    expect(result.stdout).toContain("Event callback not registered: commit.completed (bad): unknown repo")
  })
})
