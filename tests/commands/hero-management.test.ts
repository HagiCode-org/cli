import { Code, ConnectError } from "@connectrpc/connect"
import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { createApiError, createDependencies, createHeroRecord, createSkillKit } from "./testHelpers"

const ALL_HEROES = [
  {
    id: "hero-1",
    name: "Coder",
    executorType: "ClaudeCodeCli",
    isEnabled: true,
    isBuiltIn: false,
    isReadOnly: false,
  },
  {
    id: "hero-2",
    name: "Dormant",
    executorType: "CodexCli",
    isEnabled: false,
    isBuiltIn: false,
    isReadOnly: false,
  },
  {
    id: "hero-3",
    name: "Builtin",
    executorType: "ClaudeCodeCli",
    isEnabled: true,
    isBuiltIn: true,
    isReadOnly: false,
  },
]

const GUID = "3F2A1B4C-0000-4000-8000-00000000C0DE"

describe("hero list --all", () => {
  it("lists every hero with its flags in json and keeps the default list unchanged", async () => {
    const created = createDependencies({ listHeroes: vi.fn().mockResolvedValue(ALL_HEROES) })

    expect(await runCli(["node", "hagi", "hero", "list", "--all", "--json"], created.dependencies)).toBe(0)
    expect(JSON.parse(created.stdout.join(""))).toEqual({
      heroes: [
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
          isBuiltIn: false,
          isReadOnly: false,
        },
        {
          heroId: "hero-3",
          name: "Builtin",
          executorType: "ClaudeCodeCli",
          isEnabled: true,
          isBuiltIn: true,
          isReadOnly: false,
        },
      ],
    })
  })
})

describe("hero reference resolution", () => {
  it("reads a GUID as an id and never lists heroes", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "get", "--hero", GUID], created.dependencies)).toBe(0)
    expect(created.api.listHeroes).not.toHaveBeenCalled()
    expect(created.api.getHero).toHaveBeenCalledWith(GUID)
  })

  it("refuses a blank reference before any backend call", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "get", "--hero", "  "], created.dependencies)).toBe(2)
    expect(created.stderr.join("")).toContain("--hero needs a nonblank Hero name or ID.")
    expect(created.api.listHeroes).not.toHaveBeenCalled()
    expect(created.api.getHero).not.toHaveBeenCalled()
  })

  it("refuses an ambiguous name and prints the id of each match, changing nothing", async () => {
    const created = createDependencies({
      listHeroes: vi.fn().mockResolvedValue([
        {
          id: "hero-1",
          name: "Coder",
          isEnabled: true,
          isBuiltIn: false,
          isReadOnly: false,
          executorType: "ClaudeCodeCli",
        },
        {
          id: "hero-9",
          name: "coder",
          isEnabled: true,
          isBuiltIn: false,
          isReadOnly: false,
          executorType: "CodexCli",
        },
      ]),
    })

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", "Coder", "--name", "X"], created.dependencies)).toBe(2)
    expect(created.stderr.join("")).toContain("hero-1")
    expect(created.stderr.join("")).toContain("hero-9")
    expect(created.api.updateHero).not.toHaveBeenCalled()
  })

  it("reports a name that matches no hero as not found", async () => {
    const created = createDependencies({ listHeroes: vi.fn().mockResolvedValue(ALL_HEROES) })

    expect(await runCli(["node", "hagi", "hero", "get", "--hero", "Nobody"], created.dependencies)).toBe(24)
    expect(created.stderr.join("")).toContain('No Hero is named "Nobody"')
    expect(created.api.getHero).not.toHaveBeenCalled()
  })

  it("matches a name case-insensitively against built-in heroes too", async () => {
    const created = createDependencies({ listHeroes: vi.fn().mockResolvedValue(ALL_HEROES) })

    expect(await runCli(["node", "hagi", "hero", "get", "--hero", "builtin", "--json"], created.dependencies)).toBe(0)
    expect(created.api.getHero).toHaveBeenCalledWith("hero-3")
  })
})

