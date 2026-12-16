import { describe, expect, it, vi } from "vite-plus/test"
import { formatJson } from "../../src/formatters/json"
import { runCli } from "../../src/main"
import type { BacklogItemDto, BacklogResponsibleDto } from "../../src/runtime/backlogMapping"
import { createDependencies } from "./testHelpers"
import { createBacklogItem, createBacklogItemDetail, createBacklogResponsible } from "./backlogTestHelpers"

const backlog = (...args: string[]) => ["node", "hagi", "backlog", ...args]

const HUMAN_NOTE_HOLDER = "Note: held by agent:codex (was in-progress)."

/** An item as it is before the write: its status and holder decide whether the note appears. */
function itemBefore(status: string, responsible: BacklogResponsibleDto | null): BacklogItemDto {
  return createBacklogItem("item-1", { status, responsible, revision: 2 })
}

/** The write result the backend returns: the item after the change. */
const writeOf = (item: BacklogItemDto) => ({
  succeeded: true,
  conflict: null,
  item: { ...item, revision: 3 },
})

const codexHolding = (status: string) => itemBefore(status, createBacklogResponsible("agent", "codex", { kind: "session", id: "s-other" }))

describe("holder note after item close", () => {
  it("prints one non-blocking line when another agent holds an in-progress item, and still closes it", async () => {
    const { dependencies, api, stdout, stderr } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(codexHolding("in-progress"))),
      closeBacklogItem: vi.fn().mockResolvedValue(writeOf(createBacklogItem("item-1", { status: "closed" }))),
    })

    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "Shipped."), dependencies)).toBe(0)
    expect(api.closeBacklogItem).toHaveBeenCalledTimes(1)
    expect(stderr.join("")).toBe("")
    expect(stdout.join("")).toContain(HUMAN_NOTE_HOLDER)
    // The note is printed after the normal result, as the last line.
    expect(stdout.join("").trimEnd().endsWith(HUMAN_NOTE_HOLDER)).toBe(true)
  })

  it("also prints the note for an item in review", async () => {
    const { dependencies, stdout } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(codexHolding("in-review"))),
      closeBacklogItem: vi.fn().mockResolvedValue(writeOf(createBacklogItem("item-1", { status: "closed" }))),
    })

    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "Shipped."), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("Note: held by agent:codex (was in-review).")
  })

  it("adds a notice field to the JSON result only in that case", async () => {
    const closed = writeOf(createBacklogItem("item-1", { status: "closed" }))
    const { dependencies, stdout } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(codexHolding("in-progress"))),
      closeBacklogItem: vi.fn().mockResolvedValue(closed),
    })

    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "Shipped.", "--json"), dependencies)).toBe(0)
    expect(stdout.join("")).toBe(formatJson({ ...closed, notice: HUMAN_NOTE_HOLDER }))
  })

  it("prints no note and no notice field for an item in another state", async () => {
    for (const status of ["todo", "ready", "blocked", "closed"]) {
      const { dependencies, stdout } = createDependencies({
        getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(codexHolding(status))),
        closeBacklogItem: vi.fn().mockResolvedValue(writeOf(createBacklogItem("item-1", { status: "closed" }))),
      })

      expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "n"), dependencies), status).toBe(0)
      expect(stdout.join(""), status).not.toContain("Note:")
    }

    const json = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(codexHolding("todo"))),
      closeBacklogItem: vi.fn().mockResolvedValue(writeOf(createBacklogItem("item-1", { status: "closed" }))),
    })
    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "n", "--json"), json.dependencies)).toBe(0)
    expect(JSON.parse(json.stdout.join(""))).not.toHaveProperty("notice")
  })

  it("prints no note for an unowned item", async () => {
    const { dependencies, stdout } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(itemBefore("in-progress", null))),
      closeBacklogItem: vi.fn().mockResolvedValue(writeOf(createBacklogItem("item-1", { status: "closed" }))),
    })

    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "n"), dependencies)).toBe(0)
    expect(stdout.join("")).not.toContain("Note:")
  })

  it("prints no note for an item the caller holds, through its session (goal.md section 5)", async () => {
    const mine = itemBefore("in-progress", createBacklogResponsible("agent", "claude", { kind: "session", id: "s-8f2c" }))
    const { dependencies, stdout } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(mine)),
      closeBacklogItem: vi.fn().mockResolvedValue(writeOf(createBacklogItem("item-1", { status: "closed" }))),
    })

    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "n", "--actor", "agent", "--session", "s-8f2c", "--agent", "claude"), dependencies)).toBe(0)
    expect(stdout.join("")).not.toContain("Note:")
  })

  it("prints a note when the same agent name holds the item through another session", async () => {
    const otherSession = itemBefore("in-progress", createBacklogResponsible("agent", "claude", { kind: "session", id: "s-other" }))
    const { dependencies, stdout } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(otherSession)),
      closeBacklogItem: vi.fn().mockResolvedValue(writeOf(createBacklogItem("item-1", { status: "closed" }))),
    })

    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "n", "--actor", "agent", "--session", "s-8f2c", "--agent", "claude"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("Note: held by agent:claude (was in-progress).")
  })

  it("names a human holder", async () => {
    const humanHeld = itemBefore("in-review", createBacklogResponsible("human", "local"))
    const { dependencies, stdout } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(humanHeld)),
      closeBacklogItem: vi.fn().mockResolvedValue(writeOf(createBacklogItem("item-1", { status: "closed" }))),
    })

    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "n", "--actor", "agent", "--session", "s-8f2c", "--agent", "claude"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("Note: held by human:local (was in-review).")
  })

  it("fails and writes nothing when the item cannot be read before the write", async () => {
    const { dependencies, api } = createDependencies({
      getBacklogItem: vi.fn().mockRejectedValue(new Error("boom")),
      closeBacklogItem: vi.fn(),
    })

    expect(await runCli(backlog("item", "close", "item-1", "--outcome", "done", "--note", "n"), dependencies)).not.toBe(0)
    expect(api.closeBacklogItem).not.toHaveBeenCalled()
  })
})

