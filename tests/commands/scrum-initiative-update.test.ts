import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import type { ScrumInitiativeDto, ScrumInitiativeWriteDto } from "../../src/runtime/scrumMapping"
import { createDependencies } from "./testHelpers"

/** goal.md section 13 (C5): `hagi scrum initiative update <id>` with --title, --goal, --scope, --acceptance, --priority, --revision. */

const scrum = (...args: string[]) => ["node", "hagi", "scrum", ...args]

function initiative(overrides: Partial<ScrumInitiativeDto> = {}): ScrumInitiativeDto {
  return {
    id: "ini-1",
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
    ...overrides,
  }
}

function writeOf(value: ScrumInitiativeDto): ScrumInitiativeWriteDto {
  return { succeeded: true, conflict: null, initiative: value }
}

describe("hagi scrum initiative update", () => {
  it("sends only the fields given, with the revision read from the flag", async () => {
    const updated = initiative({ title: "Voice input v2", revision: 4 })
    const { dependencies, api, stdout } = createDependencies({
      updateScrumInitiative: vi.fn().mockResolvedValue(writeOf(updated)),
    })

    expect(await runCli(scrum("initiative", "update", "ini-1", "--title", "Voice input v2", "--revision", "3", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateScrumInitiative).toHaveBeenCalledWith({
      actor: { kind: "human", id: "local", session: null },
      initiativeId: "ini-1",
      expectedRevision: 3,
      title: "Voice input v2",
      goal: undefined,
      scopeNote: undefined,
      acceptance: undefined,
      priority: undefined,
      reason: null,
    })
    expect(stdout.join("")).toContain("Updated the initiative.")
    expect(stdout.join("")).toContain("Revision")
  })

  it("maps --scope to the scope note and --priority to the priority, and passes --reason on", async () => {
    const { dependencies, api } = createDependencies({
      updateScrumInitiative: vi.fn().mockResolvedValue(writeOf(initiative({ priority: "p0" }))),
    })

    expect(
      await runCli(scrum("initiative", "update", "ini-1", "--scope", "Desktop and web", "--priority", "p0", "--revision", "3", "--reason", "owner re-prioritised", "--actor", "human"), dependencies),
    ).toBe(0)
    expect(api.updateScrumInitiative).toHaveBeenCalledWith(
      expect.objectContaining({
        scopeNote: "Desktop and web",
        priority: "p0",
        reason: "owner re-prioritised",
      }),
    )
  })

  it("lets an empty --goal clear the stored goal, and leaves the goal alone when the flag is absent", async () => {
    const { dependencies, api } = createDependencies({
      updateScrumInitiative: vi.fn().mockResolvedValue(writeOf(initiative({ goal: "" }))),
    })

    expect(await runCli(scrum("initiative", "update", "ini-1", "--goal", "", "--revision", "3", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateScrumInitiative).toHaveBeenLastCalledWith(expect.objectContaining({ goal: "" }))

    expect(await runCli(scrum("initiative", "update", "ini-1", "--title", "T", "--revision", "3", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateScrumInitiative).toHaveBeenLastCalledWith(expect.objectContaining({ goal: undefined }))
  })

  it("reads the current revision when --revision is not given", async () => {
    const { dependencies, api } = createDependencies({
      listScrumInitiatives: vi.fn().mockResolvedValue([initiative({ revision: 7 })]),
      updateScrumInitiative: vi.fn().mockResolvedValue(writeOf(initiative({ revision: 8 }))),
    })

    expect(await runCli(scrum("initiative", "update", "ini-1", "--acceptance", "Works", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateScrumInitiative).toHaveBeenCalledWith(expect.objectContaining({ expectedRevision: 7, acceptance: "Works" }))
  })

  it("prints the stored initiative as JSON with --json", async () => {
    const stored = writeOf(initiative({ title: "Renamed" }))
    const { dependencies, stdout } = createDependencies({
      updateScrumInitiative: vi.fn().mockResolvedValue(stored),
    })

    expect(await runCli(scrum("initiative", "update", "ini-1", "--title", "Renamed", "--revision", "3", "--actor", "human", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(stored)
  })

  it("refuses a call with nothing to change, before any read or write", async () => {
    const { dependencies, api, stderr } = createDependencies({ updateScrumInitiative: vi.fn() })

    expect(await runCli(scrum("initiative", "update", "ini-1", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("Nothing to update")
    expect(api.updateScrumInitiative).not.toHaveBeenCalled()
  })

  it("refuses a priority outside the fixed list, and a blank title", async () => {
    const { dependencies, api } = createDependencies({ updateScrumInitiative: vi.fn() })

    expect(await runCli(scrum("initiative", "update", "ini-1", "--priority", "urgent", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(scrum("initiative", "update", "ini-1", "--title", "   ", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.updateScrumInitiative).not.toHaveBeenCalled()
  })

  it("reports a refused write with the stored version and exits non-zero", async () => {
    const refused: ScrumInitiativeWriteDto = {
      succeeded: false,
      conflict: "stale",
      initiative: initiative({ revision: 5, title: "Someone else renamed it" }),
    }
    const { dependencies, stderr } = createDependencies({
      updateScrumInitiative: vi.fn().mockResolvedValue(refused),
    })

    expect(await runCli(scrum("initiative", "update", "ini-1", "--title", "Mine", "--revision", "3", "--actor", "human"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stderr.join("")).toContain("the stored revision is 5, you sent 3")
    expect(stderr.join("")).toContain("Title: Someone else renamed it")
    expect(stderr.join("")).toContain("Nothing was changed")
  })

  it("shows help for update with the documented options", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(scrum("initiative", "update", "--help"), dependencies)).toBe(0)
    const text = stdout.join("")
    for (const option of ["--title", "--goal", "--scope", "--acceptance", "--priority", "--revision", "--reason", "--json"]) {
      expect(text, option).toContain(option)
    }
  })
})