describe("hero get and equipment", () => {
  it("prints one hero with its own skill states, sorted by slug, in json", async () => {
    const created = createDependencies({
      getHero: vi.fn().mockResolvedValue(
        createHeroRecord("hero-1", "Coder", {
          configuration: {
            builtInSkills: { humanizer: "disabled", impeccable: "enabled" },
            skillKitId: "kit-1",
          },
        }),
      ),
    })

    expect(await runCli(["node", "hagi", "hero", "get", "--hero", GUID, "--json"], created.dependencies)).toBe(0)
    const payload = JSON.parse(created.stdout.join(""))
    expect(payload.hero).toMatchObject({
      heroId: "hero-1",
      name: "Coder",
      executorType: "ClaudeCodeCli",
      isEnabled: true,
      cliEquipmentId: "claude-code",
      modelEquipmentId: "sonnet",
      skillKitId: "kit-1",
      skills: [
        { slug: "humanizer", state: "disabled" },
        { slug: "impeccable", state: "enabled" },
      ],
    })
  })

  it("lists the equipment with each model under its AgentCLI in json", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "equipment", "list", "--json"], created.dependencies)).toBe(0)
    const payload = JSON.parse(created.stdout.join(""))
    expect(payload.agentClis[0]).toMatchObject({
      id: "claude-code",
      providerType: "ClaudeCodeCli",
    })
    expect(payload.agentClis[0].models.map((model: { id: string }) => model.id)).toEqual(["sonnet", "opus"])
    expect(payload.agentClis[1].models.map((model: { id: string }) => model.id)).toEqual(["gpt-5"])
  })
})

describe("hero create", () => {
  it("names the missing required options and calls nothing", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "create", "--name", "Scout"], created.dependencies)).toBe(2)
    expect(created.stderr.join("")).toContain("Missing required options: --cli, --model.")
    expect(created.api.listHeroEquipment).not.toHaveBeenCalled()
    expect(created.api.createHero).not.toHaveBeenCalled()
  })

  it("takes the executor type from the AgentCLI and enables the hero by default", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "create", "--name", "Scout", "--cli", "claude-code", "--model", "sonnet"], created.dependencies)).toBe(0)
    expect(created.api.createHero).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Scout",
        executorType: "ClaudeCodeCli",
        cliEquipmentId: "claude-code",
        modelEquipmentId: "sonnet",
        isEnabled: true,
      }),
    )
    expect(created.stdout.join("")).toBe("Created Hero Scout (hero-2).\n")
  })

  it("creates a disabled hero with the sort order when asked", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "create", "--name", "Scout", "--cli", "claude-code", "--model", "opus", "--disabled", "--sort-order", "5"], created.dependencies)).toBe(0)
    expect(created.api.createHero).toHaveBeenCalledWith(expect.objectContaining({ isEnabled: false, sortOrder: 5 }))
  })

  it("sends the equipment configuration, with the AgentCLI and model display names from the settings", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "create", "--name", "Scout", "--cli", "claude-code", "--model", "sonnet"], created.dependencies)).toBe(0)
    expect(created.api.createHero).toHaveBeenCalledWith(
      expect.objectContaining({
        configuration: {
          cli: { equipmentId: "claude-code", name: "Claude Code" },
          model: { equipmentId: "sonnet", name: "Sonnet" },
        },
      }),
    )
  })

  it("passes a model id the settings do not list through, with the id as its display name", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "create", "--name", "Scout", "--cli", "claude-code", "--model", "unlisted-model"], created.dependencies)).toBe(0)
    expect(created.api.createHero).toHaveBeenCalledWith(
      expect.objectContaining({
        modelEquipmentId: "unlisted-model",
        configuration: {
          cli: { equipmentId: "claude-code", name: "Claude Code" },
          model: { equipmentId: "unlisted-model", name: "unlisted-model" },
        },
      }),
    )
  })

  it("refuses an AgentCLI id the settings do not list, before any create call", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "create", "--name", "Scout", "--cli", "missing-cli", "--model", "sonnet"], created.dependencies)).toBe(2)
    expect(created.stderr.join("")).toContain('Unknown AgentCLI id "missing-cli"')
    expect(created.api.createHero).not.toHaveBeenCalled()
  })

  it("reports the backend message when it refuses a model id", async () => {
    const created = createDependencies({
      createHero: vi.fn().mockRejectedValue(createApiError(400, { error: "Model equipment is not compatible with the AgentCLI." })),
    })

    expect(await runCli(["node", "hagi", "hero", "create", "--name", "Scout", "--cli", "claude-code", "--model", "gpt-5"], created.dependencies)).toBe(20)
    expect(created.stderr.join("")).toContain("Model equipment is not compatible with the AgentCLI.")
  })

  it("binds a Skill Kit on create when --skill-kit is passed", async () => {
    const created = createDependencies()

    expect(
      await runCli(
        ["node", "hagi", "hero", "create", "--name", "Scout", "--cli", "claude-code", "--model", "sonnet", "--skill-kit", "Backend Team"],
        created.dependencies,
      ),
    ).toBe(0)
    expect(created.api.createHero).toHaveBeenCalledWith(
      expect.objectContaining({
        configuration: {
          cli: { equipmentId: "claude-code", name: "Claude Code" },
          model: { equipmentId: "sonnet", name: "Sonnet" },
          skillKitId: "kit-1",
          skillKitIds: ["kit-1"],
        },
      }),
    )
  })

  it("binds several Skill Kits in order when --skill-kit is repeated, and refuses default mixed with a kit", async () => {
    const created = createDependencies({
      listSkillKits: vi.fn().mockResolvedValue([
        createSkillKit({ id: "default", name: "Global Skill Kit", baseSkills: [] }),
        createSkillKit(),
        createSkillKit({ id: "kit-2", name: "Frontend Team" }),
      ]),
    })
    const base = ["node", "hagi", "hero", "create", "--name", "Scout", "--cli", "claude-code", "--model", "sonnet"]

    expect(await runCli([...base, "--skill-kit", "Frontend Team", "--skill-kit", "Backend Team", "--skill-kit", "kit-2"], created.dependencies)).toBe(0)
    expect(created.api.createHero.mock.calls[0][0].configuration).toMatchObject({ skillKitId: "kit-2", skillKitIds: ["kit-2", "kit-1"] })

    const mixed = createDependencies({
      listSkillKits: vi.fn().mockResolvedValue([
        createSkillKit({ id: "default", name: "Global Skill Kit", baseSkills: [] }),
        createSkillKit(),
        createSkillKit({ id: "kit-2", name: "Frontend Team" }),
      ]),
    })
    expect(await runCli([...base, "--skill-kit", "default", "--skill-kit", "Backend Team"], mixed.dependencies)).toBe(2)
    expect(mixed.api.createHero).not.toHaveBeenCalled()
  })

  it("keeps json stdout to one document", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "create", "--name", "Scout", "--cli", "claude-code", "--model", "sonnet", "--json"], created.dependencies)).toBe(0)
    expect(JSON.parse(created.stdout.join(""))).toEqual({
      created: { heroId: "hero-2", name: "Scout" },
    })
    expect(created.stderr.join("")).toBe("")
  })
})

