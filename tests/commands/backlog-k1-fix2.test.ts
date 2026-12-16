import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { claimRefusalMessage } from "../../src/commands/backlog/itemWrite"
import { formatBacklogItemsHuman } from "../../src/formatters/backlog"
import { createDependencies } from "./testHelpers"
import { createBacklogEvent, createBacklogItem, createBacklogItemDetail } from "./backlogTestHelpers"

// Reading side and write feedback of the backlog commands.
const backlog = (...args: string[]) => ["node", "hagi", "backlog", ...args]
const ITEM_ID = "01HITEM00000000000000000001"

const itemWrite = (overrides: Parameters<typeof createBacklogItem>[1] = {}) => ({
  succeeded: true,
  conflict: null,
  item: createBacklogItem("item-1", { revision: 3, ...overrides }),
})

describe("hagi backlog feed names and outcomes (D-A1)", () => {
  it("names the item by its title, shows the close outcome, and shows a free-text reason as written", async () => {
    const { dependencies, stdout } = createDependencies({
      listBacklogFeed: vi.fn().mockResolvedValue([
        createBacklogEvent({
          action: "item.close",
          target: { kind: "item", id: ITEM_ID },
          after: { status: "closed", closeReason: "done", closeNote: "Shipped in 0.2." },
          reason: "Owner checked the diff",
        }),
      ]),
      listBacklogItems: vi.fn().mockResolvedValue([createBacklogItem(ITEM_ID, { title: "Voice input" })]),
    })

    expect(await runCli(backlog("feed"), dependencies)).toBe(0)
    const text = stdout.join("")
    expect(text).toContain(`Voice input (item ${ITEM_ID})`)
    expect(text).toContain("item.close (done)")
    expect(text).toContain("Owner checked the diff")
    expect(text).not.toContain("(close note)")
  })

  it("marks a close whose reason is its note, so the note is not read as a free-text reason", async () => {
    const { dependencies, stdout } = createDependencies({
      listBacklogFeed: vi.fn().mockResolvedValue([
        createBacklogEvent({
          action: "item.close",
          target: { kind: "item", id: ITEM_ID },
          after: { status: "closed", closeReason: "wont-do", closeNote: "Not needed any more." },
          reason: "Not needed any more.",
        }),
      ]),
      listBacklogItems: vi.fn().mockResolvedValue([]),
    })

    expect(await runCli(backlog("feed"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("(close note) Not needed any more.")
    expect(stdout.join("")).toContain("item.close (wont-do)")
  })

  it("shows the ID when the title lookup fails, and still prints the feed", async () => {
    const { dependencies, stdout } = createDependencies({
      listBacklogFeed: vi.fn().mockResolvedValue([createBacklogEvent({ target: { kind: "item", id: ITEM_ID } })]),
      listBacklogItems: vi.fn().mockRejectedValue(new Error("backend down")),
    })

    expect(await runCli(backlog("feed"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain(`item ${ITEM_ID}`)
  })

  it("does not look anything up for --json, which stays the raw event list", async () => {
    const events = [createBacklogEvent({ target: { kind: "item", id: ITEM_ID } })]
    const { dependencies, api, stdout } = createDependencies({
      listBacklogFeed: vi.fn().mockResolvedValue(events),
      listBacklogItems: vi.fn().mockResolvedValue([]),
    })

    expect(await runCli(backlog("feed", "--json"), dependencies)).toBe(0)
    expect(api.listBacklogItems).not.toHaveBeenCalled()
    expect(JSON.parse(stdout.join(""))).toEqual(events)
  })
})

describe("hagi backlog list table (D-A2)", () => {
  it("shows a closed item with its outcome", () => {
    const text = formatBacklogItemsHuman([
      createBacklogItem("01A", { title: "Done one", status: "closed", closeReason: "done" }),
      createBacklogItem("01B", { title: "Bug one", type: "bug", status: "closed", resolution: "fixed", closeReason: null }),
    ])

    expect(text).toContain("closed (done)")
    expect(text).toContain("closed (fixed)")
  })

  it("shows the milestone ID and the due date, and `-` when an item has neither", () => {
    const text = formatBacklogItemsHuman([createBacklogItem("01A", { milestoneId: "ms-7", dueDate: "2026-12-24" }), createBacklogItem("01B")])
    const [, , first, second] = text.trimEnd().split("\n")

    expect(first).toContain("ms-7")
    expect(first).toContain("2026-12-24")
    expect(second).toMatch(/-\s+-\s+Item 01B$/)
  })
})

describe("hagi backlog no-change and milestone text (D-A5, D-A7)", () => {
  it("says no change when the backend returns the item at the revision that was sent", async () => {
    const { dependencies, stdout } = createDependencies({
      updateBacklogItem: vi.fn().mockResolvedValue(itemWrite({ revision: 2 })),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--title", "Same", "--revision", "2"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("No change: the item already has these values.")
  })

  it("says it updated the item when the revision moved", async () => {
    const { dependencies, stdout } = createDependencies({
      updateBacklogItem: vi.fn().mockResolvedValue(itemWrite({ revision: 3, title: "New" })),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--title", "New", "--revision", "2"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("Updated item.")
    expect(stdout.join("")).not.toContain("No change")
  })

  it("prints the new milestone after item update --milestone", async () => {
    const { dependencies, stdout } = createDependencies({
      updateBacklogItem: vi.fn().mockResolvedValue(itemWrite({ revision: 3, milestoneId: "ms-voice" })),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--milestone", "ms-voice", "--revision", "2"), dependencies)).toBe(0)
    expect(stdout.join("")).toMatch(/Milestone\s+ms-voice/)
  })
})

describe("hagi backlog item close (D-A8, --reason)", () => {
  it("rejects an unknown outcome before anything is read or sent, even for a closed item", async () => {
    const { dependencies, api } = createDependencies({
      closeBacklogItem: vi.fn(),
      getBacklogItem: vi.fn(),
    })

    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "bogus", "--note", "x"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.getBacklogItem).not.toHaveBeenCalled()
    expect(api.closeBacklogItem).not.toHaveBeenCalled()
  })

  it("forwards --reason to the backend as the reason the feed shows", async () => {
    const { dependencies, api } = createDependencies({
      // `item close` reads the item before it writes (for the holder note), so the read needs a stub too.
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(createBacklogItem("item-1", { revision: 2 }))),
      closeBacklogItem: vi.fn().mockResolvedValue(itemWrite({ status: "closed", closeReason: "done" })),
    })

    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "Shipped.", "--reason", "Owner checked", "--revision", "2"), dependencies)).toBe(0)
    expect(api.closeBacklogItem).toHaveBeenCalledWith(expect.objectContaining({ note: "Shipped.", reason: "Owner checked" }))
  })

  it("states the close roles in its help", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(backlog("item", "close", "--help"), dependencies)).toBe(0)
    const help = stdout.join("")
    expect(help).toMatch(/--outcome/)
    expect(help).toMatch(/--note/)
    expect(help).toMatch(/--reason/)
    expect(help).toMatch(/Without --reason the feed shows the note/)
  })
})

describe("claim refusal hint (D-B2)", () => {
  it("asks the holder to hand the item over, and mentions item assign only as the user-requested override", () => {
    const message = claimRefusalMessage("item-1", {
      succeeded: false,
      rejection: "owned",
      owner: { kind: "agent", id: "claude", via: { kind: "session", id: "s-1" } },
      item: null,
    } as never)

    expect(message).toContain("Ask the holder to hand it over.")
    expect(message).toContain("Use `item assign` only if the user asks you to take it over.")
    expect(message).not.toMatch(/or use `item assign`/)
  })
})
