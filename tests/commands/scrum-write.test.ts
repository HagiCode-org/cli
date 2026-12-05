import { readdirSync } from "node:fs"
import { join } from "node:path"
import { Code, ConnectError } from "@connectrpc/connect"
import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies, createSession } from "./testHelpers"
import { createScrumItem, createScrumItemDetail, createScrumSprint, createScrumSprintDetail } from "./scrumTestHelpers"
import type { ScrumInitiativeDto } from "../../src/runtime/scrumMapping"

const scrum = (...args: string[]) => ["node", "hagi", "scrum", ...args]
const SCRUM_COMMANDS_DIR = join(__dirname, "..", "..", "src", "commands", "scrum")

const itemWrite = (overrides: Parameters<typeof createScrumItem>[1] = {}) => ({
  succeeded: true,
  conflict: null,
  item: createScrumItem("item-1", { revision: 2, ...overrides }),
})

const sprintWrite = (overrides: Parameters<typeof createScrumSprint>[0] = {}) => ({
  succeeded: true,
  conflict: null,
  sprint: createScrumSprint({ revision: 4, ...overrides }),
})

const createScrumInitiative = (id: string, overrides: Partial<ScrumInitiativeDto> = {}): ScrumInitiativeDto => ({
  id,
  title: `Initiative ${id}`,
  goal: "",
  scopeNote: "",
  acceptance: "",
  priority: "p2",
  status: "planned",
  createdBy: null,
  createdAt: null,
  updatedAt: null,
  archived: false,
  archivedAt: null,
  revision: 1,
  ...overrides,
})

const HUMAN = { kind: "human", id: "local", session: null }
const AGENT = { kind: "agent", id: "codex", session: "s-a" }

describe("hagi scrum write verbs: surface", () => {
  it("has no file with delete in its name under src/commands/scrum", () => {
    expect(readdirSync(SCRUM_COMMANDS_DIR).filter((name) => /delete/i.test(name))).toEqual([])
  })

  it("lists every write verb under its group and no delete verb anywhere", async () => {
    const expected: Record<string, string[]> = {
      initiative: ["create", "set-status", "archive", "unarchive"],
      item: ["create", "update", "rank", "set-status", "assign", "claim", "close", "reopen", "archive", "unarchive", "link", "unlink", "adopt", "hand-to-agent"],
      sprint: ["plan", "update", "add", "remove", "start", "close", "archive", "unarchive"],
    }

    for (const [group, verbs] of Object.entries(expected)) {
      const { dependencies, stdout } = createDependencies()
      expect(await runCli(scrum(group, "--help"), dependencies)).toBe(0)
      const help = stdout.join("")
      for (const verb of verbs) {
        expect(help).toMatch(new RegExp(`^\\s+${verb}\\b`, "m"))
      }
      expect(help).not.toMatch(/\bdelete\b/i)
    }
  })
})