describe("hero batch-create", () => {
  it.each([["0"], ["11"], ["two"], ["1.5"]])("refuses --count %s before any backend call", async (count) => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "batch-create", "--count", count, "--cli", "claude-code", "--model", "sonnet"], created.dependencies)).toBe(2)
    expect(created.stderr.join("")).toContain("--count must be a whole number from 1 to 10.")
    expect(created.api.batchCreateHeroes).not.toHaveBeenCalled()
  })

  it("creates the batch from one AgentCLI and one model and prints one line per hero", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "batch-create", "--count", "2", "--cli", "claude-code", "--model", "sonnet", "--name", "Ada", "--name", "Bo"], created.dependencies)).toBe(0)
    expect(created.api.batchCreateHeroes).toHaveBeenCalledWith({
      count: 2,
      agentCliId: "claude-code",
      modelId: "sonnet",
      avatarStrategy: "Random",
      heroNames: ["Ada", "Bo"],
    })
    expect(created.stdout.join("")).toBe("Created Hero Hero One (hero-3).\nCreated Hero Hero Two (hero-4).\n")
  })
})

describe("hero update", () => {
  it("changes only the passed fields and sends every other field back unchanged", async () => {
    const created = createDependencies({
      getHero: vi.fn().mockResolvedValue(createHeroRecord("hero-1", "Coder")),
    })

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--name", "Builder"], created.dependencies)).toBe(0)
    const [id, body] = created.api.updateHero.mock.calls[0]
    expect(id).toBe("hero-1")
    expect(body).toMatchObject({
      name: "Builder",
      executorType: "ClaudeCodeCli",
      isEnabled: true,
      sortOrder: 3,
      description: "A test Hero",
      cliEquipmentId: "claude-code",
      modelEquipmentId: "sonnet",
      agentCliFamily: "claude",
      modelFamily: "sonnet",
      removeCustomAvatar: false,
    })
    expect(body.configuration).toEqual({
      cli: undefined,
      model: undefined,
      traits: [{ name: "Careful", prompt: "Check twice.", sortOrder: 1 }],
      builtInSkillsOmitted: true,
      skillKitIds: [],
      skillKitIdsOmitted: false,
    })
    expect(body.configuration).not.toHaveProperty("builtInSkills")
  })

  it("never sends the skill map, so a rename keeps the skill states", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--name", "Builder"], created.dependencies)).toBe(0)
    const [, body] = created.api.updateHero.mock.calls[0]
    expect(body.name).toBe("Builder")
    expect(body.configuration).not.toHaveProperty("builtInSkills")
    expect(body.configuration.builtInSkillsOmitted).toBe(true)
  })

  it("keeps the other fields when only the description changes, and leaves the skill states out", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--description", "Writes code"], created.dependencies)).toBe(0)
    const [, body] = created.api.updateHero.mock.calls[0]
    expect(body.description).toBe("Writes code")
    expect(body.name).toBe("Coder")
    expect(body.isEnabled).toBe(true)
    expect(body.configuration.traits).toEqual([{ name: "Careful", prompt: "Check twice.", sortOrder: 1 }])
    expect(body.configuration).not.toHaveProperty("builtInSkills")
  })

  it("fails with a usage error and calls nothing when no change is passed", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID], created.dependencies)).toBe(2)
    expect(created.stderr.join("")).toContain("hero update needs at least one change")
    expect(created.api.getHero).not.toHaveBeenCalled()
    expect(created.api.updateHero).not.toHaveBeenCalled()
  })

  it("refuses --enable together with --disable", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--enable", "--disable"], created.dependencies)).toBe(2)
    expect(created.api.updateHero).not.toHaveBeenCalled()
  })

  it("sets the executor type from a new AgentCLI and refuses an unknown one", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--cli", "claude-code", "--model", "opus"], created.dependencies)).toBe(0)
    expect(created.api.updateHero.mock.calls[0][1]).toMatchObject({
      executorType: "ClaudeCodeCli",
      modelEquipmentId: "opus",
    })

    const refused = createDependencies()
    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--cli", "nope"], refused.dependencies)).toBe(2)
    expect(refused.api.updateHero).not.toHaveBeenCalled()
  })

  it("drops the old model's runtime value and summary when --model switches the model", async () => {
    const stored = createHeroRecord("hero-1", "Coder", {
      model: "claude-sonnet-5-5",
      agentCliModelSummary: "Claude Code / Sonnet 5.5",
      configuration: {
        agentCliModelSummary: "Claude Code / Sonnet 5.5",
        cli: { equipmentId: "claude-code", name: "Claude Code" },
        model: { equipmentId: "sonnet", name: "Sonnet", family: "sonnet", parameters: { model: "claude-sonnet-5-5", effort: "high" } },
        additionalSettings: { "provider.model": "claude-sonnet-5-5", effort: "high" },
        builtInSkills: { humanizer: "disabled" },
      },
    })
    const created = createDependencies({ getHero: vi.fn().mockResolvedValue(stored) })

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--model", "opus"], created.dependencies)).toBe(0)
    const body = created.api.updateHero.mock.calls[0][1]
    expect(body).toMatchObject({ modelEquipmentId: "opus", model: null, agentCliModelSummary: null, cliEquipmentId: "claude-code" })
    expect(body.configuration.agentCliModelSummary).toBeNull()
    // The new id and name go in, the old runtime value goes out, and every other parameter stays.
    expect(body.configuration.model).toEqual({ equipmentId: "opus", name: "Opus", family: "sonnet", parameters: { effort: "high" } })
    expect(body.configuration.additionalSettings).toEqual({ effort: "high" })
    expect(body.configuration.cli).toEqual({ equipmentId: "claude-code", name: "Claude Code" })
    expect(body.configuration.builtInSkills).toBeUndefined()
  })

  it("keeps the stored model value when --model repeats the current model", async () => {
    const stored = createHeroRecord("hero-1", "Coder", {
      model: "claude-sonnet-5-5",
      configuration: {
        model: { equipmentId: "sonnet", name: "Sonnet", parameters: { model: "claude-sonnet-5-5" } },
        additionalSettings: { "provider.model": "claude-sonnet-5-5" },
      },
    })
    const created = createDependencies({ getHero: vi.fn().mockResolvedValue(stored) })

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--model", "sonnet"], created.dependencies)).toBe(0)
    const body = created.api.updateHero.mock.calls[0][1]
    expect(body).toMatchObject({ modelEquipmentId: "sonnet", model: "claude-sonnet-5-5" })
    expect(body.configuration.model).toEqual({ equipmentId: "sonnet", name: "Sonnet", parameters: { model: "claude-sonnet-5-5" } })
    expect(body.configuration.additionalSettings).toEqual({ "provider.model": "claude-sonnet-5-5" })
    expect(created.api.listHeroEquipment).not.toHaveBeenCalled()
  })

  it("names an unlisted model by its id and points the AgentCLI at a new one", async () => {
    const stored = createHeroRecord("hero-1", "Coder", {
      agentCliModelSummary: "Claude Code / Sonnet",
      configuration: { agentCliModelSummary: "Claude Code / Sonnet", cli: { equipmentId: "claude-code", name: "Claude Code" }, model: { equipmentId: "sonnet", name: "Sonnet" } },
    })
    const created = createDependencies({ getHero: vi.fn().mockResolvedValue(stored) })

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--cli", "codex", "--model", "custom-model"], created.dependencies)).toBe(0)
    const body = created.api.updateHero.mock.calls[0][1]
    expect(body).toMatchObject({ executorType: "CodexCli", cliEquipmentId: "codex", modelEquipmentId: "custom-model", agentCliModelSummary: null })
    expect(body.configuration.cli).toEqual({ equipmentId: "codex", name: "Codex" })
    expect(body.configuration.model).toEqual({ equipmentId: "custom-model", name: "custom-model", parameters: {} })
    expect(created.api.listHeroEquipment).toHaveBeenCalledTimes(1)
  })

  it("binds and clears a Skill Kit on update, refusing both flags together", async () => {
    const bound = createDependencies()
    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--skill-kit", "Backend Team"], bound.dependencies)).toBe(0)
    expect(bound.api.updateHero.mock.calls[0][1].configuration).toMatchObject({
      builtInSkillsOmitted: true,
      skillKitId: "kit-1",
      skillKitIds: ["kit-1"],
      skillKitIdsOmitted: false,
    })

    const cleared = createDependencies({
      getHero: vi.fn().mockResolvedValue(createHeroRecord("hero-1", "Coder", { configuration: { skillKitId: "kit-1" } })),
    })
    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--clear-skill-kit"], cleared.dependencies)).toBe(0)
    expect(cleared.api.updateHero.mock.calls[0][1].configuration).toMatchObject({
      builtInSkillsOmitted: true,
      skillKitId: "",
      skillKitIds: [],
      skillKitIdsOmitted: false,
    })

    const conflict = createDependencies()
    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--skill-kit", "kit-1", "--clear-skill-kit"], conflict.dependencies)).toBe(2)
    expect(conflict.api.updateHero).not.toHaveBeenCalled()
  })

  it("replaces the kit list with the repeated --skill-kit values", async () => {
    const created = createDependencies({
      listSkillKits: vi.fn().mockResolvedValue([
        createSkillKit({ id: "default", name: "Global Skill Kit", baseSkills: [] }),
        createSkillKit(),
        createSkillKit({ id: "kit-2", name: "Frontend Team" }),
      ]),
    })
    expect(
      await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--skill-kit", "Frontend Team", "--skill-kit", "Backend Team"], created.dependencies),
    ).toBe(0)
    expect(created.api.updateHero.mock.calls[0][1].configuration).toMatchObject({ skillKitId: "kit-2", skillKitIds: ["kit-2", "kit-1"], skillKitIdsOmitted: false })
  })

  it("sends a multi-kit binding back unchanged when only the name changes", async () => {
    const created = createDependencies({
      getHero: vi.fn().mockResolvedValue(createHeroRecord("hero-1", "Coder", { configuration: { skillKitId: "kit-2", skillKitIds: ["kit-2", "kit-1"] } })),
    })
    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--name", "Renamed"], created.dependencies)).toBe(0)
    expect(created.api.updateHero.mock.calls[0][1].configuration).toMatchObject({ skillKitIds: ["kit-2", "kit-1"], skillKitIdsOmitted: false })
  })

  it("shows the backend refusal for a built-in hero", async () => {
    const created = createDependencies({
      getHero: vi.fn().mockResolvedValue(createHeroRecord("hero-3", "Builtin", { isBuiltIn: true })),
      updateHero: vi.fn().mockRejectedValue(createApiError(409, { error: "Built-in Heroes cannot be edited." })),
    })

    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--name", "X"], created.dependencies)).toBe(29)
    expect(created.stderr.join("")).toContain("Built-in Heroes cannot be edited.")
  })
})