describe("holder note after item set-status", () => {
  it("prints the same note and still sets the status", async () => {
    const { dependencies, api, stdout } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(codexHolding("in-progress"))),
      setBacklogItemStatus: vi.fn().mockResolvedValue(writeOf(createBacklogItem("item-1", { status: "in-review" }))),
    })

    expect(await runCli(backlog("item", "set-status", "item-1", "--status", "in-review"), dependencies)).toBe(0)
    expect(api.setBacklogItemStatus).toHaveBeenCalledWith(expect.objectContaining({ itemId: "item-1", status: "in-review" }))
    expect(stdout.join("")).toContain(HUMAN_NOTE_HOLDER)
  })

  it("prints no note for an item in another state, and with --json adds the notice field only when there is one", async () => {
    const quiet = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(codexHolding("todo"))),
      setBacklogItemStatus: vi.fn().mockResolvedValue(writeOf(createBacklogItem("item-1", { status: "ready" }))),
    })
    expect(await runCli(backlog("item", "set-status", "item-1", "--status", "ready", "--json"), quiet.dependencies)).toBe(0)
    expect(JSON.parse(quiet.stdout.join(""))).not.toHaveProperty("notice")

    const noisy = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue(createBacklogItemDetail(codexHolding("in-progress"))),
      setBacklogItemStatus: vi.fn().mockResolvedValue(writeOf(createBacklogItem("item-1", { status: "blocked" }))),
    })
    expect(await runCli(backlog("item", "set-status", "item-1", "--status", "blocked", "--reason", "waiting", "--json"), noisy.dependencies)).toBe(0)
    expect(JSON.parse(noisy.stdout.join(""))).toMatchObject({ notice: HUMAN_NOTE_HOLDER })
  })
})
