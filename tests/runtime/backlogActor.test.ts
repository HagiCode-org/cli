import { describe, expect, it } from "vite-plus/test"
import { CliUsageError } from "../../src/runtime/errors"
import { resolveBacklogActor, BACKLOG_HUMAN_ID } from "../../src/runtime/backlogActor"

/**
 * goal.md section 10: --actor/--session flags, else HAGI_SESSION_ID means an agent, else the human `local`.
 * goal.md section 13 (C5): an agent's id is its agent name. This synchronous resolver cannot read the session's executor, so an
 * agent without `--agent` gets the fallback name `agent` here; `resolveBacklogCaller` replaces it with the executor's name.
 */
describe("resolveBacklogActor", () => {
  const noEnv: NodeJS.ProcessEnv = {}
  const withSession: NodeJS.ProcessEnv = { HAGI_SESSION_ID: "s-env" }

  it("treats no flags and no session as the human local", () => {
    expect(resolveBacklogActor({}, noEnv)).toEqual({
      kind: "human",
      id: BACKLOG_HUMAN_ID,
      session: null,
    })
    expect(BACKLOG_HUMAN_ID).toBe("local")
  })

  it("treats HAGI_SESSION_ID as an agent in that session when no flag is given", () => {
    expect(resolveBacklogActor({}, withSession)).toEqual({
      kind: "agent",
      id: "agent",
      session: "s-env",
    })
  })

  it("treats --session as an agent in that session when no --actor is given", () => {
    expect(resolveBacklogActor({ session: "s-flag" }, noEnv)).toEqual({
      kind: "agent",
      id: "agent",
      session: "s-flag",
    })
  })

  it("prefers --session over HAGI_SESSION_ID", () => {
    expect(resolveBacklogActor({ session: "s-flag" }, withSession)).toEqual({
      kind: "agent",
      id: "agent",
      session: "s-flag",
    })
  })

  it("uses HAGI_SESSION_ID for --actor agent when --session is not given", () => {
    expect(resolveBacklogActor({ actor: "agent" }, withSession)).toEqual({
      kind: "agent",
      id: "agent",
      session: "s-env",
    })
  })

  it("refuses --actor agent with no session, before any call, and names both ways to fix it", () => {
    expect(() => resolveBacklogActor({ actor: "agent" }, noEnv)).toThrow(CliUsageError)
    expect(() => resolveBacklogActor({ actor: "agent" }, noEnv)).toThrow(/--session <session-id>, or set HAGI_SESSION_ID/)
  })

  it("makes --actor human the local human even when a session is set, and records the session it was given", () => {
    expect(resolveBacklogActor({ actor: "human" }, withSession)).toEqual({
      kind: "human",
      id: "local",
      session: null,
    })
    expect(resolveBacklogActor({ actor: "human", session: "s-flag" }, noEnv)).toEqual({
      kind: "human",
      id: "local",
      session: "s-flag",
    })
  })

  it("refuses any other --actor value", () => {
    for (const actor of ["robot", "Agent", "admin"]) {
      expect(() => resolveBacklogActor({ actor }, withSession)).toThrow(CliUsageError)
    }
  })

  it("ignores a blank session in the flag or the environment", () => {
    expect(resolveBacklogActor({ session: "   " }, noEnv)).toEqual({
      kind: "human",
      id: "local",
      session: null,
    })
    expect(resolveBacklogActor({}, { HAGI_SESSION_ID: "  " })).toEqual({
      kind: "human",
      id: "local",
      session: null,
    })
    expect(() => resolveBacklogActor({ actor: "agent", session: " " }, { HAGI_SESSION_ID: "" })).toThrow(CliUsageError)
  })

  it("trims the session it reads", () => {
    expect(resolveBacklogActor({ session: "  s-spaced  " }, noEnv)).toEqual({
      kind: "agent",
      id: "agent",
      session: "s-spaced",
    })
  })
})
