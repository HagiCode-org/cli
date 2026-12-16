import { Command } from "commander"
import { describe, expect, it } from "vite-plus/test"
import { addBacklogActorOptions, parseBacklogArchiveFilter, parseBacklogFeedLimit, parseBacklogOwnerFilter, backlogActorFlags } from "../../src/commands/backlog/options"
import { CliUsageError } from "../../src/runtime/errors"

describe("addBacklogActorOptions (src/commands/backlog/options.ts)", () => {
  function parse(args: string[]) {
    const command = addBacklogActorOptions(new Command("probe").exitOverride())
    command.parse(args, { from: "user" })
    return command.opts()
  }

  it("returns the same command so calls can be chained", () => {
    const command = new Command("probe")
    expect(addBacklogActorOptions(command)).toBe(command)
  })

  it("registers --actor, --session and --agent", () => {
    const command = addBacklogActorOptions(new Command("probe"))
    expect(command.options.map((option) => option.long)).toEqual(["--actor", "--session", "--agent"])
  })

  it("reads the three flags into options", () => {
    expect(parse(["--actor", "agent", "--session", "s-1", "--agent", "claude"])).toEqual({
      actor: "agent",
      session: "s-1",
      agent: "claude",
    })
  })

  it("leaves every option unset when no flag is given", () => {
    expect(parse([])).toEqual({})
  })
})

describe("backlogActorFlags", () => {
  it("copies actor, session and agent", () => {
    expect(backlogActorFlags({ actor: "human", session: "s-2", agent: "codex" })).toEqual({
      actor: "human",
      session: "s-2",
      agent: "codex",
    })
  })

  it("keeps missing values as undefined and drops unrelated keys", () => {
    const flags = backlogActorFlags({ actor: "agent", json: true } as {
      actor?: string
      session?: string
      agent?: string
    })
    expect(flags).toEqual({ actor: "agent", session: undefined, agent: undefined })
    expect(Object.keys(flags).sort()).toEqual(["actor", "agent", "session"])
  })
})

describe("parseBacklogArchiveFilter", () => {
  it("returns undefined when the flag is absent", () => {
    expect(parseBacklogArchiveFilter(undefined)).toBeUndefined()
  })

  it.each(["active", "archived", "all"])("accepts %s", (value) => {
    expect(parseBacklogArchiveFilter(value)).toBe(value)
  })

  it("trims surrounding whitespace", () => {
    expect(parseBacklogArchiveFilter("  archived ")).toBe("archived")
  })

  it.each(["", "ALL", "none", "archive"])("rejects %j with a usage error", (value) => {
    expect(() => parseBacklogArchiveFilter(value)).toThrow(CliUsageError)
    expect(() => parseBacklogArchiveFilter(value)).toThrow("--archive must be active, archived or all.")
  })
})

describe("parseBacklogOwnerFilter", () => {
  it("returns undefined when the flag is absent", () => {
    expect(parseBacklogOwnerFilter(undefined)).toBeUndefined()
  })

  it("accepts none, also with whitespace", () => {
    expect(parseBacklogOwnerFilter("none")).toBe("none")
    expect(parseBacklogOwnerFilter("  none  ")).toBe("none")
  })

  it("parses human:<id> and agent:<id>", () => {
    expect(parseBacklogOwnerFilter("human:local")).toEqual({ kind: "human", id: "local" })
    expect(parseBacklogOwnerFilter("agent:s-8f2c")).toEqual({ kind: "agent", id: "s-8f2c" })
  })

  it("trims the id and keeps colons inside it", () => {
    expect(parseBacklogOwnerFilter("agent: s-1 ")).toEqual({ kind: "agent", id: "s-1" })
    expect(parseBacklogOwnerFilter("agent:a:b")).toEqual({ kind: "agent", id: "a:b" })
  })

  it.each(["", "human", "human:", "agent:   ", ":id", "robot:x", "None", "Human:x"])("rejects %j", (value) => {
    expect(() => parseBacklogOwnerFilter(value)).toThrow(CliUsageError)
    expect(() => parseBacklogOwnerFilter(value)).toThrow("--owner must be none, human:<id> or agent:<id>.")
  })
})

describe("parseBacklogFeedLimit", () => {
  it("returns undefined when the flag is absent", () => {
    expect(parseBacklogFeedLimit(undefined)).toBeUndefined()
  })

  it("parses whole numbers, including 0 (the default) and the maximum 500", () => {
    expect(parseBacklogFeedLimit("0")).toBe(0)
    expect(parseBacklogFeedLimit("25")).toBe(25)
    expect(parseBacklogFeedLimit(" 500 ")).toBe(500)
  })

  it.each(["", "abc", "-1", "1.5", "1e2", "+3", "10 0"])("rejects the non-integer %j", (value) => {
    expect(() => parseBacklogFeedLimit(value)).toThrow(CliUsageError)
    expect(() => parseBacklogFeedLimit(value)).toThrow("--limit must be a whole number")
  })

  it("rejects values above 500", () => {
    expect(() => parseBacklogFeedLimit("501")).toThrow(CliUsageError)
    expect(() => parseBacklogFeedLimit("501")).toThrow("--limit must be 500 or less.")
  })
})
