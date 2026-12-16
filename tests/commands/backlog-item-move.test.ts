import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import type { BacklogItemWriteDto } from "../../src/runtime/backlogMapping"
import { createDependencies } from "./testHelpers"
import { createBacklogItem } from "./backlogTestHelpers"

/** `hagi backlog item update <id> --milestone <id|none>` moves an item into or out of a milestone; `--due` and `--clear-due` set the due date. */

const backlog = (...args: string[]) => ["node", "hagi", "backlog", ...args]

function itemWrite(milestoneId: string | null, revision = 4, dueDate: string | null = null): BacklogItemWriteDto {
  return {
    succeeded: true,
    conflict: null,
    item: createBacklogItem("item-1", { milestoneId, revision, dueDate }),
  }
}

describe("hagi backlog item update --milestone", () => {
  it("moves the item into the named milestone, with the revision given", async () => {
    const { dependencies, api, stdout } = createDependencies({
      updateBacklogItem: vi.fn().mockResolvedValue(itemWrite("ms-2")),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--milestone", "ms-2", "--revision", "3", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogItem).toHaveBeenCalledWith({
      actor: { kind: "human", id: "local", session: null },
      itemId: "item-1",
      expectedRevision: 3,
      title: undefined,
      description: undefined,
      acceptance: undefined,
      repos: undefined,
      severity: undefined,
      milestoneId: "ms-2",
      unsetMilestone: false,
      dueDate: undefined,
      reason: null,
    })
    expect(stdout.join("")).toContain("Updated item.")
  })

  it("takes the item out of its milestone with --milestone none", async () => {
    const { dependencies, api } = createDependencies({
      updateBacklogItem: vi.fn().mockResolvedValue(itemWrite(null)),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--milestone", "none", "--revision", "3", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogItem).toHaveBeenCalledWith(expect.objectContaining({ milestoneId: undefined, unsetMilestone: true }))
  })

  it("can move the item together with other fields in one write", async () => {
    const { dependencies, api } = createDependencies({
      updateBacklogItem: vi.fn().mockResolvedValue(itemWrite("ms-3")),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--title", "Renamed", "--milestone", "ms-3", "--revision", "3", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogItem).toHaveBeenCalledWith(expect.objectContaining({ title: "Renamed", milestoneId: "ms-3", unsetMilestone: false }))
  })

  it("reads the current revision when --revision is not given", async () => {
    const { dependencies, api } = createDependencies({
      getBacklogItem: vi.fn().mockResolvedValue({
        item: createBacklogItem("item-1", { revision: 9 }),
        viaState: null,
        orphaned: false,
      }),
      updateBacklogItem: vi.fn().mockResolvedValue(itemWrite("ms-2", 10)),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--milestone", "ms-2", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogItem).toHaveBeenCalledWith(expect.objectContaining({ expectedRevision: 9 }))
  })

  it("refuses an empty --milestone value before any call", async () => {
    const { dependencies, api, stderr } = createDependencies({ updateBacklogItem: vi.fn() })

    expect(await runCli(backlog("item", "update", "item-1", "--milestone", "  ", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("--milestone is required.")
    expect(api.updateBacklogItem).not.toHaveBeenCalled()
  })

  it("keeps the refusal of an unknown or archived milestone: the backend message is shown and nothing changed", async () => {
    const { dependencies, stderr } = createDependencies({
      updateBacklogItem: vi.fn().mockResolvedValue({ succeeded: false, conflict: "missing", item: null }),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--milestone", "ms-gone", "--revision", "3", "--actor", "human"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stderr.join("")).toContain("Nothing was changed")
  })

  it("documents --milestone in the help of item update", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(backlog("item", "update", "--help"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("--milestone <id|none>")
  })

  it("sets the due date with --due, and clears it with --clear-due", async () => {
    const { dependencies, api, stdout } = createDependencies({
      updateBacklogItem: vi.fn().mockResolvedValue(itemWrite("ms-2", 4, "2026-12-24")),
    })

    expect(await runCli(backlog("item", "update", "item-1", "--due", "2026-12-24", "--revision", "3", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogItem).toHaveBeenLastCalledWith(expect.objectContaining({ dueDate: "2026-12-24", milestoneId: undefined, unsetMilestone: false }))
    expect(stdout.join("")).toMatch(/Due\s+2026-12-24/)

    expect(await runCli(backlog("item", "update", "item-1", "--clear-due", "--revision", "4", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogItem).toHaveBeenLastCalledWith(expect.objectContaining({ dueDate: null }))
  })

  it("refuses a malformed --due, and --due with --clear-due, before any call", async () => {
    const { dependencies, api, stderr } = createDependencies({ updateBacklogItem: vi.fn() })

    expect(await runCli(backlog("item", "update", "item-1", "--due", "next week", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("--due must be a date as yyyy-MM-dd.")

    expect(await runCli(backlog("item", "update", "item-1", "--due", "2026-12-24", "--clear-due", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("--due and --clear-due cannot be used together.")
    expect(api.updateBacklogItem).not.toHaveBeenCalled()
  })

  it("documents --due and --clear-due in the help of item update", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(backlog("item", "update", "--help"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("--due <date>")
    expect(stdout.join("")).toContain("--clear-due")
  })
})