describe("hagi scrum item create", () => {
  it("maps the flags to the create input and defaults the optional ones to none", async () => {
    const { dependencies, api, stdout } = createDependencies({
      createScrumItem: vi.fn().mockResolvedValue(itemWrite({ title: "Crash on save", type: "bug" })),
    })

    expect(await runCli(scrum("item", "create", "--type", "bug", "--title", "Crash on save"), dependencies)).toBe(0)
    expect(api.createScrumItem).toHaveBeenCalledWith({
      actor: HUMAN,
      type: "bug",
      title: "Crash on save",
      description: "",
      initiativeId: null,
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
      createScrumItem: vi.fn().mockResolvedValue(itemWrite({ type: "bug", status: "ready" })),
    })

    expect(
      await runCli(
        scrum(
          "item",
          "create",
          "--type",
          "bug",
          "--title",
          "T",
          "--description",
          "D",
          "--initiative",
          "ini-1",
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
    expect(api.createScrumItem).toHaveBeenCalledWith({
      actor: HUMAN,
      type: "bug",
      title: "T",
      description: "D",
      initiativeId: "ini-1",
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
      createScrumItem: vi.fn().mockResolvedValue(write),
    })

    expect(await runCli(scrum("item", "create", "--type", "task", "--title", "JSON item", "--json"), dependencies)).toBe(0)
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
    const { dependencies, api, stderr } = createDependencies({ createScrumItem: vi.fn() })

    expect(await runCli(scrum("item", "create", ...args), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain(message)
    expect(api.createScrumItem).not.toHaveBeenCalled()
  })
})

describe("hagi scrum item update", () => {
  it("uses the revision given with --revision and does not read the item first", async () => {
    const { dependencies, api } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue(itemWrite({ title: "New" })),
      getScrumItem: vi.fn(),
    })

    expect(await runCli(scrum("item", "update", "item-1", "--title", "New", "--revision", "2"), dependencies)).toBe(0)
    expect(api.getScrumItem).not.toHaveBeenCalled()
    expect(api.updateScrumItem).toHaveBeenCalledWith(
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
      getScrumItem: vi.fn().mockResolvedValue(createScrumItemDetail(createScrumItem("item-1", { revision: 7 }))),
      updateScrumItem: vi.fn().mockResolvedValue(itemWrite({ revision: 8 })),
    })

    expect(await runCli(scrum("item", "update", "item-1", "--description", "D"), dependencies)).toBe(0)
    expect(api.getScrumItem).toHaveBeenCalledWith("item-1")
    expect(api.updateScrumItem).toHaveBeenCalledWith(expect.objectContaining({ expectedRevision: 7, description: "D" }))
  })

  it("clears the acceptance list with --clear-acceptance and clears severity with --clear-severity", async () => {
    const { dependencies, api } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue(itemWrite()),
    })

    expect(await runCli(scrum("item", "update", "item-1", "--clear-acceptance", "--clear-severity", "--revision", "2"), dependencies)).toBe(0)
    expect(api.updateScrumItem).toHaveBeenCalledWith(expect.objectContaining({ acceptance: [], severity: null }))
  })

  it("replaces the repos list when --repo is given", async () => {
    const { dependencies, api } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue(itemWrite()),
    })

    expect(await runCli(scrum("item", "update", "item-1", "--repo", "web", "--repo", "cli", "--revision", "2"), dependencies)).toBe(0)
    expect(api.updateScrumItem).toHaveBeenCalledWith(expect.objectContaining({ repos: ["web", "cli"] }))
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
        updateScrumItem: vi.fn(),
        getScrumItem: vi.fn(),
      })
      expect(await runCli(scrum(...args), dependencies)).toBe(EXIT_CODES.USAGE)
      expect(api.updateScrumItem).not.toHaveBeenCalled()
      expect(api.getScrumItem).not.toHaveBeenCalled()
    }
  })

  it("fails with the stored revision when the write is stale, and changes nothing", async () => {
    const { dependencies, stderr } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue({
        succeeded: false,
        conflict: "stale",
        item: createScrumItem("item-1", { revision: 5 }),
      }),
    })

    expect(await runCli(scrum("item", "update", "item-1", "--title", "X", "--revision", "3"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    const message = stderr.join("")
    expect(message).toContain("stored revision is 5")
    expect(message).toContain("you sent 3")
    expect(message).toContain("Nothing was changed")
  })

  it("rejects a revision that is not a whole number of 1 or more before any call", async () => {
    for (const value of ["0", "-1", "two", "1.5"]) {
      const { dependencies, api } = createDependencies({ updateScrumItem: vi.fn() })
      expect(await runCli(scrum("item", "update", "item-1", "--title", "X", "--revision", value), dependencies)).toBe(EXIT_CODES.USAGE)
      expect(api.updateScrumItem).not.toHaveBeenCalled()
    }
  })
})

