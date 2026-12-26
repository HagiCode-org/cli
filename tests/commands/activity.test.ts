import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import type { ActivityEntryDto } from "../../src/runtime/hagiApi"
import { createDependencies } from "./testHelpers"

const USER_ENTRY: ActivityEntryDto = {
  seq: 2,
  at: "2026-12-25T10:00:00Z",
  actor: "user",
  via: "web",
  action: "session.create",
  sessionId: "session-web",
  count: 1,
  data: { title: "Fix login" },
}

const AGENT_ENTRY: ActivityEntryDto = {
  seq: 7,
  at: "2026-12-25T11:00:00Z",
  actor: "agent",
  via: "server",
  actorSessionId: "session-agent",
  action: "turn.complete",
  sessionId: "session-agent",
  count: 1,
}

async function run(...args: string[]) {
  const created = createDependencies({ listActivities: vi.fn().mockResolvedValue({ user: [USER_ENTRY], agent: [AGENT_ENTRY] }) })
  created.dependencies.now = () => Date.parse("2026-12-25T12:00:00Z")
  const exitCode = await runCli(["node", "hagi", "activity", "list", ...args], created.dependencies)
  return { exitCode, listActivities: vi.mocked(created.api.listActivities), out: created.stdout.join(""), err: created.stderr.join("") }
}

describe("activity list command", () => {
  it("asks for 50 entries per list with no filter by default", async () => {
    const { exitCode, listActivities } = await run()

    expect(exitCode).toBe(0)
    expect(listActivities).toHaveBeenCalledWith({ actor: undefined, action: undefined, sessionId: undefined, since: undefined, limit: 50 })
  })

  it("sends every filter, turning --since into a time", async () => {
    const { listActivities } = await run("--limit", "500", "--actor", "agent", "--action", "session.*", "--session-id", "s-1", "--since", "2h")

    expect(listActivities).toHaveBeenCalledWith({ actor: "agent", action: "session.*", sessionId: "s-1", since: "2026-12-25T10:00:00.000Z", limit: 500 })
  })

  it.each([
    ["30m", "2026-12-25T11:30:00.000Z"],
    ["7d", "2026-12-18T12:00:00.000Z"],
  ])("reads --since %s", async (duration, expected) => {
    const { listActivities } = await run("--since", duration)

    expect(listActivities.mock.calls[0]?.[0].since).toBe(expected)
  })

  it.each([
    [["--limit", "501"], "--limit must be 500 or less."],
    [["--limit", "0"], "--limit must be at least 1."],
    [["--actor", "robot"], "Allowed choices are user, agent."],
    [["--since", "2w"], "--since must be a duration"],
    [["--since", "0m"], "--since must be a duration"],
  ])("refuses %j before any backend call", async (args, message) => {
    const { exitCode, listActivities, err } = await run(...args)

    expect(exitCode).toBe(2)
    expect(err).toContain(message)
    expect(listActivities).not.toHaveBeenCalled()
  })

  it("prints the two lists under separate headings", async () => {
    const { out } = await run()

    const [user, agent] = out.split("Agent activity")
    expect(user).toContain("User activity")
    expect(user).toContain("session.create")
    expect(user).not.toContain("turn.complete")
    expect(user).toContain('{"title":"Fix login"}')
    expect(agent).toContain("turn.complete")
    expect(agent).toContain("From session")
    expect(agent).not.toContain("session.create")
  })

  it.each([
    ["user", "User activity", "Agent activity"],
    ["agent", "Agent activity", "User activity"],
  ])("prints only one heading with --actor %s", async (actor, shown, hidden) => {
    const { out } = await run("--actor", actor)

    expect(out).toContain(shown)
    expect(out).not.toContain(hidden)
  })

  it("says so when a list is empty", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "activity", "list"], created.dependencies)).toBe(0)
    expect(created.stdout.join("")).toBe("User activity\nNo user activity.\n\nAgent activity\nNo agent activity.\n")
  })

  it("prints the user and agent arrays with --json", async () => {
    const { out } = await run("--json")

    expect(JSON.parse(out)).toEqual({ user: [USER_ENTRY], agent: [AGENT_ENTRY] })
  })
})
