import { readdirSync } from "node:fs"
import { join } from "node:path"
import { Code, ConnectError } from "@connectrpc/connect"
import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies, createSession } from "./testHelpers"
import { createBacklogItem, createBacklogItemDetail, createBacklogMilestone } from "./backlogTestHelpers"
import type { BacklogMilestoneDto } from "../../src/runtime/backlogMapping"

const backlog = (...args: string[]) => ["node", "hagi", "backlog", ...args]
const BACKLOG_COMMANDS_DIR = join(__dirname, "..", "..", "src", "commands", "backlog")

const itemWrite = (overrides: Parameters<typeof createBacklogItem>[1] = {}) => ({
  succeeded: true,
  conflict: null,
  item: createBacklogItem("item-1", { revision: 2, ...overrides }),
})

const createMilestone = (id: string, overrides: Partial<BacklogMilestoneDto> = {}): BacklogMilestoneDto =>
  createBacklogMilestone({ id, title: `Milestone ${id}`, goal: "", priority: "p2", status: "planned", revision: 1, targetDate: null, daysLeft: null, total: 0, done: 0, ...overrides })

const HUMAN = { kind: "human", id: "local", session: null }
const AGENT = { kind: "agent", id: "codex", session: "s-a" }

describe("hagi backlog write verbs: surface", () => {
  it("has no file with delete in its name under src/commands/backlog", () => {
    expect(readdirSync(BACKLOG_COMMANDS_DIR).filter((name) => /delete/i.test(name))).toEqual([])
  })

  it("lists every write verb under its group and no delete verb anywhere", async () => {
    const expected: Record<string, string[]> = {
      milestone: ["list", "create", "update", "set-status", "archive", "unarchive"],
      item: ["create", "update", "rank", "set-status", "assign", "claim", "close", "reopen", "archive", "unarchive", "link", "unlink", "adopt", "hand-to-agent"],
    }

    for (const [group, verbs] of Object.entries(expected)) {
      const { dependencies, stdout } = createDependencies()
      expect(await runCli(backlog(group, "--help"), dependencies)).toBe(0)
      const help = stdout.join("")
      for (const verb of verbs) {
        expect(help).toMatch(new RegExp(`^\\s+${verb}\\b`, "m"))
      }
      expect(help).not.toMatch(/\bdelete\b/i)
    }
  })
})

