import { Code, ConnectError } from "@connectrpc/connect"
import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"
import { createBacklogCheckReport, createBacklogEvent, createBacklogItem, createBacklogItemDetail, createBacklogMilestone } from "./backlogTestHelpers"

const backlog = (...args: string[]) => ["node", "hagi", "backlog", ...args]

describe("hagi backlog group", () => {
  it("lists the read commands and no delete or remove verb in `hagi backlog --help`", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(backlog("--help"), dependencies)).toBe(0)
    const help = stdout.join("")
    for (const verb of ["brief", "list", "milestone", "item", "feed", "check"]) {
      expect(help).toMatch(new RegExp(`^\\s+${verb}\\b`, "m"))
    }
    expect(help).not.toMatch(/\b(delete|remove)\b/i)
    expect(help).not.toMatch(/^\s+sprint\b/m)
  })

  it("lists `show` under item and `list` under milestone", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(backlog("item", "--help"), dependencies)).toBe(0)
    expect(stdout.join("")).toMatch(/^\s+show\b/m)

    const milestone = createDependencies()
    expect(await runCli(backlog("milestone", "--help"), milestone.dependencies)).toBe(0)
    expect(milestone.stdout.join("")).toMatch(/^\s+list\b/m)
  })

  it("has no sprint command any more", async () => {
    const { dependencies, stderr } = createDependencies()

    expect(await runCli(backlog("sprint", "show"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toMatch(/unknown command/)
  })

  it("fails an unknown Backlog verb with a usage error", async () => {
    const { dependencies, stderr } = createDependencies()

    expect(await runCli(backlog("nope"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toMatch(/unknown command/)
  })
})

describe("hagi backlog list", () => {
  it("lists the active items by default, with no filter", async () => {
    const items = [createBacklogItem("i1")]
    const { dependencies, api, stdout } = createDependencies({
      listBacklogItems: vi.fn().mockResolvedValue(items),
    })

    expect(await runCli(backlog("list"), dependencies)).toBe(0)
    expect(api.listBacklogItems).toHaveBeenCalledWith({
      milestoneId: undefined,
      status: undefined,
      owner: undefined,
      archive: undefined,
      dueFrom: undefined,
      dueTo: undefined,
      overdueOnly: false,
    })
    expect(stdout.join("")).toContain("i1")
  })

  it("passes the filters through, and parses the owner as kind and id", async () => {
    const { dependencies, api } = createDependencies({
      listBacklogItems: vi.fn().mockResolvedValue([]),
    })

    expect(await runCli(backlog("list", "--milestone", "ms-1", "--status", "todo", "--owner", "agent:s-8f2c", "--archive", "all"), dependencies)).toBe(0)
    expect(api.listBacklogItems).toHaveBeenCalledWith({
      milestoneId: "ms-1",
      status: "todo",
      owner: { kind: "agent", id: "s-8f2c" },
      archive: "all",
      dueFrom: undefined,
      dueTo: undefined,
      overdueOnly: false,
    })
  })

  it("passes --owner none as the unowned filter", async () => {
    const { dependencies, api } = createDependencies({
      listBacklogItems: vi.fn().mockResolvedValue([]),
    })

    expect(await runCli(backlog("list", "--owner", "none"), dependencies)).toBe(0)
    expect(api.listBacklogItems).toHaveBeenCalledWith(expect.objectContaining({ owner: "none" }))
  })

  it.each([
    ["--owner", "robot:x"],
    ["--owner", "agent:"],
    ["--owner", "agentclaude"],
    ["--archive", "deleted"],
  ])("rejects %s %s before any call", async (flag, value) => {
    const { dependencies, api, stderr } = createDependencies({ listBacklogItems: vi.fn() })

    expect(await runCli(backlog("list", flag, value), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).not.toBe("")
    expect(api.listBacklogItems).not.toHaveBeenCalled()
  })

  it("passes the due-date filters and --overdue through", async () => {
    const { dependencies, api } = createDependencies({
      listBacklogItems: vi.fn().mockResolvedValue([]),
    })

    expect(await runCli(backlog("list", "--due-from", "2026-12-01", "--due-to", "2026-12-31", "--overdue"), dependencies)).toBe(0)
    expect(api.listBacklogItems).toHaveBeenCalledWith(expect.objectContaining({ dueFrom: "2026-12-01", dueTo: "2026-12-31", overdueOnly: true }))
  })

  it.each([
    ["--due-from", "tomorrow"],
    ["--due-to", "2026-13"],
    ["--due-from", ""],
  ])("rejects %s %j before any call", async (flag, value) => {
    const { dependencies, api, stderr } = createDependencies({ listBacklogItems: vi.fn() })

    expect(await runCli(backlog("list", flag, value), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain(`${flag} must be a date as yyyy-MM-dd`)
    expect(api.listBacklogItems).not.toHaveBeenCalled()
  })

  it("shows the milestone and due date columns, and flags an overdue item", async () => {
    const items = [createBacklogItem("i3", { milestoneId: "ms-1", dueDate: "2026-12-10", overdue: true }), createBacklogItem("i4")]
    const { dependencies, stdout } = createDependencies({ listBacklogItems: vi.fn().mockResolvedValue(items) })

    expect(await runCli(backlog("list"), dependencies)).toBe(0)
    const text = stdout.join("")
    expect(text).toMatch(/^ID\s+Type\s+Status\s+Responsible\s+Milestone\s+Due\s+Title/m)
    expect(text).toContain("ms-1")
    expect(text).toContain("2026-12-10 (overdue)")
  })

  it("prints the items as JSON with --json", async () => {
    const items = [createBacklogItem("i2", { title: "JSON me" })]
    const { dependencies, stdout } = createDependencies({
      listBacklogItems: vi.fn().mockResolvedValue(items),
    })

    expect(await runCli(backlog("list", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(items)
  })
})

describe("hagi backlog item show", () => {
  it("reads one item by ID and prints it", async () => {
    const detail = createBacklogItemDetail(createBacklogItem("item-42", { title: "The answer" }))
    const { dependencies, api, stdout } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(detail),
    })

    expect(await runCli(backlog("item", "show", "item-42"), dependencies)).toBe(0)
    expect(api.getBacklogItem).toHaveBeenCalledWith("item-42")
    expect(stdout.join("")).toContain("Item item-42: The answer")
  })

  it("prints the detail as JSON with --json", async () => {
    const detail = createBacklogItemDetail(createBacklogItem("item-43"), { viaState: "alive" })
    const { dependencies, stdout } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(detail),
    })

    expect(await runCli(backlog("item", "show", "item-43", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(detail)
  })

  it("refuses a blank ID before any call", async () => {
    const { dependencies, api } = createDependencies({ getBacklogItem: vi.fn() })

    expect(await runCli(backlog("item", "show", "   "), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.getBacklogItem).not.toHaveBeenCalled()
  })

  it("passes a backend NotFound through as a failure", async () => {
    const { dependencies, stderr } = createDependencies({
      getBacklogItem: vi.fn().mockRejectedValue(new ConnectError("No item with ID x.", Code.NotFound)),
    })

    expect(await runCli(backlog("item", "show", "x"), dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)
    expect(stderr.join("")).toContain("No item with ID x.")
  })
})

describe("hagi backlog milestone list", () => {
  it("reads the active milestones and prints target date, days left and progress", async () => {
    const { dependencies, api, stdout } = createDependencies({
      listBacklogMilestones: vi.fn().mockResolvedValue([createBacklogMilestone(), createBacklogMilestone({ id: "m2", title: "Late one", targetDate: "2026-12-10", daysLeft: -5, overdue: true, done: 3, total: 5 })]),
    })

    expect(await runCli(backlog("milestone", "list"), dependencies)).toBe(0)
    expect(api.listBacklogMilestones).toHaveBeenCalledWith(false)
    const text = stdout.join("")
    expect(text).toMatch(/^ID\s+Status\s+Priority\s+Target\s+Progress\s+Title/m)
    expect(text).toContain("2026-12-31, 16 days left")
    expect(text).toContain("2026-12-10, overdue by 5 days")
    expect(text).toContain("3/5")
  })

  it("includes archived milestones with --archived", async () => {
    const { dependencies, api } = createDependencies({ listBacklogMilestones: vi.fn().mockResolvedValue([]) })

    expect(await runCli(backlog("milestone", "list", "--archived"), dependencies)).toBe(0)
    expect(api.listBacklogMilestones).toHaveBeenCalledWith(true)
  })

  it("says so when there are no milestones, and prints JSON with --json", async () => {
    const empty = createDependencies({ listBacklogMilestones: vi.fn().mockResolvedValue([]) })
    expect(await runCli(backlog("milestone", "list"), empty.dependencies)).toBe(0)
    expect(empty.stdout.join("")).toBe("No milestones.\n")

    const milestones = [createBacklogMilestone()]
    const json = createDependencies({ listBacklogMilestones: vi.fn().mockResolvedValue(milestones) })
    expect(await runCli(backlog("milestone", "list", "--json"), json.dependencies)).toBe(0)
    expect(JSON.parse(json.stdout.join(""))).toEqual(milestones)
  })
})

describe("hagi backlog feed", () => {
  it("reads all events, newest first, with no actor and no limit by default", async () => {
    const { dependencies, api, stdout } = createDependencies({
      listBacklogFeed: vi.fn().mockResolvedValue([createBacklogEvent()]),
    })

    expect(await runCli(backlog("feed"), dependencies)).toBe(0)
    expect(api.listBacklogFeed).toHaveBeenCalledWith({
      who: "all",
      actor: null,
      targetKind: undefined,
      targetId: undefined,
      limit: null,
    })
    expect(stdout.join("")).toContain("item.claim")
  })

  it("uses the caller from the environment for --who me", async () => {
    const { dependencies, api } = createDependencies({
      listBacklogFeed: vi.fn().mockResolvedValue([]),
    })
    dependencies.env = { ...dependencies.env, HAGI_SESSION_ID: "s-me" }

    expect(await runCli(backlog("feed", "--who", "me"), dependencies)).toBe(0)
    expect(api.listBacklogFeed).toHaveBeenCalledWith(
      expect.objectContaining({
        who: "me",
        actor: { kind: "agent", id: "agent", session: "s-me" },
      }),
    )
  })

  it("does not send an actor for --who agent, even with a session set", async () => {
    const { dependencies, api } = createDependencies({
      listBacklogFeed: vi.fn().mockResolvedValue([]),
    })
    dependencies.env = { ...dependencies.env, HAGI_SESSION_ID: "s-me" }

    expect(await runCli(backlog("feed", "--who", "agent"), dependencies)).toBe(0)
    expect(api.listBacklogFeed).toHaveBeenCalledWith(expect.objectContaining({ who: "agent", actor: null }))
  })

  it("passes a target and a limit through", async () => {
    const { dependencies, api } = createDependencies({
      listBacklogFeed: vi.fn().mockResolvedValue([]),
    })

    expect(await runCli(backlog("feed", "--target-kind", "item", "--target-id", "i1", "--limit", "0"), dependencies)).toBe(0)
    expect(api.listBacklogFeed).toHaveBeenCalledWith(
      expect.objectContaining({
        targetKind: "item",
        targetId: "i1",
        limit: 0,
      }),
    )
  })

  it.each([
    [["--who", "robot"], "--who must be"],
    [["--target-kind", "item"], "--target-kind and --target-id"],
    [["--target-id", "i1"], "--target-kind and --target-id"],
    [["--limit", "501"], "--limit must be 500 or less"],
    [["--limit", "many"], "--limit must be a whole number"],
  ])("rejects %j before any call", async (args, message) => {
    const { dependencies, api, stderr } = createDependencies({ listBacklogFeed: vi.fn() })

    expect(await runCli(backlog("feed", ...args), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain(message)
    expect(api.listBacklogFeed).not.toHaveBeenCalled()
  })
})

describe("hagi backlog check", () => {
  it("exits 0 and reports a clean check", async () => {
    const { dependencies, api, stdout } = createDependencies({
      checkBacklog: vi.fn().mockResolvedValue(createBacklogCheckReport()),
    })

    expect(await runCli(backlog("check"), dependencies)).toBe(0)
    expect(api.checkBacklog).toHaveBeenCalledTimes(1)
    expect(stdout.join("")).toContain("no problems found")
  })

  it("prints every finding and exits non-zero when the check fails", async () => {
    const report = createBacklogCheckReport({
      ok: false,
      findings: [{ code: "BACKLOG_ID_DUPLICATE", path: "items/a.yaml", message: "ID is used twice." }],
    })
    const { dependencies, stdout, stderr } = createDependencies({
      checkBacklog: vi.fn().mockResolvedValue(report),
    })

    expect(await runCli(backlog("check"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stdout.join("")).toContain("BACKLOG_ID_DUPLICATE  items/a.yaml  ID is used twice.")
    expect(stderr.join("")).toContain("Nothing was changed.")
  })

  it("prints the check report as JSON with --json", async () => {
    const report = createBacklogCheckReport()
    const { dependencies, stdout } = createDependencies({
      checkBacklog: vi.fn().mockResolvedValue(report),
    })

    expect(await runCli(backlog("check", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(report)
  })
})
