import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { createDependencies, createHeroRecord } from "./testHelpers"

const GUID = "3F2A1B4C-0000-4000-8000-00000000C0DE"

const antigravityHero = (additionalSettings: Record<string, string | null> = { model: "gemini" }) =>
  createHeroRecord("hero-1", "Scout", {
    executorType: "AntigravityCli",
    configuration: { builtInSkills: {}, skillKitIds: [], additionalSettings },
  })

describe("hagi hero update --effort", () => {
  it("sets the effort of an Antigravity Hero and keeps the other provider settings", async () => {
    const made = createDependencies({ getHero: vi.fn().mockResolvedValue(antigravityHero()) })

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--effort", " high "], made.dependencies)).toBe(0)
    const [, body] = made.api.updateHero.mock.calls[0]
    expect(body.configuration.additionalSettings).toEqual({ model: "gemini", effort: "high" })
  })

  it("clears the effort with --clear-effort and leaves the other settings in place", async () => {
    const made = createDependencies({ getHero: vi.fn().mockResolvedValue(antigravityHero({ model: "gemini", effort: "high" })) })

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--clear-effort"], made.dependencies)).toBe(0)
    const [, body] = made.api.updateHero.mock.calls[0]
    expect(body.configuration.additionalSettings).toEqual({ model: "gemini" })
  })

  it("refuses an effort for a Hero that is not Antigravity, before any change", async () => {
    const made = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--effort", "high"], made.dependencies)).toBe(2)
    expect(made.stderr.join("")).toContain("Antigravity Heroes only")
    expect(made.api.updateHero).not.toHaveBeenCalled()
  })

  it("applies the effort to a Hero that is switched to Antigravity in the same call", async () => {
    const made = createDependencies({
      getHero: vi.fn().mockResolvedValue(createHeroRecord("hero-1", "Coder", { configuration: { builtInSkills: {}, additionalSettings: {} } })),
      listHeroEquipment: vi.fn().mockResolvedValue({
        agentClis: [{ id: "antigravity", name: "Antigravity", family: "antigravity", providerType: "AntigravityCli", isEnabled: true, isCliAvailable: true }],
        models: [],
      }),
    })

    const code = await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--cli", "antigravity", "--effort", "low"], made.dependencies)
    expect(code).toBe(0)
    const [, body] = made.api.updateHero.mock.calls[0]
    expect(body.executorType).toBe("AntigravityCli")
    expect(body.configuration.additionalSettings).toEqual({ effort: "low" })
  })

  it.each([
    ["both --effort and --clear-effort", ["--effort", "high", "--clear-effort"]],
    ["a blank --effort", ["--effort", "   "]],
  ])("refuses %s with a usage error and changes nothing", async (_label, args) => {
    const made = createDependencies({ getHero: vi.fn().mockResolvedValue(antigravityHero()) })

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, ...args], made.dependencies)).toBe(2)
    expect(made.api.updateHero).not.toHaveBeenCalled()
  })
})

describe("hagi hero get effort line", () => {
  it("shows the effort of an Antigravity Hero", async () => {
    const made = createDependencies({ getHero: vi.fn().mockResolvedValue(antigravityHero({ effort: "high" })) })

    expect(await runCli(["node", "hagi", "hero", "get", "--hero", GUID], made.dependencies)).toBe(0)
    expect(made.stdout.join("")).toContain("Effort:     high")
  })

  it("omits the effort line for other executors", async () => {
    const made = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "get", "--hero", GUID], made.dependencies)).toBe(0)
    expect(made.stdout.join("")).not.toContain("Effort:")
  })
})