describe("hero delete", () => {
  it("deletes nothing without --yes and names the hero it refused", async () => {
    const created = createDependencies({ listHeroes: vi.fn().mockResolvedValue(ALL_HEROES) })

    expect(await runCli(["node", "hagi", "hero", "delete", "--hero", "Coder"], created.dependencies)).toBe(2)
    expect(created.stderr.join("")).toContain("Refusing to delete Hero Coder (hero-1) without --yes.")
    expect(created.api.deleteHero).not.toHaveBeenCalled()
  })

  it("deletes with --yes and prints the name and id", async () => {
    const created = createDependencies({ listHeroes: vi.fn().mockResolvedValue(ALL_HEROES) })

    expect(await runCli(["node", "hagi", "hero", "delete", "--hero", "Coder", "--yes"], created.dependencies)).toBe(0)
    expect(created.api.deleteHero).toHaveBeenCalledWith("hero-1")
    expect(created.stdout.join("")).toBe("Deleted Hero Coder (hero-1).\n")
  })

  it("binds and clears a Skill Kit on update, refusing both flags together", async () => {
    const bound = createDependencies()
    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--skill-kit", "Backend Team"], bound.dependencies)).toBe(0)
    expect(bound.api.updateHero.mock.calls[0][1].configuration).toMatchObject({
      builtInSkillsOmitted: true,
      skillKitId: "kit-1",
    })

    const cleared = createDependencies({
      getHero: vi.fn().mockResolvedValue(createHeroRecord("hero-1", "Coder", { configuration: { skillKitId: "kit-1" } })),
    })
    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--clear-skill-kit"], cleared.dependencies)).toBe(0)
    expect(cleared.api.updateHero.mock.calls[0][1].configuration).toMatchObject({
      builtInSkillsOmitted: true,
      skillKitId: "",
    })

    const conflict = createDependencies()
    expect(await runCli(["node", "hagi", "hero", "update", "--hero", GUID, "--skill-kit", "kit-1", "--clear-skill-kit"], conflict.dependencies)).toBe(2)
    expect(conflict.api.updateHero).not.toHaveBeenCalled()
  })

  it("shows the backend refusal for a built-in hero", async () => {
    const created = createDependencies({
      deleteHero: vi.fn().mockRejectedValue(createApiError(409, { error: "Built-in Heroes cannot be deleted." })),
    })

    expect(await runCli(["node", "hagi", "hero", "delete", "--hero", GUID, "--yes"], created.dependencies)).toBe(29)
    expect(created.stderr.join("")).toContain("Built-in Heroes cannot be deleted.")
  })
})

describe("hero clone", () => {
  it("asks the backend for a clone and prints its id and name", async () => {
    const created = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "clone", "--hero", GUID], created.dependencies)).toBe(0)
    expect(created.api.cloneHero).toHaveBeenCalledWith("hero-1")
    expect(created.stdout.join("")).toBe("Cloned Hero as Coder (copy) (hero-5).\n")
  })

  it("prints a connection failure the way other commands do", async () => {
    const created = createDependencies({
      cloneHero: vi.fn().mockRejectedValue(new ConnectError("fetch failed", Code.Unavailable)),
    })

    expect(await runCli(["node", "hagi", "hero", "clone", "--hero", GUID], created.dependencies)).toBe(60)
  })
})