describe("hagi scrum item status, rank, assign and close", () => {
  it("sets the status with the given revision", async () => {
    const { dependencies, api } = createDependencies({
      getScrumItem: vi.fn().mockResolvedValue(createScrumItemDetail(createScrumItem("item-1", { revision: 2 }))),
      setScrumItemStatus: vi.fn().mockResolvedValue(itemWrite({ status: "in-review" })),
    })

    expect(await runCli(scrum("item", "set-status", "item-1", "--status", "in-review", "--revision", "2"), dependencies)).toBe(0)
    expect(api.setScrumItemStatus).toHaveBeenCalledWith({
      actor: HUMAN,
      itemId: "item-1",
      expectedRevision: 2,
      status: "in-review",
      reason: null,
    })
  })

  it("refuses an unknown status before any call", async () => {
    const { dependencies, api } = createDependencies({ setScrumItemStatus: vi.fn() })

    expect(await runCli(scrum("item", "set-status", "item-1", "--status", "done"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.setScrumItemStatus).not.toHaveBeenCalled()
  })

  it("ranks to the top, or before another item, but not both", async () => {
    const { dependencies, api } = createDependencies({
      rankScrumItem: vi.fn().mockResolvedValue(itemWrite()),
    })

    expect(await runCli(scrum("item", "rank", "item-1", "--top", "--revision", "2"), dependencies)).toBe(0)
    expect(api.rankScrumItem).toHaveBeenLastCalledWith(expect.objectContaining({ top: true, beforeItemId: null }))

    expect(await runCli(scrum("item", "rank", "item-1", "--before", "item-9", "--revision", "2"), dependencies)).toBe(0)
    expect(api.rankScrumItem).toHaveBeenLastCalledWith(expect.objectContaining({ top: false, beforeItemId: "item-9" }))

    expect(await runCli(scrum("item", "rank", "item-1", "--top", "--before", "item-9"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(scrum("item", "rank", "item-1"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.rankScrumItem).toHaveBeenCalledTimes(2)
  })

  it("assigns an agent holder with its session as via, and clears the holder with --clear", async () => {
    const { dependencies, api } = createDependencies({
      assignScrumItem: vi.fn().mockResolvedValue(itemWrite()),
    })

    expect(await runCli(scrum("item", "assign", "item-1", "--to", "agent:claude", "--via", "session:s-7", "--revision", "2"), dependencies)).toBe(0)
    expect(api.assignScrumItem).toHaveBeenLastCalledWith(
      expect.objectContaining({
        responsible: { kind: "agent", id: "claude", via: { kind: "session", id: "s-7" } },
      }),
    )

    expect(await runCli(scrum("item", "assign", "item-1", "--to", "human:local", "--revision", "2"), dependencies)).toBe(0)
    expect(api.assignScrumItem).toHaveBeenLastCalledWith(expect.objectContaining({ responsible: { kind: "human", id: "local", via: null } }))

    expect(await runCli(scrum("item", "assign", "item-1", "--clear", "--revision", "2"), dependencies)).toBe(0)
    expect(api.assignScrumItem).toHaveBeenLastCalledWith(expect.objectContaining({ responsible: null }))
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
      const { dependencies, api } = createDependencies({ assignScrumItem: vi.fn() })
      expect(await runCli(scrum(...args), dependencies)).toBe(EXIT_CODES.USAGE)
      expect(api.assignScrumItem).not.toHaveBeenCalled()
    }
  })

  it("closes with a required outcome and an optional note", async () => {
    const { dependencies, api } = createDependencies({
      getScrumItem: vi.fn().mockResolvedValue(createScrumItemDetail(createScrumItem("item-1", { revision: 2 }))),
      closeScrumItem: vi.fn().mockResolvedValue(itemWrite({ status: "closed" })),
    })

    expect(await runCli(scrum("item", "close", "item-1", "--outcome", "done", "--note", "Shipped in 0.2.", "--revision", "2"), dependencies)).toBe(0)
    expect(api.closeScrumItem).toHaveBeenCalledWith({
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
        getScrumItem: vi.fn().mockResolvedValue(createScrumItemDetail(createScrumItem("item-1", { revision: 2 }))),
        closeScrumItem: vi.fn().mockResolvedValue(itemWrite({ status: "closed" })),
      })
      expect(await runCli(scrum(...args), optionalCase.dependencies)).toBe(0)
      expect(optionalCase.api.closeScrumItem).toHaveBeenCalledWith({
        actor: HUMAN,
        itemId: "item-1",
        expectedRevision: 2,
        outcome: "done",
        note: "",
      })
    }

    const missingOutcome = createDependencies({ closeScrumItem: vi.fn() })
    expect(await runCli(scrum("item", "close", "item-1", "--note", "x"), missingOutcome.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(missingOutcome.api.closeScrumItem).not.toHaveBeenCalled()
  })

  it("reopens with an optional target status", async () => {
    const { dependencies, api } = createDependencies({
      reopenScrumItem: vi.fn().mockResolvedValue(itemWrite({ status: "todo" })),
    })

    expect(await runCli(scrum("item", "reopen", "item-1", "--status", "todo", "--revision", "2"), dependencies)).toBe(0)
    expect(api.reopenScrumItem).toHaveBeenCalledWith(expect.objectContaining({ targetStatus: "todo" }))
  })
})

describe("hagi scrum item archive, link, adopt and hand-to-agent", () => {
  it("archives and unarchives with the item revision", async () => {
    const { dependencies, api } = createDependencies({
      archiveScrumItem: vi.fn().mockResolvedValue(itemWrite({ archived: true })),
      unarchiveScrumItem: vi.fn().mockResolvedValue(itemWrite({ archived: false })),
    })

    expect(await runCli(scrum("item", "archive", "item-1", "--revision", "2"), dependencies)).toBe(0)
    expect(api.archiveScrumItem).toHaveBeenCalledWith({
      actor: HUMAN,
      itemId: "item-1",
      expectedRevision: 2,
      reason: null,
    })

    expect(await runCli(scrum("item", "unarchive", "item-1", "--revision", "2"), dependencies)).toBe(0)
    expect(api.unarchiveScrumItem).toHaveBeenCalledWith({
      actor: HUMAN,
      itemId: "item-1",
      expectedRevision: 2,
      reason: null,
    })
  })

  it("links and unlinks an object by kind and ID, and needs both", async () => {
    const { dependencies, api } = createDependencies({
      linkScrumItem: vi.fn().mockResolvedValue(itemWrite()),
      unlinkScrumItem: vi.fn().mockResolvedValue(itemWrite()),
    })

    expect(await runCli(scrum("item", "link", "item-1", "--kind", "proposal", "--id", "p-1", "--revision", "2"), dependencies)).toBe(0)
    expect(api.linkScrumItem).toHaveBeenCalledWith({
      actor: HUMAN,
      itemId: "item-1",
      expectedRevision: 2,
      kind: "proposal",
      id: "p-1",
      reason: null,
    })

    expect(await runCli(scrum("item", "unlink", "item-1", "--kind", "session", "--id", "s-1", "--revision", "2"), dependencies)).toBe(0)
    expect(api.unlinkScrumItem).toHaveBeenCalledWith(expect.objectContaining({ kind: "session", id: "s-1" }))

    expect(await runCli(scrum("item", "link", "item-1", "--kind", "proposal"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.linkScrumItem).toHaveBeenCalledTimes(1)
  })

  it("adopts a proposal as an item and prints the item", async () => {
    const { dependencies, api, stdout } = createDependencies({
      adoptScrumProposal: vi.fn().mockResolvedValue(createScrumItem("item-adopt", { title: "Old proposal" })),
    })

    expect(await runCli(scrum("item", "adopt", "p-old", "--initiative", "ini-1"), dependencies)).toBe(0)
    expect(api.adoptScrumProposal).toHaveBeenCalledWith({
      actor: HUMAN,
      proposalId: "p-old",
      initiativeId: "ini-1",
      reason: null,
    })
    expect(stdout.join("")).toContain("Adopted proposal p-old.")
  })

  it("hands an item to a proposal or a session in a project, and prints what was created", async () => {
    const write = { ...itemWrite(), createdId: "p-new" }
    const { dependencies, api, stdout } = createDependencies({
      handScrumItemToAgent: vi.fn().mockResolvedValue(write),
    })

    expect(await runCli(scrum("item", "hand-to-agent", "item-1", "--target", "proposal", "--project", "proj-1", "--revision", "2"), dependencies)).toBe(0)
    expect(api.handScrumItemToAgent).toHaveBeenCalledWith({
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
      const fresh = createDependencies({ handScrumItemToAgent: vi.fn() })
      expect(await runCli(scrum(...args), fresh.dependencies)).toBe(EXIT_CODES.USAGE)
      expect(fresh.api.handScrumItemToAgent).not.toHaveBeenCalled()
    }
  })
})

describe("hagi scrum sprint writes", () => {
  it("plans a sprint with optional goal and dates, and rejects a malformed date before any call", async () => {
    const { dependencies, api } = createDependencies({
      planScrumSprint: vi.fn().mockResolvedValue(sprintWrite({ status: "planning" })),
    })

    expect(await runCli(scrum("sprint", "plan", "--goal", "voice works", "--start", "2026-12-01", "--end", "2026-12-07"), dependencies)).toBe(0)
    expect(api.planScrumSprint).toHaveBeenCalledWith({
      actor: HUMAN,
      goal: "voice works",
      start: "2026-12-01",
      end: "2026-12-07",
      reason: null,
    })

    expect(await runCli(scrum("sprint", "plan", "--start", "12/01/2026"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(scrum("sprint", "plan", "--end", ""), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.planScrumSprint).toHaveBeenCalledTimes(1)
  })

  it("updates goal, dates and WIP limit, and clears the limit with --clear-wip-limit", async () => {
    const { dependencies, api } = createDependencies({
      updateScrumSprint: vi.fn().mockResolvedValue(sprintWrite()),
    })

    expect(await runCli(scrum("sprint", "update", "sp-1", "--wip-limit", "3", "--revision", "4"), dependencies)).toBe(0)
    expect(api.updateScrumSprint).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sprintId: "sp-1",
        expectedRevision: 4,
        wipLimit: 3,
        goal: undefined,
      }),
    )

    expect(await runCli(scrum("sprint", "update", "sp-1", "--clear-wip-limit", "--revision", "4"), dependencies)).toBe(0)
    expect(api.updateScrumSprint).toHaveBeenLastCalledWith(expect.objectContaining({ wipLimit: null }))

    expect(await runCli(scrum("sprint", "update", "sp-1", "--goal", "", "--revision", "4"), dependencies)).toBe(0)
    expect(api.updateScrumSprint).toHaveBeenLastCalledWith(expect.objectContaining({ goal: "" }))

    for (const args of [
      ["sprint", "update", "sp-1"],
      ["sprint", "update", "sp-1", "--start", ""],
      ["sprint", "update", "sp-1", "--wip-limit", "0"],
      ["sprint", "update", "sp-1", "--wip-limit", "2", "--clear-wip-limit"],
    ]) {
      const fresh = createDependencies({ updateScrumSprint: vi.fn() })
      expect(await runCli(scrum(...args), fresh.dependencies)).toBe(EXIT_CODES.USAGE)
      expect(fresh.api.updateScrumSprint).not.toHaveBeenCalled()
    }
  })

  it("adds and removes an item using the sprint revision, and reads the sprint when none is given", async () => {
    const { dependencies, api } = createDependencies({
      getScrumSprint: vi.fn().mockResolvedValue(createScrumSprintDetail({ sprint: createScrumSprint({ revision: 6 }) })),
      addScrumSprintItem: vi.fn().mockResolvedValue(sprintWrite({ revision: 7 })),
      unplanScrumSprintItem: vi.fn().mockResolvedValue(sprintWrite({ revision: 8 })),
    })

    expect(await runCli(scrum("sprint", "add", "sp-1", "item-1"), dependencies)).toBe(0)
    expect(api.getScrumSprint).toHaveBeenCalledWith("sp-1")
    expect(api.addScrumSprintItem).toHaveBeenCalledWith({
      actor: HUMAN,
      sprintId: "sp-1",
      itemId: "item-1",
      expectedRevision: 6,
      reason: null,
    })

    expect(await runCli(scrum("sprint", "remove", "sp-1", "item-1", "--revision", "7"), dependencies)).toBe(0)
    expect(api.unplanScrumSprintItem).toHaveBeenCalledWith({
      actor: HUMAN,
      sprintId: "sp-1",
      itemId: "item-1",
      expectedRevision: 7,
      reason: null,
    })
  })

  it("starts a sprint with a goal, and closes it with the summary printed", async () => {
    const closed = {
      ...sprintWrite({ status: "closed", number: 3 }),
      summary: {
        total: 4,
        done: 2,
        closedOther: 0,
        notDone: 2,
        carried: 2,
        offPlan: 1,
        carriedIntoSprintNumber: 4,
      },
    }
    const { dependencies, api, stdout } = createDependencies({
      startScrumSprint: vi.fn().mockResolvedValue(sprintWrite({ status: "active" })),
      closeScrumSprint: vi.fn().mockResolvedValue(closed),
    })

    expect(await runCli(scrum("sprint", "start", "sp-1", "--goal", "ship it", "--revision", "4"), dependencies)).toBe(0)
    expect(api.startScrumSprint).toHaveBeenCalledWith(expect.objectContaining({ sprintId: "sp-1", goal: "ship it", expectedRevision: 4 }))

    expect(await runCli(scrum("sprint", "close", "sp-1", "--revision", "4"), dependencies)).toBe(0)
    const output = stdout.join("")
    expect(output).toContain("Closed Sprint 3.")
    expect(output).toContain("Carried into")
    expect(output).toContain("Sprint 4")
  })

  it("archives and unarchives a sprint", async () => {
    const { dependencies, api } = createDependencies({
      archiveScrumSprint: vi.fn().mockResolvedValue(sprintWrite({ archived: true })),
      unarchiveScrumSprint: vi.fn().mockResolvedValue(sprintWrite({ archived: false })),
    })

    expect(await runCli(scrum("sprint", "archive", "sp-1", "--revision", "4"), dependencies)).toBe(0)
    expect(api.archiveScrumSprint).toHaveBeenCalledWith({
      actor: HUMAN,
      sprintId: "sp-1",
      expectedRevision: 4,
      reason: null,
    })
    expect(await runCli(scrum("sprint", "unarchive", "sp-1", "--revision", "4"), dependencies)).toBe(0)
    expect(api.unarchiveScrumSprint).toHaveBeenCalledTimes(1)
  })
})

describe("hagi scrum initiative writes", () => {
  it("creates an initiative with a priority, and needs a title and a priority", async () => {
    const { dependencies, api, stdout } = createDependencies({
      createScrumInitiative: vi.fn().mockResolvedValue({
        succeeded: true,
        conflict: null,
        initiative: createScrumInitiative("ini-1", { title: "Voice input" }),
      }),
    })

    expect(await runCli(scrum("initiative", "create", "--title", "Voice input", "--priority", "p1"), dependencies)).toBe(0)
    expect(api.createScrumInitiative).toHaveBeenCalledWith({
      actor: HUMAN,
      title: "Voice input",
      goal: "",
      scopeNote: "",
      acceptance: "",
      priority: "p1",
      reason: null,
    })
    expect(stdout.join("")).toContain("Created an initiative.")

    for (const args of [
      ["initiative", "create", "--priority", "p1"],
      ["initiative", "create", "--title", "T"],
      ["initiative", "create", "--title", "T", "--priority", "urgent"],
    ]) {
      const fresh = createDependencies({ createScrumInitiative: vi.fn() })
      expect(await runCli(scrum(...args), fresh.dependencies)).toBe(EXIT_CODES.USAGE)
      expect(fresh.api.createScrumInitiative).not.toHaveBeenCalled()
    }
  })

  it("sets status, archives and unarchives, reading the revision from the initiative list", async () => {
    const write = {
      succeeded: true,
      conflict: null,
      initiative: createScrumInitiative("ini-1", { revision: 3 }),
    }
    const { dependencies, api } = createDependencies({
      listScrumInitiatives: vi.fn().mockResolvedValue([createScrumInitiative("ini-1", { revision: 3 })]),
      setScrumInitiativeStatus: vi.fn().mockResolvedValue(write),
      archiveScrumInitiative: vi.fn().mockResolvedValue(write),
      unarchiveScrumInitiative: vi.fn().mockResolvedValue(write),
    })

    expect(await runCli(scrum("initiative", "set-status", "ini-1", "--status", "active"), dependencies)).toBe(0)
    expect(api.listScrumInitiatives).toHaveBeenCalledWith(true)
    expect(api.setScrumInitiativeStatus).toHaveBeenCalledWith(expect.objectContaining({ initiativeId: "ini-1", expectedRevision: 3, status: "active" }))

    expect(await runCli(scrum("initiative", "archive", "ini-1", "--revision", "3"), dependencies)).toBe(0)
    expect(api.archiveScrumInitiative).toHaveBeenCalledWith({
      actor: HUMAN,
      initiativeId: "ini-1",
      expectedRevision: 3,
      reason: null,
    })
    expect(await runCli(scrum("initiative", "unarchive", "ini-1", "--revision", "3"), dependencies)).toBe(0)
    expect(api.unarchiveScrumInitiative).toHaveBeenCalledTimes(1)

    const fresh = createDependencies({
      listScrumInitiatives: vi.fn().mockResolvedValue([]),
      setScrumInitiativeStatus: vi.fn(),
    })
    expect(await runCli(scrum("initiative", "set-status", "missing", "--status", "done"), fresh.dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)
    expect(fresh.api.setScrumInitiativeStatus).not.toHaveBeenCalled()
  })
})

describe("hagi scrum write actor and failures", () => {
  it("records the agent named after its session executor when HAGI_SESSION_ID is set and no actor flag is given", async () => {
    const { dependencies, api } = createDependencies({
      createScrumItem: vi.fn().mockResolvedValue(itemWrite()),
      getSession: vi.fn().mockResolvedValue({ ...createSession("s-a"), chatExecutorType: "CodexCli" }),
    })
    dependencies.env = { ...dependencies.env, HAGI_SESSION_ID: "s-a" }

    expect(await runCli(scrum("item", "create", "--type", "task", "--title", "T"), dependencies)).toBe(0)
    expect(api.createScrumItem).toHaveBeenCalledWith(expect.objectContaining({ actor: AGENT }))
  })

  it("refuses --actor agent with no session, before any call", async () => {
    const { dependencies, api, stderr } = createDependencies({ createScrumItem: vi.fn() })

    expect(await runCli(scrum("item", "create", "--type", "task", "--title", "T", "--actor", "agent"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("--actor agent needs a session")
    expect(api.createScrumItem).not.toHaveBeenCalled()
  })

  it("passes a backend rule refusal through as a failure", async () => {
    const { dependencies, stderr } = createDependencies({
      getScrumItem: vi.fn().mockResolvedValue(createScrumItemDetail(createScrumItem("item-1", { revision: 2 }))),
      closeScrumItem: vi.fn().mockRejectedValue(new ConnectError("Close the sprint item first.", Code.FailedPrecondition)),
    })

    expect(await runCli(scrum("item", "close", "item-1", "--outcome", "done", "--note", "n", "--revision", "2"), dependencies)).not.toBe(0)
    expect(stderr.join("")).toContain("Close the sprint item first.")
  })

  it("reports a missing item when reading its revision, and writes nothing", async () => {
    const { dependencies, api, stderr } = createDependencies({
      getScrumItem: vi.fn().mockRejectedValue(new ConnectError("No item with ID nope.", Code.NotFound)),
      archiveScrumItem: vi.fn(),
    })

    expect(await runCli(scrum("item", "archive", "nope"), dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)
    expect(stderr.join("")).toContain("No item with ID nope.")
    expect(api.archiveScrumItem).not.toHaveBeenCalled()
  })
})
