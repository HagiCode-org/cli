import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import type { BacklogMilestoneDto, BacklogMilestoneWriteDto } from "../../src/runtime/backlogMapping"
import { createDependencies } from "./testHelpers"

/** `hagi backlog milestone update <id>` with --title, --goal, --scope, --acceptance, --priority, --target-date, --clear-target-date, --revision. */

const backlog = (...args: string[]) => ["node", "hagi", "backlog", ...args]

function milestone(overrides: Partial<BacklogMilestoneDto> = {}): BacklogMilestoneDto {
  return {
    id: "ms-1",
    title: "Voice input",
    goal: "Dictate into any field",
    scopeNote: "Desktop only",
    acceptance: "Dictation works on Windows",
    priority: "p1",
    status: "active",
    createdBy: null,
    createdAt: null,
    updatedAt: null,
    archived: false,
    archivedAt: null,
    revision: 3,
    targetDate: null,
    total: 0,
    done: 0,
    overdue: false,
    daysLeft: null,
    ...overrides,
  }
}

function writeOf(value: BacklogMilestoneDto): BacklogMilestoneWriteDto {
  return { succeeded: true, conflict: null, milestone: value }
}

describe("hagi backlog milestone update", () => {
  it("sends only the fields given, with the revision read from the flag", async () => {
    const updated = milestone({ title: "Voice input v2", revision: 4 })
    const { dependencies, api, stdout } = createDependencies({
      updateBacklogMilestone: vi.fn().mockResolvedValue(writeOf(updated)),
    })

    expect(await runCli(backlog("milestone", "update", "ms-1", "--title", "Voice input v2", "--revision", "3", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogMilestone).toHaveBeenCalledWith({
      actor: { kind: "human", id: "local", session: null },
      milestoneId: "ms-1",
      expectedRevision: 3,
      title: "Voice input v2",
      goal: undefined,
      scopeNote: undefined,
      acceptance: undefined,
      priority: undefined,
      reason: null,
    })
    expect(stdout.join("")).toContain("Updated the milestone.")
    expect(stdout.join("")).toContain("Revision")
  })

  it("maps --scope to the scope note and --priority to the priority, and passes --reason on", async () => {
    const { dependencies, api } = createDependencies({
      updateBacklogMilestone: vi.fn().mockResolvedValue(writeOf(milestone({ priority: "p0" }))),
    })

    expect(
      await runCli(backlog("milestone", "update", "ms-1", "--scope", "Desktop and web", "--priority", "p0", "--revision", "3", "--reason", "owner re-prioritised", "--actor", "human"), dependencies),
    ).toBe(0)
    expect(api.updateBacklogMilestone).toHaveBeenCalledWith(
      expect.objectContaining({
        scopeNote: "Desktop and web",
        priority: "p0",
        reason: "owner re-prioritised",
      }),
    )
  })

  it("lets an empty --goal clear the stored goal, and leaves the goal alone when the flag is absent", async () => {
    const { dependencies, api } = createDependencies({
      updateBacklogMilestone: vi.fn().mockResolvedValue(writeOf(milestone({ goal: "" }))),
    })

    expect(await runCli(backlog("milestone", "update", "ms-1", "--goal", "", "--revision", "3", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogMilestone).toHaveBeenLastCalledWith(expect.objectContaining({ goal: "" }))

    expect(await runCli(backlog("milestone", "update", "ms-1", "--title", "T", "--revision", "3", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogMilestone).toHaveBeenLastCalledWith(expect.objectContaining({ goal: undefined }))
  })

  it("reads the current revision when --revision is not given", async () => {
    const { dependencies, api } = createDependencies({
      listBacklogMilestones: vi.fn().mockResolvedValue([milestone({ revision: 7 })]),
      updateBacklogMilestone: vi.fn().mockResolvedValue(writeOf(milestone({ revision: 8 }))),
    })

    expect(await runCli(backlog("milestone", "update", "ms-1", "--acceptance", "Works", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogMilestone).toHaveBeenCalledWith(expect.objectContaining({ expectedRevision: 7, acceptance: "Works" }))
  })

  it("prints the stored milestone as JSON with --json", async () => {
    const stored = writeOf(milestone({ title: "Renamed" }))
    const { dependencies, stdout } = createDependencies({
      updateBacklogMilestone: vi.fn().mockResolvedValue(stored),
    })

    expect(await runCli(backlog("milestone", "update", "ms-1", "--title", "Renamed", "--revision", "3", "--actor", "human", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(stored)
  })

  it("refuses a call with nothing to change, before any read or write", async () => {
    const { dependencies, api, stderr } = createDependencies({ updateBacklogMilestone: vi.fn() })

    expect(await runCli(backlog("milestone", "update", "ms-1", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("Nothing to update")
    expect(api.updateBacklogMilestone).not.toHaveBeenCalled()
  })

  it("refuses a priority outside the fixed list, and a blank title", async () => {
    const { dependencies, api } = createDependencies({ updateBacklogMilestone: vi.fn() })

    expect(await runCli(backlog("milestone", "update", "ms-1", "--priority", "urgent", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(backlog("milestone", "update", "ms-1", "--title", "   ", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.updateBacklogMilestone).not.toHaveBeenCalled()
  })

  it("reports a refused write with the stored version and exits non-zero", async () => {
    const refused: BacklogMilestoneWriteDto = {
      succeeded: false,
      conflict: "stale",
      milestone: milestone({ revision: 5, title: "Someone else renamed it" }),
    }
    const { dependencies, stderr } = createDependencies({
      updateBacklogMilestone: vi.fn().mockResolvedValue(refused),
    })

    expect(await runCli(backlog("milestone", "update", "ms-1", "--title", "Mine", "--revision", "3", "--actor", "human"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stderr.join("")).toContain("the stored revision is 5, you sent 3")
    expect(stderr.join("")).toContain("Title: Someone else renamed it")
    expect(stderr.join("")).toContain("Nothing was changed")
  })

  it("shows help for update with the documented options", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(backlog("milestone", "update", "--help"), dependencies)).toBe(0)
    const text = stdout.join("")
    for (const option of ["--title", "--goal", "--scope", "--acceptance", "--priority", "--revision", "--reason", "--json"]) {
      expect(text, option).toContain(option)
    }
  })

  it("sets the target date with --target-date, and clears it with --clear-target-date", async () => {
    const { dependencies, api, stdout } = createDependencies({
      updateBacklogMilestone: vi.fn().mockResolvedValue(writeOf(milestone({ targetDate: "2026-12-31", daysLeft: 16, revision: 4 }))),
    })

    expect(await runCli(backlog("milestone", "update", "ms-1", "--target-date", "2026-12-31", "--revision", "3", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogMilestone).toHaveBeenLastCalledWith(expect.objectContaining({ targetDate: "2026-12-31" }))
    expect(stdout.join("")).toMatch(/Target date\s+2026-12-31, 16 days left/)

    expect(await runCli(backlog("milestone", "update", "ms-1", "--clear-target-date", "--revision", "4", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogMilestone).toHaveBeenLastCalledWith(expect.objectContaining({ targetDate: null }))
  })

  it("refuses a malformed --target-date, and the two flags together, before any call", async () => {
    const { dependencies, api, stderr } = createDependencies({ updateBacklogMilestone: vi.fn() })

    expect(await runCli(backlog("milestone", "update", "ms-1", "--target-date", "soon", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("--target-date must be a date as yyyy-MM-dd.")

    expect(await runCli(backlog("milestone", "update", "ms-1", "--target-date", "2026-12-31", "--clear-target-date", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("--target-date and --clear-target-date cannot be used together.")
    expect(api.updateBacklogMilestone).not.toHaveBeenCalled()
  })
})

describe("hagi backlog milestone create", () => {
  it("sends the target date with the new milestone", async () => {
    const { dependencies, api, stdout } = createDependencies({
      createBacklogMilestone: vi.fn().mockResolvedValue(writeOf(milestone({ targetDate: "2026-12-31", daysLeft: 16, revision: 1 }))),
    })

    expect(await runCli(backlog("milestone", "create", "--title", "Voice input", "--priority", "p1", "--target-date", "2026-12-31", "--actor", "human"), dependencies)).toBe(0)
    expect(api.createBacklogMilestone).toHaveBeenCalledWith(expect.objectContaining({ title: "Voice input", priority: "p1", targetDate: "2026-12-31" }))
    expect(stdout.join("")).toContain("Created a milestone.")
  })

  it("sends no target date when none is given", async () => {
    const { dependencies, api } = createDependencies({
      createBacklogMilestone: vi.fn().mockResolvedValue(writeOf(milestone({ revision: 1 }))),
    })

    expect(await runCli(backlog("milestone", "create", "--title", "Voice input", "--priority", "p1", "--actor", "human"), dependencies)).toBe(0)
    expect(api.createBacklogMilestone).toHaveBeenCalledWith(expect.objectContaining({ targetDate: null }))
  })
})
