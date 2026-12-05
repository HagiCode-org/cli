import { describe, expect, it } from "vite-plus/test"
import { CliUsageError } from "../../src/runtime/errors"
import { resolveScrumActor, SCRUM_HUMAN_ID } from "../../src/runtime/scrumActor"

/**
 * goal.md section 10: --actor/--session flags, else HAGI_SESSION_ID means an agent, else the human `local`.
 * goal.md section 13 (C5): an agent's id is its agent name. This synchronous resolver cannot read the session's executor, so an
 * agent without `--agent` gets the fallback name `agent` here; `resolveScrumCaller` replaces it with the executor's name.
 */
describe("resolveScrumActor", () => {
  const noEnv: NodeJS.ProcessEnv = {}
  const withSession: NodeJS.ProcessEnv = { HAGI_SESSION_ID: "s-env" }

  it("treats no flags and no session as the human local", () => {
    expect(resolveScrumActor({}, noEnv)).toEqual({
      kind: "human",
      id: SCRUM_HUMAN_ID,
      session: null,
    })
    expect(SCRUM_HUMAN_ID).toBe("local")
  })

  it("treats HAGI_SESSION_ID as an agent in that session when no flag is given", () => {
    expect(resolveScrumActor({}, withSession)).toEqual({
      kind: "agent",
      id: "agent",
      session: "s-env",
    })
  })

  it("treats --session as an agent in that session when no --actor is given", () => {
    expect(resolveScrumActor({ session: "s-flag" }, noEnv)).toEqual({
      kind: "agent",
      id: "agent",
      session: "s-flag",
    })
  })

  it("prefers --session over HAGI_SESSION_ID", () => {
    expect(resolveScrumActor({ session: "s-flag" }, withSession)).toEqual({
      kind: "agent",
      id: "agent",
      session: "s-flag",
    })
  })

  it("uses HAGI_SESSION_ID for --actor agent when --session is not given", () => {
    expect(resolveScrumActor({ actor: "agent" }, withSession)).toEqual({
      kind: "agent",
      id: "agent",
      session: "s-env",
    })
  })

  it("refuses --actor agent with no session, before any call, and names both ways to fix it", () => {
    expect(() => resolveScrumActor({ actor: "agent" }, noEnv)).toThrow(CliUsageError)
    expect(() => resolveScrumActor({ actor: "agent" }, noEnv)).toThrow(/--session <session-id>, or set HAGI_SESSION_ID/)
  })

  it("makes --actor human the local human even when a session is set, and records the session it was given", () => {
    expect(resolveScrumActor({ actor: "human" }, withSession)).toEqual({
      kind: "human",
      id: "local",
      session: null,
    })
    expect(resolveScrumActor({ actor: "human", session: "s-flag" }, noEnv)).toEqual({
      kind: "human",
      id: "local",
      session: "s-flag",
    })
  })

  it("refuses any other --actor value", () => {
    for (const actor of ["robot", "Agent", "admin"]) {
      expect(() => resolveScrumActor({ actor }, withSession)).toThrow(CliUsageError)
    }
  })

  it("ignores a blank session in the flag or the environment", () => {
    expect(resolveScrumActor({ session: "   " }, noEnv)).toEqual({
      kind: "human",
      id: "local",
      session: null,
    })
    expect(resolveScrumActor({}, { HAGI_SESSION_ID: "  " })).toEqual({
      kind: "human",
      id: "local",
      session: null,
    })
    expect(() => resolveScrumActor({ actor: "agent", session: " " }, { HAGI_SESSION_ID: "" })).toThrow(CliUsageError)
  })

  it("trims the session it reads", () => {
    expect(resolveScrumActor({ session: "  s-spaced  " }, noEnv)).toEqual({
      kind: "agent",
      id: "agent",
      session: "s-spaced",
    })
  })
})
