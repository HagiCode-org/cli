import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { CliUsageError, EXIT_CODES } from "../../src/runtime/errors"
import { agentNameOfExecutor, agentNameOfSession, parseAgentName, resolveBacklogActor, resolveBacklogCaller, BACKLOG_FALLBACK_AGENT_ID } from "../../src/runtime/backlogActor"
import { createDependencies, createSession } from "../commands/testHelpers"
import { createBacklogBrief, createBacklogItem } from "../commands/backlogTestHelpers"

/**
 * goal.md section 13 (C5, amendment 001): a write by an agent records the agent's name as its actor id, and the session in
 * `session`. The name is `--agent <name>`, else the short name of the session's executor, else `agent`. A failed read of the
 * executor never fails the write.
 */

const withSessionEnv: NodeJS.ProcessEnv = { HAGI_SESSION_ID: "s-env" }
const noEnv: NodeJS.ProcessEnv = {}

/** A session as the facade returns it, with the given executor fields. */
function sessionWithExecutor(
  sessionId: string,
  executor: {
    chatExecutorType?: string
    stageExecutorMap?: Record<string, { providerType: string; lastUpdated: string }>
  },
) {
  return { ...createSession(sessionId), ...executor }
}

describe("agent names from executors", () => {
  it("gives the short name of each known executor type", () => {
    expect(agentNameOfExecutor("ClaudeCodeCli")).toBe("claude")
    expect(agentNameOfExecutor("CodexCli")).toBe("codex")
    expect(agentNameOfExecutor("GitHubCopilot")).toBe("copilot")
    expect(agentNameOfExecutor("GeminiCli")).toBe("gemini")
  })

  it("gives an unlisted executor type its lowercased name without the Cli suffix", () => {
    expect(agentNameOfExecutor("FooBarCli")).toBe("foobar")
  })

  it("gives nothing for a blank or unusable executor type", () => {
    expect(agentNameOfExecutor(undefined)).toBeUndefined()
    expect(agentNameOfExecutor(null)).toBeUndefined()
    expect(agentNameOfExecutor("   ")).toBeUndefined()
    expect(agentNameOfExecutor("Not A Name!")).toBeUndefined()
  })

  it("prefers the chat executor of a session, then its first stage executor", () => {
    expect(
      agentNameOfSession({
        chatExecutorType: "CodexCli",
        stageExecutorMap: { apply: { providerType: "ClaudeCodeCli" } },
      }),
    ).toBe("codex")
    expect(
      agentNameOfSession({
        chatExecutorType: null,
        stageExecutorMap: { apply: { providerType: "ClaudeCodeCli" } },
      }),
    ).toBe("claude")
    expect(agentNameOfSession({ chatExecutorType: undefined, stageExecutorMap: null })).toBeUndefined()
  })
})

describe("parseAgentName", () => {
  it("lowercases a valid name and treats a blank one as not given", () => {
    expect(parseAgentName("Claude")).toBe("claude")
    expect(parseAgentName("  ")).toBeUndefined()
    expect(parseAgentName(undefined)).toBeUndefined()
  })

  it("refuses a name that cannot be a short agent name", () => {
    for (const bad of ["a:b", "two words", "-leading", "x".repeat(65)]) {
      expect(() => parseAgentName(bad)).toThrow(CliUsageError)
    }
  })
})

describe("resolveBacklogActor with --agent", () => {
  it("names the agent with --agent and keeps the session it was given", () => {
    expect(resolveBacklogActor({ agent: "Claude", session: "s-1" }, noEnv)).toEqual({
      kind: "agent",
      id: "claude",
      session: "s-1",
    })
  })

  it("makes --agent alone an agent with no session", () => {
    expect(resolveBacklogActor({ agent: "codex" }, noEnv)).toEqual({
      kind: "agent",
      id: "codex",
      session: null,
    })
  })

  it("takes the session from HAGI_SESSION_ID when --agent is given without one", () => {
    expect(resolveBacklogActor({ agent: "claude" }, withSessionEnv)).toEqual({
      kind: "agent",
      id: "claude",
      session: "s-env",
    })
  })

  it("refuses --agent with --actor human", () => {
    expect(() => resolveBacklogActor({ actor: "human", agent: "claude" }, noEnv)).toThrow(CliUsageError)
  })

  it("still refuses --actor agent with neither a session nor an agent name, and names both options", () => {
    expect(() => resolveBacklogActor({ actor: "agent" }, noEnv)).toThrow(/--session <session-id>.*--agent <name>/)
  })
})

