import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import type { ScrumSettingsDto, ScrumSettingsWriteDto } from "../../src/runtime/scrumMapping"
import { createDependencies } from "./testHelpers"

/** goal.md section 13 (C5): `hagi scrum settings show` and `settings update` (sprint length, definition of done, revision). */

const scrum = (...args: string[]) => ["node", "hagi", "scrum", ...args]

function settings(overrides: Partial<ScrumSettingsDto> = {}): ScrumSettingsDto {
  return {
    sprintLengthDays: 7,
    defaultDefinitionOfDone: "Tests pass and the change is reviewed",
    revision: 2,
    updatedAt: "2026-11-30T09:00:00Z",
    ...overrides,
  }
}

function writeOf(value: ScrumSettingsDto): ScrumSettingsWriteDto {
  return { succeeded: true, conflict: null, settings: value }
}

describe("hagi scrum settings show", () => {
  it("prints the settings and their revision", async () => {
    const { dependencies, api, stdout } = createDependencies({
      getScrumSettings: vi.fn().mockResolvedValue(settings()),
    })

    expect(await runCli(scrum("settings", "show"), dependencies)).toBe(0)
    expect(api.getScrumSettings).toHaveBeenCalledTimes(1)
    const text = stdout.join("")
    expect(text).toContain("Sprint length")
    expect(text).toContain("7 days")
    expect(text).toContain("Tests pass and the change is reviewed")
    expect(text).toContain("Revision")
  })

  it('shows "none" for an empty definition of done and the singular for a one-day sprint', async () => {
    const { dependencies, stdout } = createDependencies({
      getScrumSettings: vi.fn().mockResolvedValue(
        settings({
          sprintLengthDays: 1,
          defaultDefinitionOfDone: "",
          revision: 0,
          updatedAt: null,
        }),
      ),
    })

    expect(await runCli(scrum("settings", "show"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("1 day")
    expect(stdout.join("")).toContain("none")
  })

  it("prints the settings as JSON with --json, unchanged", async () => {
    const value = settings()
    const { dependencies, stdout } = createDependencies({
      getScrumSettings: vi.fn().mockResolvedValue(value),
    })

    expect(await runCli(scrum("settings", "show", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(value)
  })
})

describe("hagi scrum settings update", () => {
  it("sends the sprint length with the revision read from the flag", async () => {
    const { dependencies, api, stdout } = createDependencies({
      updateScrumSettings: vi.fn().mockResolvedValue(writeOf(settings({ sprintLengthDays: 14, revision: 3 }))),
    })

    expect(await runCli(scrum("settings", "update", "--sprint-length-days", "14", "--revision", "2", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateScrumSettings).toHaveBeenCalledWith({
      actor: { kind: "human", id: "local", session: null },
      expectedRevision: 2,
      sprintLengthDays: 14,
      defaultDefinitionOfDone: undefined,
      reason: null,
    })
    expect(stdout.join("")).toContain("Updated the Scrum settings.")
  })

  it("sends the definition of done, and an empty one clears it", async () => {
    const { dependencies, api } = createDependencies({
      updateScrumSettings: vi.fn().mockResolvedValue(writeOf(settings({ defaultDefinitionOfDone: "", revision: 3 }))),
    })

    expect(await runCli(scrum("settings", "update", "--definition-of-done", "", "--revision", "2", "--actor", "human", "--reason", "no longer used"), dependencies)).toBe(0)
    expect(api.updateScrumSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultDefinitionOfDone: "",
        sprintLengthDays: undefined,
        reason: "no longer used",
      }),
    )
  })

  it("reads the revision first when --revision is not given; a missing file reads as revision 0", async () => {
    const { dependencies, api } = createDependencies({
      getScrumSettings: vi.fn().mockResolvedValue(settings({ revision: 0, updatedAt: null })),
      updateScrumSettings: vi.fn().mockResolvedValue(writeOf(settings({ revision: 1 }))),
    })

    expect(await runCli(scrum("settings", "update", "--sprint-length-days", "10", "--actor", "human"), dependencies)).toBe(0)
    expect(api.getScrumSettings).toHaveBeenCalledTimes(1)
    expect(api.updateScrumSettings).toHaveBeenCalledWith(expect.objectContaining({ expectedRevision: 0, sprintLengthDays: 10 }))
  })

  it("refuses a sprint length outside 1 to 365, or not a whole number, before any call", async () => {
    const { dependencies, api } = createDependencies({ updateScrumSettings: vi.fn() })

    for (const bad of ["0", "366", "2.5", "ten", "-3"]) {
      expect(await runCli(scrum("settings", "update", "--sprint-length-days", bad, "--actor", "human"), dependencies), bad).toBe(EXIT_CODES.USAGE)
    }
    expect(api.updateScrumSettings).not.toHaveBeenCalled()
  })

  it("refuses a call with nothing to change", async () => {
    const { dependencies, api, stderr } = createDependencies({ updateScrumSettings: vi.fn() })

    expect(await runCli(scrum("settings", "update", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("Nothing to update")
    expect(api.updateScrumSettings).not.toHaveBeenCalled()
  })

  it("reports a refused write with the stored version and exits non-zero", async () => {
    const refused: ScrumSettingsWriteDto = {
      succeeded: false,
      conflict: "stale",
      settings: settings({ revision: 4 }),
    }
    const { dependencies, stderr } = createDependencies({
      updateScrumSettings: vi.fn().mockResolvedValue(refused),
    })

    expect(await runCli(scrum("settings", "update", "--sprint-length-days", "5", "--revision", "2", "--actor", "human"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stderr.join("")).toContain("the stored revision is 4, you sent 2")
    expect(stderr.join("")).toContain("Nothing was changed")
  })

  it("has no delete verb under settings", async () => {
    const { dependencies } = createDependencies()

    expect(await runCli(scrum("settings", "--help"), dependencies)).toBe(0)
    expect(await runCli(scrum("settings", "delete"), dependencies)).not.toBe(0)
  })
})
