import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { claimRefusalMessage } from "../../src/commands/scrum/itemWrite"
import { formatScrumItemsHuman } from "../../src/formatters/scrum"
import { createDependencies } from "./testHelpers"
import { createScrumEvent, createScrumItem, createScrumItemDetail } from "./scrumTestHelpers"

// Reading side and write feedback of the backlog commands.
const scrum = (...args: string[]) => ["node", "hagi", "scrum", ...args]
const ITEM_ID = "01HITEM00000000000000000001"

const itemWrite = (overrides: Parameters<typeof createScrumItem>[1] = {}) => ({
  succeeded: true,
  conflict: null,
  item: createScrumItem("item-1", { revision: 3, ...overrides }),
})

describe("hagi scrum feed names and outcomes (D-A1)", () => {
  it("names the item by its title, shows the close outcome, and shows a free-text reason as written", async () => {
    const { dependencies, stdout } = createDependencies({
      listScrumFeed: vi.fn().mockResolvedValue([
        createScrumEvent({
          action: "item.close",
          target: { kind: "item", id: ITEM_ID },
          after: { status: "closed", closeReason: "done", closeNote: "Shipped in 0.2." },
          reason: "Owner checked the diff",
        }),
      ]),
      listScrumItems: vi.fn().mockResolvedValue([createScrumItem(ITEM_ID, { title: "Voice input" })]),
    })

    expect(await runCli(scrum("feed"), dependencies)).toBe(0)
    const text = stdout.join("")
    expect(text).toContain(`Voice input (item ${ITEM_ID})`)
    expect(text).toContain("item.close (done)")
    expect(text).toContain("Owner checked the diff")
    expect(text).not.toContain("(close note)")
  })

  it("marks a close whose reason is its note, so the note is not read as a free-text reason", async () => {
    const { dependencies, stdout } = createDependencies({
      listScrumFeed: vi.fn().mockResolvedValue([
        createScrumEvent({
          action: "item.close",
          target: { kind: "item", id: ITEM_ID },
          after: { status: "closed", closeReason: "wont-do", closeNote: "Not needed any more." },
          reason: "Not needed any more.",
        }),
      ]),
      listScrumItems: vi.fn().mockResolvedValue([]),
    })

    expect(await runCli(scrum("feed"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("(close note) Not needed any more.")
    expect(stdout.join("")).toContain("item.close (wont-do)")
  })

  it("shows the ID when the title lookup fails, and still prints the feed", async () => {
    const { dependencies, stdout } = createDependencies({
      listScrumFeed: vi.fn().mockResolvedValue([createScrumEvent({ target: { kind: "item", id: ITEM_ID } })]),
      listScrumItems: vi.fn().mockRejectedValue(new Error("backend down")),
    })

    expect(await runCli(scrum("feed"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain(`item ${ITEM_ID}`)
  })

  it("does not look anything up for --json, which stays the raw event list", async () => {
    const events = [createScrumEvent({ target: { kind: "item", id: ITEM_ID } })]
    const { dependencies, api, stdout } = createDependencies({
      listScrumFeed: vi.fn().mockResolvedValue(events),
      listScrumItems: vi.fn().mockResolvedValue([]),
    })

    expect(await runCli(scrum("feed", "--json"), dependencies)).toBe(0)
    expect(api.listScrumItems).not.toHaveBeenCalled()
    expect(JSON.parse(stdout.join(""))).toEqual(events)
  })
})

describe("hagi scrum backlog table (D-A2)", () => {
  it("shows a closed item with its outcome", () => {
    const text = formatScrumItemsHuman([
      createScrumItem("01A", { title: "Done one", status: "closed", closeReason: "done" }),
      createScrumItem("01B", { title: "Bug one", type: "bug", status: "closed", resolution: "fixed", closeReason: null }),
    ])

    expect(text).toContain("closed (done)")
    expect(text).toContain("closed (fixed)")
  })

  it("shows the milestone ID and the due date, and `-` when an item has neither", () => {
    const text = formatScrumItemsHuman([createScrumItem("01A", { milestoneId: "ms-7", dueDate: "2026-12-24" }), createScrumItem("01B")])
    const [, , first, second] = text.trimEnd().split("\n")

    expect(first).toContain("ms-7")
    expect(first).toContain("2026-12-24")
    expect(second).toMatch(/-\s+-\s+Item 01B$/)
  })
})

describe("hagi scrum no-change and milestone text (D-A5, D-A7)", () => {
  it("says no change when the backend returns the item at the revision that was sent", async () => {
    const { dependencies, stdout } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue(itemWrite({ revision: 2 })),
    })

    expect(await runCli(scrum("item", "update", "item-1", "--title", "Same", "--revision", "2"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("No change: the item already has these values.")
  })

  it("says it updated the item when the revision moved", async () => {
    const { dependencies, stdout } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue(itemWrite({ revision: 3, title: "New" })),
    })

    expect(await runCli(scrum("item", "update", "item-1", "--title", "New", "--revision", "2"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("Updated item.")
    expect(stdout.join("")).not.toContain("No change")
  })

  it("prints the new milestone after item update --milestone", async () => {
    const { dependencies, stdout } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue(itemWrite({ revision: 3, milestoneId: "ms-voice" })),
    })

    expect(await runCli(scrum("item", "update", "item-1", "--milestone", "ms-voice", "--revision", "2"), dependencies)).toBe(0)
    expect(stdout.join("")).toMatch(/Milestone\s+ms-voice/)
  })
})

describe("hagi scrum item close (D-A8, --reason)", () => {
  it("rejects an unknown outcome before anything is read or sent, even for a closed item", async () => {
    const { dependencies, api } = createDependencies({
      closeScrumItem: vi.fn(),
      getScrumItem: vi.fn(),
    })

    expect(await runCli(scrum("item", "close", "item-1", "--outcome", "bogus", "--note", "x"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.getScrumItem).not.toHaveBeenCalled()
    expect(api.closeScrumItem).not.toHaveBeenCalled()
  })

  it("forwards --reason to the backend as the reason the feed shows", async () => {
    const { dependencies, api } = createDependencies({
      // `item close` reads the item before it writes (for the holder note), so the read needs a stub too.
      getScrumItem: vi.fn().mockResolvedValue(createScrumItemDetail(createScrumItem("item-1", { revision: 2 }))),
      closeScrumItem: vi.fn().mockResolvedValue(itemWrite({ status: "closed", closeReason: "done" })),
    })

    expect(await runCli(scrum("item", "close", "item-1", "--outcome", "done", "--note", "Shipped.", "--reason", "Owner checked", "--revision", "2"), dependencies)).toBe(0)
    expect(api.closeScrumItem).toHaveBeenCalledWith(expect.objectContaining({ note: "Shipped.", reason: "Owner checked" }))
  })

  it("states the close roles in its help", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(scrum("item", "close", "--help"), dependencies)).toBe(0)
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