describe("hagi backlog item create", () => {
  it("maps the flags to the create input and defaults the optional ones to none", async () => {
    const { dependencies, api, stdout } = createDependencies({
      createBacklogItem: vi.fn().mockResolvedValue(itemWrite({ title: "Crash on save", type: "bug" })),
    })

    expect(await runCli(backlog("item", "create", "--type", "bug", "--title", "Crash on save"), dependencies)).toBe(0)
    expect(api.createBacklogItem).toHaveBeenCalledWith({
      actor: HUMAN,
      type: "bug",
      title: "Crash on save",
      description: "",
      milestoneId: null,
      dueDate: null,
      status: null,
      repos: [],
      acceptance: [],
      severity: null,
      sourceKind: null,
      sourceReference: null,
      foundIn: null,
      reason: null,
    })
    expect(stdout.join("")).toContain("Created item.")
  })

  it("passes every optional flag through, repeating --repo and --acceptance", async () => {
    const { dependencies, api } = createDependencies({
      createBacklogItem: vi.fn().mockResolvedValue(itemWrite({ type: "bug", status: "ready" })),
    })

    expect(
      await runCli(
        backlog(
          "item",
          "create",
          "--type",
          "bug",
          "--title",
          "T",
          "--description",
          "D",
          "--milestone",
          "ms-1",
          "--due",
          "2026-12-24",
          "--status",
          "ready",
          "--repo",
          "hagicode-core",
          "--repo",
          "web",
          "--acceptance",
          "tests pass",
          "--acceptance",
          "npm test",
          "--severity",
          "major",
          "--source",
          "test-failure",
          "--source-reference",
          "run-7",
          "--found-in-kind",
          "session",
          "--found-in-id",
          "s-9",
          "--reason",
          "filed from CI",
          "--actor",
          "human",
        ),
        dependencies,
      ),
    ).toBe(0)
    expect(api.createBacklogItem).toHaveBeenCalledWith({
      actor: HUMAN,
      type: "bug",
      title: "T",
      description: "D",
      milestoneId: "ms-1",
      dueDate: "2026-12-24",
      status: "ready",
      repos: ["hagicode-core", "web"],
      acceptance: ["tests pass", "npm test"],
      severity: "major",
      sourceKind: "test-failure",
      sourceReference: "run-7",
      foundIn: { kind: "session", id: "s-9" },
      reason: "filed from CI",
    })
  })

  it("prints the stored write as JSON with --json", async () => {
    const write = itemWrite({ title: "JSON item" })
    const { dependencies, stdout } = createDependencies({
      createBacklogItem: vi.fn().mockResolvedValue(write),
    })

    expect(await runCli(backlog("item", "create", "--type", "task", "--title", "JSON item", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(write)
  })

  it.each([
    [["--title", "T"], "--type is required"],
    [["--type", "task"], "--title is required"],
    [["--type", "epic", "--title", "T"], "--type must be one of"],
    [["--type", "task", "--title", "   "], "--title is required"],
    [["--type", "task", "--title", "T", "--found-in-kind", "item"], "--found-in-kind and --found-in-id must be given together"],
    [["--type", "bug", "--title", "T", "--severity", "huge"], "--severity must be one of"],
  ])("refuses %j before any call (%s)", async (args, message) => {
    const { dependencies, api, stderr } = createDependencies({ createBacklogItem: vi.fn() })

    expect(await runCli(backlog("item", "create", ...args), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain(message)
    expect(api.createBacklogItem).not.toHaveBeenCalled()
  })
})

describe("hagi backlog item update", () => {
  it("uses the revision given with --revision and does not read the item first", async () => {
    const { dependencies, api } = createDependencies({
      updateBacklogItem: vi.fn().mockResolvedValue(itemWrite({ title: "New" })),
      getBacklogItem: vi.fn(),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--title", "New", "--revision", "2"), dependencies)).toBe(0)
    expect(api.getBacklogItem).not.toHaveBeenCalled()
    expect(api.updateBacklogItem).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: "item-1",
        expectedRevision: 2,
        title: "New",
        acceptance: undefined,
        repos: undefined,
        severity: undefined,
      }),
    )
  })

  it("reads the current revision first when --revision is not given", async () => {
    const { dependencies, api } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(createBacklogItem("item-1", { revision: 7 }))),
      updateBacklogItem: vi.fn().mockResolvedValue(itemWrite({ revision: 8 })),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--description", "D"), dependencies)).toBe(0)
    expect(api.getBacklogItem).toHaveBeenCalledWith("item-1")
    expect(api.updateBacklogItem).toHaveBeenCalledWith(expect.objectContaining({ expectedRevision: 7, description: "D" }))
  })

  it("clears the acceptance list with --clear-acceptance and clears severity with --clear-severity", async () => {
    const { dependencies, api } = createDependencies({
      updateBacklogItem: vi.fn().mockResolvedValue(itemWrite()),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--clear-acceptance", "--clear-severity", "--revision", "2"), dependencies)).toBe(0)
    expect(api.updateBacklogItem).toHaveBeenCalledWith(expect.objectContaining({ acceptance: [], severity: null }))
  })

  it("replaces the repos list when --repo is given", async () => {
    const { dependencies, api } = createDependencies({
      updateBacklogItem: vi.fn().mockResolvedValue(itemWrite()),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--repo", "web", "--repo", "cli", "--revision", "2"), dependencies)).toBe(0)
    expect(api.updateBacklogItem).toHaveBeenCalledWith(expect.objectContaining({ repos: ["web", "cli"] }))
  })

  it("refuses an update with no field, or contradictory flags, before any call", async () => {
    const cases: string[][] = [
      ["item", "update", "item-1"],
      ["item", "update", "item-1", "--acceptance", "a", "--clear-acceptance"],
      ["item", "update", "item-1", "--repo", "a", "--clear-repos"],
      ["item", "update", "item-1", "--severity", "major", "--clear-severity"],
    ]

    for (const args of cases) {
      const { dependencies, api } = createDependencies({
        updateBacklogItem: vi.fn(),
        getBacklogItem: vi.fn(),
      })
      expect(await runCli(backlog(...args), dependencies)).toBe(EXIT_CODES.USAGE)
      expect(api.updateBacklogItem).not.toHaveBeenCalled()
      expect(api.getBacklogItem).not.toHaveBeenCalled()
    }
  })

  it("fails with the stored revision when the write is stale, and changes nothing", async () => {
    const { dependencies, stderr } = createDependencies({
      updateBacklogItem: vi.fn().mockResolvedValue({
        succeeded: false,
        conflict: "stale",
        item: createBacklogItem("item-1", { revision: 5 }),
      }),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--title", "X", "--revision", "3"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    const message = stderr.join("")
    expect(message).toContain("stored revision is 5")
    expect(message).toContain("you sent 3")
    expect(message).toContain("Nothing was changed")
  })

  it("rejects a revision that is not a whole number of 1 or more before any call", async () => {
    for (const value of ["0", "-1", "two", "1.5"]) {
      const { dependencies, api } = createDependencies({ updateBacklogItem: vi.fn() })
      expect(await runCli(backlog("item", "update", "item-1", "--title", "X", "--revision", value), dependencies)).toBe(EXIT_CODES.USAGE)
      expect(api.updateBacklogItem).not.toHaveBeenCalled()
    }
  })
})

describe("hagi backlog item status, rank, assign and close", () => {
  it("sets the status with the given revision", async () => {
    const { dependencies, api } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(createBacklogItem("item-1", { revision: 2 }))),
      setBacklogItemStatus: vi.fn().mockResolvedValue(itemWrite({ status: "in-review" })),
    })

    expect(await runCli(backlog("item", "set-status", "item-1", "--status", "in-review", "--revision", "2"), dependencies)).toBe(0)
    expect(api.setBacklogItemStatus).toHaveBeenCalledWith({
      actor: HUMAN,
      itemId: "item-1",
      expectedRevision: 2,
      status: "in-review",
      reason: null,
    })
  })

  it("refuses an unknown status before any call", async () => {
    const { dependencies, api } = createDependencies({ setBacklogItemStatus: vi.fn() })

    expect(await runCli(backlog("item", "set-status", "item-1", "--status", "done"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.setBacklogItemStatus).not.toHaveBeenCalled()
  })

  it("ranks to the top, or before another item, but not both", async () => {
    const { dependencies, api } = createDependencies({
      rankBacklogItem: vi.fn().mockResolvedValue(itemWrite()),
    })

    expect(await runCli(backlog("item", "rank", "item-1", "--top", "--revision", "2"), dependencies)).toBe(0)
    expect(api.rankBacklogItem).toHaveBeenLastCalledWith(expect.objectContaining({ top: true, beforeItemId: null }))

    expect(await runCli(backlog("item", "rank", "item-1", "--before", "item-9", "--revision", "2"), dependencies)).toBe(0)
    expect(api.rankBacklogItem).toHaveBeenLastCalledWith(expect.objectContaining({ top: false, beforeItemId: "item-9" }))

    expect(await runCli(backlog("item", "rank", "item-1", "--top", "--before", "item-9"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(backlog("item", "rank", "item-1"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.rankBacklogItem).toHaveBeenCalledTimes(2)
  })

  it("assigns an agent holder with its session as via, and clears the holder with --clear", async () => {
    const { dependencies, api } = createDependencies({
      assignBacklogItem: vi.fn().mockResolvedValue(itemWrite()),
    })

    expect(await runCli(backlog("item", "assign", "item-1", "--to", "agent:claude", "--via", "session:s-7", "--revision", "2"), dependencies)).toBe(0)
    expect(api.assignBacklogItem).toHaveBeenLastCalledWith(
      expect.objectContaining({
        responsible: { kind: "agent", id: "claude", via: { kind: "session", id: "s-7" } },
      }),
    )

    expect(await runCli(backlog("item", "assign", "item-1", "--to", "human:local", "--revision", "2"), dependencies)).toBe(0)
    expect(api.assignBacklogItem).toHaveBeenLastCalledWith(expect.objectContaining({ responsible: { kind: "human", id: "local", via: null } }))

    expect(await runCli(backlog("item", "assign", "item-1", "--clear", "--revision", "2"), dependencies)).toBe(0)
    expect(api.assignBacklogItem).toHaveBeenLastCalledWith(expect.objectContaining({ responsible: null }))
  })

  it("refuses a bad assignee, a via on a human, or both --to and --clear, before any call", async () => {
    const cases: string[][] = [
      ["item", "assign", "item-1", "--to", "robot:x"],
      ["item", "assign", "item-1", "--to", "human:local", "--via", "session:s-1"],
      ["item", "assign", "item-1", "--to", "agent:claude", "--via", "saga:x"],
      ["item", "assign", "item-1", "--to", "agent:claude", "--clear"],
      ["item", "assign", "item-1"],
    ]

    for (const args of cases) {
      const { dependencies, api } = createDependencies({ assignBacklogItem: vi.fn() })
      expect(await runCli(backlog(...args), dependencies)).toBe(EXIT_CODES.USAGE)
      expect(api.assignBacklogItem).not.toHaveBeenCalled()
    }
  })

  it("closes with a required outcome and an optional note", async () => {
    const { dependencies, api } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(createBacklogItem("item-1", { revision: 2 }))),
      closeBacklogItem: vi.fn().mockResolvedValue(itemWrite({ status: "closed" })),
    })

    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "Shipped in 0.2.", "--revision", "2"), dependencies)).toBe(0)
    expect(api.closeBacklogItem).toHaveBeenCalledWith({
      actor: HUMAN,
      itemId: "item-1",
      expectedRevision: 2,
      outcome: "done",
      note: "Shipped in 0.2.",
    })

    for (const args of [
      ["item", "close", "item-1", "--outcome", "done", "--revision", "2"],
      ["item", "close", "item-1", "--outcome", "done", "--note", "  ", "--revision", "2"],
    ]) {
      const optionalCase = createDependencies({
        getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(createBacklogItem("item-1", { revision: 2 }))),
        closeBacklogItem: vi.fn().mockResolvedValue(itemWrite({ status: "closed" })),
      })
      expect(await runCli(backlog(...args), optionalCase.dependencies)).toBe(0)
      expect(optionalCase.api.closeBacklogItem).toHaveBeenCalledWith({
        actor: HUMAN,
        itemId: "item-1",
        expectedRevision: 2,
        outcome: "done",
        note: "",
      })
    }

    const missingOutcome = createDependencies({ closeBacklogItem: vi.fn() })
    expect(await runCli(backlog("item", "close", "item-1", "--note", "x"), missingOutcome.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(missingOutcome.api.closeBacklogItem).not.toHaveBeenCalled()
  })

  it("reopens with an optional target status", async () => {
    const { dependencies, api } = createDependencies({
      reopenBacklogItem: vi.fn().mockResolvedValue(itemWrite({ status: "todo" })),
    })

    expect(await runCli(backlog("item", "reopen", "item-1", "--status", "todo", "--revision", "2"), dependencies)).toBe(0)
    expect(api.reopenBacklogItem).toHaveBeenCalledWith(expect.objectContaining({ targetStatus: "todo" }))
  })
})

describe("hagi backlog item archive, link, adopt and hand-to-agent", () => {
  it("archives and unarchives with the item revision", async () => {
    const { dependencies, api } = createDependencies({
      archiveBacklogItem: vi.fn().mockResolvedValue(itemWrite({ archived: true })),
      unarchiveBacklogItem: vi.fn().mockResolvedValue(itemWrite({ archived: false })),
    })

    expect(await runCli(backlog("item", "archive", "item-1", "--revision", "2"), dependencies)).toBe(0)
    expect(api.archiveBacklogItem).toHaveBeenCalledWith({
      actor: HUMAN,
      itemId: "item-1",
      expectedRevision: 2,
      reason: null,
    })

    expect(await runCli(backlog("item", "unarchive", "item-1", "--revision", "2"), dependencies)).toBe(0)
    expect(api.unarchiveBacklogItem).toHaveBeenCalledWith({
      actor: HUMAN,
      itemId: "item-1",
      expectedRevision: 2,
      reason: null,
    })
  })

  it("links and unlinks an object by kind and ID, and needs both", async () => {
    const { dependencies, api } = createDependencies({
      linkBacklogItem: vi.fn().mockResolvedValue(itemWrite()),
      unlinkBacklogItem: vi.fn().mockResolvedValue(itemWrite()),
    })

    expect(await runCli(backlog("item", "link", "item-1", "--kind", "proposal", "--id", "p-1", "--revision", "2"), dependencies)).toBe(0)
    expect(api.linkBacklogItem).toHaveBeenCalledWith({
      actor: HUMAN,
      itemId: "item-1",
      expectedRevision: 2,
      kind: "proposal",
      id: "p-1",
      reason: null,
    })

    expect(await runCli(backlog("item", "unlink", "item-1", "--kind", "session", "--id", "s-1", "--revision", "2"), dependencies)).toBe(0)
    expect(api.unlinkBacklogItem).toHaveBeenCalledWith(expect.objectContaining({ kind: "session", id: "s-1" }))

    expect(await runCli(backlog("item", "link", "item-1", "--kind", "proposal"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.linkBacklogItem).toHaveBeenCalledTimes(1)
  })

  it("adopts a proposal as an item and prints the item", async () => {
    const { dependencies, api, stdout } = createDependencies({
      adoptBacklogProposal: vi.fn().mockResolvedValue(createBacklogItem("item-adopt", { title: "Old proposal" })),
    })

    expect(await runCli(backlog("item", "adopt", "p-old", "--milestone", "ms-1"), dependencies)).toBe(0)
    expect(api.adoptBacklogProposal).toHaveBeenCalledWith({
      actor: HUMAN,
      proposalId: "p-old",
      milestoneId: "ms-1",
      reason: null,
    })
    expect(stdout.join("")).toContain("Adopted proposal p-old.")
  })

  it("hands an item to a proposal or a session in a project, and prints what was created", async () => {
    const write = { ...itemWrite(), createdId: "p-new" }
    const { dependencies, api, stdout } = createDependencies({
      handBacklogItemToAgent: vi.fn().mockResolvedValue(write),
    })

    expect(await runCli(backlog("item", "hand-to-agent", "item-1", "--target", "proposal", "--project", "proj-1", "--revision", "2"), dependencies)).toBe(0)
    expect(api.handBacklogItemToAgent).toHaveBeenCalledWith({
      actor: HUMAN,
      itemId: "item-1",
      expectedRevision: 2,
      target: "proposal",
      projectId: "proj-1",
      reason: null,
    })
    expect(stdout.join("")).toContain("created proposal p-new")

    for (const args of [
      ["item", "hand-to-agent", "item-1", "--target", "saga", "--project", "proj-1"],
      ["item", "hand-to-agent", "item-1", "--target", "proposal"],
    ]) {
      const fresh = createDependencies({ handBacklogItemToAgent: vi.fn() })
      expect(await runCli(backlog(...args), fresh.dependencies)).toBe(EXIT_CODES.USAGE)
      expect(fresh.api.handBacklogItemToAgent).not.toHaveBeenCalled()
    }
  })
})

describe("hagi backlog milestone writes", () => {
  it("creates a milestone with a priority, and needs a title and a priority", async () => {
    const { dependencies, api, stdout } = createDependencies({
      createBacklogMilestone: vi.fn().mockResolvedValue({
        succeeded: true,
        conflict: null,
        milestone: createMilestone("ms-1", { title: "Voice input" }),
      }),
    })

    expect(await runCli(backlog("milestone", "create", "--title", "Voice input", "--priority", "p1"), dependencies)).toBe(0)
    expect(api.createBacklogMilestone).toHaveBeenCalledWith({
      actor: HUMAN,
      title: "Voice input",
      goal: "",
      scopeNote: "",
      acceptance: "",
      priority: "p1",
      targetDate: null,
      reason: null,
    })
    expect(stdout.join("")).toContain("Created a milestone.")

    for (const args of [
      ["milestone", "create", "--priority", "p1"],
      ["milestone", "create", "--title", "T"],
      ["milestone", "create", "--title", "T", "--priority", "urgent"],
    ]) {
      const fresh = createDependencies({ createBacklogMilestone: vi.fn() })
      expect(await runCli(backlog(...args), fresh.dependencies)).toBe(EXIT_CODES.USAGE)
      expect(fresh.api.createBacklogMilestone).not.toHaveBeenCalled()
    }
  })

  it("sets status, archives and unarchives, reading the revision from the milestone list", async () => {
    const write = {
      succeeded: true,
      conflict: null,
      milestone: createMilestone("ms-1", { revision: 3 }),
    }
    const { dependencies, api } = createDependencies({
      listBacklogMilestones: vi.fn().mockResolvedValue([createMilestone("ms-1", { revision: 3 })]),
      setBacklogMilestoneStatus: vi.fn().mockResolvedValue(write),
      archiveBacklogMilestone: vi.fn().mockResolvedValue(write),
      unarchiveBacklogMilestone: vi.fn().mockResolvedValue(write),
    })

    expect(await runCli(backlog("milestone", "set-status", "ms-1", "--status", "active"), dependencies)).toBe(0)
    expect(api.listBacklogMilestones).toHaveBeenCalledWith(true)
    expect(api.setBacklogMilestoneStatus).toHaveBeenCalledWith(expect.objectContaining({ milestoneId: "ms-1", expectedRevision: 3, status: "active" }))

    expect(await runCli(backlog("milestone", "archive", "ms-1", "--revision", "3"), dependencies)).toBe(0)
    expect(api.archiveBacklogMilestone).toHaveBeenCalledWith({
      actor: HUMAN,
      milestoneId: "ms-1",
      expectedRevision: 3,
      reason: null,
    })
    expect(await runCli(backlog("milestone", "unarchive", "ms-1", "--revision", "3"), dependencies)).toBe(0)
    expect(api.unarchiveBacklogMilestone).toHaveBeenCalledTimes(1)

    const fresh = createDependencies({
      listBacklogMilestones: vi.fn().mockResolvedValue([]),
      setBacklogMilestoneStatus: vi.fn(),
    })
    expect(await runCli(backlog("milestone", "set-status", "missing", "--status", "done"), fresh.dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)
    expect(fresh.api.setBacklogMilestoneStatus).not.toHaveBeenCalled()
  })
})

describe("hagi backlog write actor and failures", () => {
  it("records the agent named after its session executor when HAGI_SESSION_ID is set and no actor flag is given", async () => {
    const { dependencies, api } = createDependencies({
      createBacklogItem: vi.fn().mockResolvedValue(itemWrite()),
      getSession: vi.fn().mockResolvedValue({ ...createSession("s-a"), chatExecutorType: "CodexCli" }),
    })
    dependencies.env = { ...dependencies.env, HAGI_SESSION_ID: "s-a" }

    expect(await runCli(backlog("item", "create", "--type", "task", "--title", "T"), dependencies)).toBe(0)
    expect(api.createBacklogItem).toHaveBeenCalledWith(expect.objectContaining({ actor: AGENT }))
  })

  it("refuses --actor agent with no session, before any call", async () => {
    const { dependencies, api, stderr } = createDependencies({ createBacklogItem: vi.fn() })

    expect(await runCli(backlog("item", "create", "--type", "task", "--title", "T", "--actor", "agent"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("--actor agent needs a session")
    expect(api.createBacklogItem).not.toHaveBeenCalled()
  })

  it("passes a backend rule refusal through as a failure", async () => {
    const { dependencies, stderr } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(createBacklogItem("item-1", { revision: 2 }))),
      closeBacklogItem: vi.fn().mockRejectedValue(new ConnectError("Close the child item first.", Code.FailedPrecondition)),
    })

    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "n", "--revision", "2"), dependencies)).not.toBe(0)
    expect(stderr.join("")).toContain("Close the child item first.")
  })

  it("reports a missing item when reading its revision, and writes nothing", async () => {
    const { dependencies, api, stderr } = createDependencies({
      getBacklogItem: vi.fn().mockRejectedValue(new ConnectError("No item with ID nope.", Code.NotFound)),
      archiveBacklogItem: vi.fn(),
    })

    expect(await runCli(backlog("item", "archive", "nope"), dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)
    expect(stderr.join("")).toContain("No item with ID nope.")
    expect(api.archiveBacklogItem).not.toHaveBeenCalled()
  })
})
