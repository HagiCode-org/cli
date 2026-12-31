import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { createDependencies, createHeroRecord } from "./testHelpers"

const GUID = "3F2A1B4C-0000-4000-8000-00000000C0DE"

const antigravityHero = (additionalSettings: Record<string, string | null> = { model: "gemini" }) =>
  createHeroRecord("hero-1", "Scout", {
    executorType: "AntigravityCli",
    configuration: { builtInSkills: {}, skillKitIds: [], additionalSettings },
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