describe("resolveBacklogCaller: the name the backend sees", () => {
  it("names an agent after the executor of its session, with one read of that session", async () => {
    const getSession = vi.fn().mockResolvedValue(sessionWithExecutor("s-1", { chatExecutorType: "ClaudeCodeCli" }))
    const api = { getSession }

    await expect(resolveBacklogCaller(api, { session: "s-1" }, noEnv)).resolves.toEqual({
      kind: "agent",
      id: "claude",
      session: "s-1",
    })
    expect(getSession).toHaveBeenCalledTimes(1)
    expect(getSession).toHaveBeenCalledWith("s-1")
  })

  it("uses the stage executor when the session has no chat executor", async () => {
    const api = {
      getSession: vi.fn().mockResolvedValue(
        sessionWithExecutor("s-2", {
          stageExecutorMap: { proposal: { providerType: "CodexCli", lastUpdated: "" } },
        }),
      ),
    }

    await expect(resolveBacklogCaller(api, { session: "s-2" }, noEnv)).resolves.toMatchObject({
      id: "codex",
    })
  })

  it("does not read the session when --agent is given", async () => {
    const api = { getSession: vi.fn() }

    await expect(resolveBacklogCaller(api, { agent: "claude", session: "s-3" }, noEnv)).resolves.toEqual({ kind: "agent", id: "claude", session: "s-3" })
    expect(api.getSession).not.toHaveBeenCalled()
  })

  it("does not read anything for a human caller", async () => {
    const api = { getSession: vi.fn() }

    await expect(resolveBacklogCaller(api, {}, noEnv)).resolves.toEqual({
      kind: "human",
      id: "local",
      session: null,
    })
    expect(api.getSession).not.toHaveBeenCalled()
  })

  it("falls back to the agent name when the session is unknown or the read fails", async () => {
    const refused = { getSession: vi.fn().mockRejectedValue(new Error("session not found")) }
    await expect(resolveBacklogCaller(refused, { session: "s-missing" }, noEnv)).resolves.toEqual({
      kind: "agent",
      id: BACKLOG_FALLBACK_AGENT_ID,
      session: "s-missing",
    })
  })

  it("falls back when the session reports no usable executor", async () => {
    const api = { getSession: vi.fn().mockResolvedValue(createSession("s-4")) }

    await expect(resolveBacklogCaller(api, { session: "s-4" }, noEnv)).resolves.toMatchObject({
      id: "agent",
    })
  })

  it("falls back when the facade cannot be called at all", async () => {
    await expect(resolveBacklogCaller({} as never, { session: "s-5" }, noEnv)).resolves.toMatchObject({ id: "agent", session: "s-5" })
  })

  it("refuses --actor agent with no session before any read", async () => {
    const api = { getSession: vi.fn() }

    await expect(resolveBacklogCaller(api, { actor: "agent" }, noEnv)).rejects.toThrow(CliUsageError)
    expect(api.getSession).not.toHaveBeenCalled()
  })
})

describe("writes and reads carry the agent name", () => {
  it("still creates the item when the executor of the session cannot be read", async () => {
    const { dependencies, api, stdout, stderr } = createDependencies({
      createBacklogItem: vi.fn().mockResolvedValue({
        succeeded: true,
        conflict: null,
        item: createBacklogItem("item-9", { revision: 1 }),
      }),
      getSession: vi.fn().mockRejectedValue(new Error("backend unavailable")),
    })

    expect(await runCli(["node", "hagi", "backlog", "item", "create", "--type", "task", "--title", "T", "--session", "s-x"], dependencies)).toBe(0)
    expect(stderr.join("")).toBe("")
    expect(stdout.join("")).toContain("Created item.")
    expect(api.createBacklogItem).toHaveBeenCalledWith(expect.objectContaining({ actor: { kind: "agent", id: "agent", session: "s-x" } }))
  })

  it("names the claim after --agent, and does not read the session", async () => {
    const getSession = vi.fn()
    const { dependencies, api } = createDependencies({
      claimBacklogItem: vi.fn().mockResolvedValue({
        succeeded: true,
        rejection: null,
        item: createBacklogItem("item-10", { status: "in-progress" }),
        owner: null,
        tookOverOrphan: false,
      }),
      getSession,
    })

    expect(await runCli(["node", "hagi", "backlog", "item", "claim", "item-10", "--agent", "claude", "--session", "s-6"], dependencies)).toBe(0)
    expect(getSession).not.toHaveBeenCalled()
    expect(api.claimBacklogItem).toHaveBeenCalledWith({
      actor: { kind: "agent", id: "claude", session: "s-6" },
      itemId: "item-10",
    })
  })

  it('gives the brief the executor name of the calling session, so "me" matches the session the backend knows', async () => {
    const { dependencies, api } = createDependencies({
      getBacklogBrief: vi.fn().mockResolvedValue(createBacklogBrief()),
      getSession: vi.fn().mockResolvedValue(sessionWithExecutor("s-7", { chatExecutorType: "ClaudeCodeCli" })),
    })

    expect(await runCli(["node", "hagi", "backlog", "brief", "--session", "s-7"], dependencies)).toBe(0)
    expect(api.getBacklogBrief).toHaveBeenCalledWith({ kind: "agent", id: "claude", session: "s-7" })
  })

  it("keeps the usage error for --actor agent with no session, with no call made", async () => {
    const { dependencies, api } = createDependencies({ createBacklogItem: vi.fn() })

    expect(await runCli(["node", "hagi", "backlog", "item", "create", "--type", "task", "--title", "T", "--actor", "agent"], dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.createBacklogItem).not.toHaveBeenCalled()
  })
})
