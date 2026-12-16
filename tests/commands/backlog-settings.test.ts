import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import type { BacklogSettingsDto, BacklogSettingsWriteDto } from "../../src/runtime/backlogMapping"
import { createDependencies } from "./testHelpers"

/** `hagi backlog settings show` and `settings update` (due-soon window, definition of done, revision). */

const backlog = (...args: string[]) => ["node", "hagi", "backlog", ...args]

function settings(overrides: Partial<BacklogSettingsDto> = {}): BacklogSettingsDto {
  return {
    dueSoonDays: 7,
    defaultDefinitionOfDone: "Tests pass and the change is reviewed",
    revision: 2,
    updatedAt: "2026-11-30T09:00:00Z",
    ...overrides,
  }
}

function writeOf(value: BacklogSettingsDto): BacklogSettingsWriteDto {
  return { succeeded: true, conflict: null, settings: value }
}

describe("hagi backlog settings show", () => {
  it("prints the settings and their revision", async () => {
    const { dependencies, api, stdout } = createDependencies({
      getBacklogSettings: vi.fn().mockResolvedValue(settings()),
    })

    expect(await runCli(backlog("settings", "show"), dependencies)).toBe(0)
    expect(api.getBacklogSettings).toHaveBeenCalledTimes(1)
    const text = stdout.join("")
    expect(text).toContain("Due soon window")
    expect(text).toContain("7 days")
    expect(text).toContain("Tests pass and the change is reviewed")
    expect(text).toContain("Revision")
  })

  it('shows "none" for an empty definition of done and the singular for a one-day window', async () => {
    const { dependencies, stdout } = createDependencies({
      getBacklogSettings: vi.fn().mockResolvedValue(
        settings({
          dueSoonDays: 1,
          defaultDefinitionOfDone: "",
          revision: 0,
          updatedAt: null,
        }),
      ),
    })

    expect(await runCli(backlog("settings", "show"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("1 day")
    expect(stdout.join("")).toContain("none")
  })

  it("prints the settings as JSON with --json, unchanged", async () => {
    const value = settings()
    const { dependencies, stdout } = createDependencies({
      getBacklogSettings: vi.fn().mockResolvedValue(value),
    })

    expect(await runCli(backlog("settings", "show", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(value)
  })
})

describe("hagi backlog settings update", () => {
  it("sends the due-soon window with the revision read from the flag", async () => {
    const { dependencies, api, stdout } = createDependencies({
      updateBacklogSettings: vi.fn().mockResolvedValue(writeOf(settings({ dueSoonDays: 14, revision: 3 }))),
    })

    expect(await runCli(backlog("settings", "update", "--due-soon-days", "14", "--revision", "2", "--actor", "human"), dependencies)).toBe(0)
    expect(api.updateBacklogSettings).toHaveBeenCalledWith({
      actor: { kind: "human", id: "local", session: null },
      expectedRevision: 2,
      dueSoonDays: 14,
      defaultDefinitionOfDone: undefined,
      reason: null,
    })
    expect(stdout.join("")).toContain("Updated the Backlog settings.")
  })

  it("sends the definition of done, and an empty one clears it", async () => {
    const { dependencies, api } = createDependencies({
      updateBacklogSettings: vi.fn().mockResolvedValue(writeOf(settings({ defaultDefinitionOfDone: "", revision: 3 }))),
    })

    expect(await runCli(backlog("settings", "update", "--definition-of-done", "", "--revision", "2", "--actor", "human", "--reason", "no longer used"), dependencies)).toBe(0)
    expect(api.updateBacklogSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultDefinitionOfDone: "",
        dueSoonDays: undefined,
        reason: "no longer used",
      }),
    )
  })

  it("reads the revision first when --revision is not given; a missing file reads as revision 0", async () => {
    const { dependencies, api } = createDependencies({
      getBacklogSettings: vi.fn().mockResolvedValue(settings({ revision: 0, updatedAt: null })),
      updateBacklogSettings: vi.fn().mockResolvedValue(writeOf(settings({ revision: 1 }))),
    })

    expect(await runCli(backlog("settings", "update", "--due-soon-days", "10", "--actor", "human"), dependencies)).toBe(0)
    expect(api.getBacklogSettings).toHaveBeenCalledTimes(1)
    expect(api.updateBacklogSettings).toHaveBeenCalledWith(expect.objectContaining({ expectedRevision: 0, dueSoonDays: 10 }))
  })

  it("refuses a due-soon window outside 1 to 365, or not a whole number, before any call", async () => {
    const { dependencies, api } = createDependencies({ updateBacklogSettings: vi.fn() })

    for (const bad of ["0", "366", "2.5", "ten", "-3"]) {
      expect(await runCli(backlog("settings", "update", "--due-soon-days", bad, "--actor", "human"), dependencies), bad).toBe(EXIT_CODES.USAGE)
    }
    expect(api.updateBacklogSettings).not.toHaveBeenCalled()
  })

  it("refuses a call with nothing to change", async () => {
    const { dependencies, api, stderr } = createDependencies({ updateBacklogSettings: vi.fn() })

    expect(await runCli(backlog("settings", "update", "--actor", "human"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(stderr.join("")).toContain("Nothing to update")
    expect(api.updateBacklogSettings).not.toHaveBeenCalled()
  })

  it("reports a refused write with the stored version and exits non-zero", async () => {
    const refused: BacklogSettingsWriteDto = {
      succeeded: false,
      conflict: "stale",
      settings: settings({ revision: 4 }),
    }
    const { dependencies, stderr } = createDependencies({
      updateBacklogSettings: vi.fn().mockResolvedValue(refused),
    })

    expect(await runCli(backlog("settings", "update", "--due-soon-days", "5", "--revision", "2", "--actor", "human"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stderr.join("")).toContain("the stored revision is 4, you sent 2")
    expect(stderr.join("")).toContain("Nothing was changed")
  })

  it("has no delete verb under settings", async () => {
    const { dependencies } = createDependencies()

    expect(await runCli(backlog("settings", "--help"), dependencies)).toBe(0)
    expect(await runCli(backlog("settings", "delete"), dependencies)).not.toBe(0)
  })
})
