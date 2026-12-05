import { Code, ConnectError } from "@connectrpc/connect"
import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"
import { createScrumCheckReport, createScrumEvent, createScrumItem, createScrumItemDetail, createScrumSprintDetail } from "./scrumTestHelpers"

const scrum = (...args: string[]) => ["node", "hagi", "scrum", ...args]

describe("hagi scrum group", () => {
  it("lists the read commands and no delete or remove verb in `hagi scrum --help`", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(scrum("--help"), dependencies)).toBe(0)
    const help = stdout.join("")
    for (const verb of ["brief", "backlog", "item", "sprint", "feed", "check"]) {
      expect(help).toMatch(new RegExp(`^\\s+${verb}\\b`, "m"))
    }
    expect(help).not.toMatch(/\b(delete|remove)\b/i)
  })

  it("lists `show` under item and sprint", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(scrum("item", "--help"), dependencies)).toBe(0)
    expect(stdout.join("")).toMatch(/^\s+show\b/m)

    const sprint = createDependencies()
    expect(await runCli(scrum("sprint", "--help"), sprint.dependencies)).toBe(0)
    expect(sprint.stdout.join("")).toMatch(/^\s+show\b/m)
  })

  it("fails an unknown Scrum verb with a usage error", async () => {
    const { dependencies, stderr } = createDependencies()

    expect(await runCli(scrum("nope"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toMatch(/unknown command/)
  })
})

describe("hagi scrum backlog", () => {
  it("lists the active items by default, with no filter", async () => {
    const items = [createScrumItem("i1")]
    const { dependencies, api, stdout } = createDependencies({
      listScrumItems: vi.fn().mockResolvedValue(items),
    })

    expect(await runCli(scrum("backlog"), dependencies)).toBe(0)
    expect(api.listScrumItems).toHaveBeenCalledWith({
      initiativeId: undefined,
      status: undefined,
      owner: undefined,
      archive: undefined,
    })
    expect(stdout.join("")).toContain("i1")
  })

  it("passes the filters through, and parses the owner as kind and id", async () => {
    const { dependencies, api } = createDependencies({
      listScrumItems: vi.fn().mockResolvedValue([]),
    })

    expect(await runCli(scrum("backlog", "--initiative", "ini-1", "--status", "todo", "--owner", "agent:s-8f2c", "--archive", "all"), dependencies)).toBe(0)
    expect(api.listScrumItems).toHaveBeenCalledWith({
      initiativeId: "ini-1",
      status: "todo",
      owner: { kind: "agent", id: "s-8f2c" },
      archive: "all",
    })
  })

  it("passes --owner none as the unowned filter", async () => {
    const { dependencies, api } = createDependencies({
      listScrumItems: vi.fn().mockResolvedValue([]),
    })

    expect(await runCli(scrum("backlog", "--owner", "none"), dependencies)).toBe(0)
    expect(api.listScrumItems).toHaveBeenCalledWith(expect.objectContaining({ owner: "none" }))
  })

  it.each([
    ["--owner", "robot:x"],
    ["--owner", "agent:"],
    ["--owner", "agentclaude"],
    ["--archive", "deleted"],
  ])("rejects %s %s before any call", async (flag, value) => {
    const { dependencies, api, stderr } = createDependencies({ listScrumItems: vi.fn() })

    expect(await runCli(scrum("backlog", flag, value), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).not.toBe("")
    expect(api.listScrumItems).not.toHaveBeenCalled()
  })

  it("prints the items as JSON with --json", async () => {
    const items = [createScrumItem("i2", { title: "JSON me" })]
    const { dependencies, stdout } = createDependencies({
      listScrumItems: vi.fn().mockResolvedValue(items),
    })

    expect(await runCli(scrum("backlog", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(items)
  })
})

describe("hagi scrum item show", () => {
  it("reads one item by ID and prints it", async () => {
    const detail = createScrumItemDetail(createScrumItem("item-42", { title: "The answer" }))
    const { dependencies, api, stdout } = createDependencies({
      getScrumItem: vi.fn().mockResolvedValue(detail),
    })

    expect(await runCli(scrum("item", "show", "item-42"), dependencies)).toBe(0)
    expect(api.getScrumItem).toHaveBeenCalledWith("item-42")
    expect(stdout.join("")).toContain("Item item-42: The answer")
  })

  it("prints the detail as JSON with --json", async () => {
    const detail = createScrumItemDetail(createScrumItem("item-43"), { viaState: "alive" })
    const { dependencies, stdout } = createDependencies({
      getScrumItem: vi.fn().mockResolvedValue(detail),
    })

    expect(await runCli(scrum("item", "show", "item-43", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(detail)
  })

  it("refuses a blank ID before any call", async () => {
    const { dependencies, api } = createDependencies({ getScrumItem: vi.fn() })

    expect(await runCli(scrum("item", "show", "   "), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.getScrumItem).not.toHaveBeenCalled()
  })

  it("passes a backend NotFound through as a failure", async () => {
    const { dependencies, stderr } = createDependencies({
      getScrumItem: vi.fn().mockRejectedValue(new ConnectError("No item with ID x.", Code.NotFound)),
    })

    expect(await runCli(scrum("item", "show", "x"), dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)
    expect(stderr.join("")).toContain("No item with ID x.")
  })
})

describe("hagi scrum sprint show", () => {
  it("asks for the active or planning sprint when no ID is given", async () => {
    const { dependencies, api, stdout } = createDependencies({
      getScrumSprint: vi.fn().mockResolvedValue(createScrumSprintDetail()),
    })

    expect(await runCli(scrum("sprint", "show"), dependencies)).toBe(0)
    expect(api.getScrumSprint).toHaveBeenCalledWith(null)
    expect(stdout.join("")).toContain("Sprint 3: active, 1/6 done")
  })

  it("asks for the named sprint by its ID", async () => {
    const { dependencies, api } = createDependencies({
      getScrumSprint: vi.fn().mockResolvedValue(createScrumSprintDetail()),
    })

    expect(await runCli(scrum("sprint", "show", "01HSPRINT"), dependencies)).toBe(0)
    expect(api.getScrumSprint).toHaveBeenCalledWith("01HSPRINT")
  })

  it("prints the detail as JSON with --json", async () => {
    const detail = createScrumSprintDetail()
    const { dependencies, stdout } = createDependencies({
      getScrumSprint: vi.fn().mockResolvedValue(detail),
    })

    expect(await runCli(scrum("sprint", "show", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(detail)
  })
})

describe("hagi scrum feed", () => {
  it("reads all events, newest first, with no actor and no limit by default", async () => {
    const { dependencies, api, stdout } = createDependencies({
      listScrumFeed: vi.fn().mockResolvedValue([createScrumEvent()]),
    })

    expect(await runCli(scrum("feed"), dependencies)).toBe(0)
    expect(api.listScrumFeed).toHaveBeenCalledWith({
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
      listScrumFeed: vi.fn().mockResolvedValue([]),
    })
    dependencies.env = { ...dependencies.env, HAGI_SESSION_ID: "s-me" }

    expect(await runCli(scrum("feed", "--who", "me"), dependencies)).toBe(0)
    expect(api.listScrumFeed).toHaveBeenCalledWith(
      expect.objectContaining({
        who: "me",
        actor: { kind: "agent", id: "agent", session: "s-me" },
      }),
    )
  })

  it("does not send an actor for --who agent, even with a session set", async () => {
    const { dependencies, api } = createDependencies({
      listScrumFeed: vi.fn().mockResolvedValue([]),
    })
    dependencies.env = { ...dependencies.env, HAGI_SESSION_ID: "s-me" }

    expect(await runCli(scrum("feed", "--who", "agent"), dependencies)).toBe(0)
    expect(api.listScrumFeed).toHaveBeenCalledWith(expect.objectContaining({ who: "agent", actor: null }))
  })

  it("passes a target and a limit through", async () => {
    const { dependencies, api } = createDependencies({
      listScrumFeed: vi.fn().mockResolvedValue([]),
    })

    expect(await runCli(scrum("feed", "--target-kind", "item", "--target-id", "i1", "--limit", "0"), dependencies)).toBe(0)
    expect(api.listScrumFeed).toHaveBeenCalledWith(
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
    const { dependencies, api, stderr } = createDependencies({ listScrumFeed: vi.fn() })

    expect(await runCli(scrum("feed", ...args), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain(message)
    expect(api.listScrumFeed).not.toHaveBeenCalled()
  })
})

describe("hagi scrum check", () => {
  it("exits 0 and reports a clean check", async () => {
    const { dependencies, api, stdout } = createDependencies({
      checkScrum: vi.fn().mockResolvedValue(createScrumCheckReport()),
    })

    expect(await runCli(scrum("check"), dependencies)).toBe(0)
    expect(api.checkScrum).toHaveBeenCalledTimes(1)
    expect(stdout.join("")).toContain("no problems found")
  })

  it("prints every finding and exits non-zero when the check fails", async () => {
    const report = createScrumCheckReport({
      ok: false,
      findings: [{ code: "SCRUM_ID_DUPLICATE", path: "items/a.yaml", message: "ID is used twice." }],
    })
    const { dependencies, stdout, stderr } = createDependencies({
      checkScrum: vi.fn().mockResolvedValue(report),
    })

    expect(await runCli(scrum("check"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stdout.join("")).toContain("SCRUM_ID_DUPLICATE  items/a.yaml  ID is used twice.")
    expect(stderr.join("")).toContain("Nothing was changed.")
  })

  it("prints the check report as JSON with --json", async () => {
    const report = createScrumCheckReport()
    const { dependencies, stdout } = createDependencies({
      checkScrum: vi.fn().mockResolvedValue(report),
    })

    expect(await runCli(scrum("check", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(report)
  })
})
