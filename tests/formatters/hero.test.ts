import { describe, expect, it } from "vite-plus/test"
import {
  formatHeroDetailHuman,
  formatHeroEquipmentHuman,
  formatHeroSkillChangesHuman,
  formatHeroSkillsHuman,
  formatHeroSummaryHuman,
  toHeroDetailView,
  toHeroEquipmentItems,
} from "../../src/formatters/hero"
import { createHeroEquipmentCatalog, createHeroRecord } from "../commands/testHelpers"

describe("hero formatters", () => {
  it("sorts the Hero own skill states by slug in the detail view", () => {
    const view = toHeroDetailView(createHeroRecord("hero-1", "Coder"))
    expect(view.skills).toEqual([
      { slug: "humanizer", state: "disabled" },
      { slug: "impeccable", state: "enabled" },
    ])
    expect(formatHeroDetailHuman(view)).toContain("    humanizer  disabled")
  })

  it("says a Hero with no skill state follows the global state", () => {
    const view = toHeroDetailView(createHeroRecord("hero-1", "Coder", { configuration: { builtInSkills: {} } }))
    expect(formatHeroDetailHuman(view)).toContain("none set (every skill follows its global state)")
  })

  it("shows the Skill kit line in hero detail", () => {
    const bound = toHeroDetailView(createHeroRecord("hero-1", "Coder", { configuration: { skillKitId: "kit-1" } }))
    expect(bound.skillKitId).toBe("kit-1")
    expect(formatHeroDetailHuman(bound)).toContain("  Skill kit:  kit-1")

    const unbound = toHeroDetailView(createHeroRecord("hero-1", "Coder"))
    expect(unbound.skillKitId).toBeNull()
    expect(formatHeroDetailHuman(unbound)).toContain("  Skill kit:  -")
  })

  it("lists every bound Skill Kit in order", () => {
    const multi = toHeroDetailView(createHeroRecord("hero-1", "Coder", { configuration: { skillKitId: "kit-2", skillKitIds: ["kit-2", "kit-1"] } }))
    expect(multi.skillKitId).toBe("kit-2")
    expect(multi.skillKitIds).toEqual(["kit-2", "kit-1"])
    expect(formatHeroDetailHuman(multi)).toContain("  Skill kits: kit-2, kit-1")
  })

  it("marks disabled and built-in heroes in the full list", () => {
    const output = formatHeroSummaryHuman([
      {
        heroId: "hero-1",
        name: "Coder",
        executorType: "ClaudeCodeCli",
        isEnabled: true,
        isBuiltIn: false,
        isReadOnly: false,
      },
      {
        heroId: "hero-2",
        name: "Dormant",
        executorType: "CodexCli",
        isEnabled: false,
        isBuiltIn: true,
        isReadOnly: true,
      },
    ])
    expect(output).toBe("Coder  hero-1  ClaudeCodeCli  enabled\nDormant  hero-2  CodexCli  disabled, built-in, read-only\n")
  })

  it("shows each model under its AgentCLI and marks a disabled AgentCLI", () => {
    const output = formatHeroEquipmentHuman(toHeroEquipmentItems(createHeroEquipmentCatalog()))
    expect(output).toContain("--cli claude-code  Claude Code  executor ClaudeCodeCli\n    --model sonnet  Sonnet\n")
    expect(output).toContain("--cli codex  Codex  executor CodexCli  (disabled)  (CLI not installed)")
  })

  it("aligns the skill table and marks a slug the catalog no longer ships", () => {
    const output = formatHeroSkillsHuman({ heroId: "hero-1", name: "Coder" }, [
      {
        slug: "a",
        name: "A",
        source: "built-in",
        globalState: "enabled",
        heroState: "inherit",
        effectiveState: "enabled",
        inCatalog: true,
      },
      {
        slug: "retired",
        name: "R",
        source: "skill-base",
        globalState: "disabled",
        heroState: "enabled",
        effectiveState: "enabled",
        inCatalog: false,
      },
    ])
    const lines = output.trimEnd().split("\n")
    expect(lines[1].indexOf("GLOBAL")).toBe(lines[2].indexOf("enabled"))
    expect(lines[3]).toContain("skill-base (not in catalog)")
  })

  it("reports an empty change list plainly", () => {
    expect(formatHeroSkillChangesHuman({ name: "Coder" }, [])).toBe("No skill of Coder changed.\n")
  })
})
