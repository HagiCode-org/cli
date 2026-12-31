import { readFileSync } from "node:fs"
import { readFile, writeFile } from "node:fs/promises"
import { Option, type Command } from "commander"
import { formatJson } from "../../formatters/json"
import {
  formatSkillKitDeletedHuman,
  formatSkillKitDetailHuman,
  formatSkillKitEvolutionSettingsHuman,
  formatSkillKitSkillsHuman,
  formatSkillKitsHuman,
} from "../../formatters/skills"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import type { SkillKitBaseSkillInputDto, SkillKitDto, SkillKitEvolutionSettingsDto } from "../../runtime/hagiApi"
import { loadStructuredJson } from "../../runtime/inputLoader"
import { buildKitJson, KIT_FILE_NAMES, requireKitFileName, validateKitFile } from "../../runtime/skillKitFiles"
import { GLOBAL_SKILL_KIT_ID, requireSkillKitReference, resolveSkillKit } from "../../runtime/skillKitLookup"
import { addSkillBatchOption, refuseWithBatch, requiredMember, runSkillBatch } from "./batch"

const BUILT_IN_SOURCE = "builtIn"
const INSTALLED_SOURCE = "installed"
const EVOLUTION_MIN_WINDOW_DAYS = 1
const EVOLUTION_MAX_WINDOW_DAYS = 90
const EVOLUTION_MIN_MAX_SESSIONS = 1
const EVOLUTION_MAX_MAX_SESSIONS = 1000

function collectValues(value: string, previous: string[]): string[] {
  return [...previous, value]
}

function parseWholeNumberInRange(value: string | undefined, flag: string, min: number, max?: number): number | undefined {
  if (value === undefined) {
    return undefined
  }

  const trimmed = value.trim()
  if (!/^-?\d+$/.test(trimmed)) {
    throw new CliUsageError(`${flag} must be a whole number.`)
  }

  const parsed = Number(trimmed)
  if (parsed < min || (max !== undefined && parsed > max)) {
    throw new CliUsageError(max !== undefined ? `${flag} must be a whole number from ${min} to ${max}.` : `${flag} must be a whole number >= ${min}.`)
  }

  return parsed
}

function normalizeFlagValues(values: string[] | undefined, flag: string): string[] {
  return (values ?? []).map((entry) => {
    const trimmed = entry.trim()
    if (!trimmed) {
      throw new CliUsageError(`${flag} needs a nonblank value.`)
    }
    return trimmed
  })
}

function memberIdentity(source: string, key: string): string {
  return `${source}\0${key}`
}

function buildRequestedBaseSkills(options: {
  builtIn?: string[]
  installed?: string[]
  exclusiveInstalled?: string[]
}): SkillKitBaseSkillInputDto[] {
  const builtIns = normalizeFlagValues(options.builtIn, "--built-in")
  const installed = normalizeFlagValues(options.installed, "--installed")
  const exclusiveInstalled = normalizeFlagValues(options.exclusiveInstalled, "--exclusive-installed")

  const seen = new Set<string>()
  const entries: SkillKitBaseSkillInputDto[] = []

  const addEntry = (entry: SkillKitBaseSkillInputDto, flag: string) => {
    const id = memberIdentity(entry.source, entry.key)
    if (seen.has(id)) {
      throw new CliUsageError(`Duplicate base skill "${entry.key}" passed to ${flag}.`)
    }
    seen.add(id)
    entries.push(entry)
  }

  for (const slug of builtIns) {
    addEntry({ source: BUILT_IN_SOURCE, key: slug, name: slug }, "--built-in")
  }
  for (const key of installed) {
    addEntry({ source: INSTALLED_SOURCE, key, name: key }, "--installed")
  }
  for (const key of exclusiveInstalled) {
    addEntry({ source: INSTALLED_SOURCE, key, name: key, exclusive: true }, "--exclusive-installed")
  }

  return entries
}

function parseInputBaseSkills(raw: unknown): SkillKitBaseSkillInputDto[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" && "baseSkills" in raw ? (raw as { baseSkills: unknown }).baseSkills : undefined
  if (!Array.isArray(list)) {
    throw new CliUsageError("Input JSON must be an array or an object with a `baseSkills` array.")
  }

  const seen = new Set<string>()
  return list.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new CliUsageError(`baseSkills[${index}] must be an object with source and key.`)
    }

    const record = item as Record<string, unknown>
    const source = typeof record.source === "string" ? record.source.trim() : ""
    const key = typeof record.key === "string" ? record.key.trim() : ""
    const name = typeof record.name === "string" && record.name.trim() ? record.name.trim() : key
    if (source !== BUILT_IN_SOURCE && source !== INSTALLED_SOURCE) {
      throw new CliUsageError(`baseSkills[${index}].source must be "${BUILT_IN_SOURCE}" or "${INSTALLED_SOURCE}".`)
    }
    if (!key) {
      throw new CliUsageError(`baseSkills[${index}].key must be a nonblank string.`)
    }
    if (record.exclusive !== undefined && typeof record.exclusive !== "boolean") {
      throw new CliUsageError(`baseSkills[${index}].exclusive must be a boolean when provided.`)
    }
    if (source === BUILT_IN_SOURCE && record.exclusive === true) {
      throw new CliUsageError(`baseSkills[${index}]: built-in skill "${key}" cannot be exclusive.`)
    }

    const id = memberIdentity(source, key)
    if (seen.has(id)) {
      throw new CliUsageError(`baseSkills[${index}] duplicates "${source}:${key}".`)
    }
    seen.add(id)

    return {
      source,
      key,
      name,
      ...(record.exclusive !== undefined ? { exclusive: record.exclusive } : {}),
    }
  })
}

function ensureCustomKitForBaseSkills(kit: SkillKitDto): void {
  if (kit.id === GLOBAL_SKILL_KIT_ID) {
    throw new CliUsageError("The Global Skill Kit has fixed built-in skills and does not support custom base skills.")
  }
}

/**
 * Self Evolution settings are one set for every kit; the backend retired per-kit overrides. `--kit` stays accepted for the
 * Global Skill Kit so older scripts keep working, and any other kit is refused before a call.
 */
async function requireGlobalEvolutionTarget(api: AppDependencies["api"], kitFlag: string | undefined): Promise<void> {
  if (kitFlag === undefined) {
    return
  }

  const kit = await resolveSkillKit(api, kitFlag)
  if (kit.id !== GLOBAL_SKILL_KIT_ID) {
    throw new CliUsageError(`Self Evolution settings are one set for every Skill Kit; per-kit overrides were retired. Omit --kit or pass the Global Skill Kit (${GLOBAL_SKILL_KIT_ID}).`)
  }
}

function requireBatchYes(yes: boolean | undefined, what: string): void {
  if (yes !== true) {
    throw new CliUsageError(`Refusing to delete ${what} without --yes. Nothing was deleted.`)
  }
}

const BASE_SKILL_MEMBERS = { kit: "text", builtIn: "list", installed: "list" } as const

function registerBaseSkillsCommands(kitCommand: Command, dependencies: AppDependencies): void {
  const baseSkills = kitCommand
    .command("base-skills")
    .description("Read or replace a custom Skill Kit's manual base skills (built-in slugs or installed baseId/slug references).")

  addJsonOption(
    baseSkills
      .command("list")
      .description("List a Skill Kit's base skills (manual and rule-contributed) and skipped rule members. Read-only.")
      .requiredOption("--kit <name-or-id>", "Skill Kit name or id."),
  ).action(async function baseSkillsListAction(this: Command, options: { kit: string }) {
    requireSkillKitReference(options.kit)
    const context = createCommandContext(this, dependencies)
    const kit = await resolveSkillKit(context.api, options.kit)

    if (context.outputJson) {
      context.io.stdout(
        formatJson({
          kitId: kit.id,
          name: kit.name,
          baseSkills: kit.baseSkills ?? [],
          skippedRuleMembers: kit.skippedRuleMembers ?? [],
        }),
      )
      return
    }

    context.io.stdout(formatSkillKitDetailHuman(kit))
  })

  addJsonOption(
    addSkillBatchOption(baseSkills.command("set"), "{kit, builtIn?: [], installed?: [], exclusiveInstalled?: [], clear?, baseSkills?: []}")
      .description("Replace a custom Skill Kit's manual base skills from flags, --input JSON, or --clear; many Kits with --batch.")
      .option("--kit <name-or-id>", "Custom Skill Kit name or id.")
      .option("--input <path-or->", "JSON file (or - for stdin) holding an array or { baseSkills: [...] }.")
      .option("--built-in <slug>", "Built-in skill slug to include. Repeat for several.", collectValues, [])
      .option("--installed <baseId/slug>", "Installed skill reference to include. Repeat for several.", collectValues, [])
      .option("--exclusive-installed <baseId/slug>", "Installed skill reference marked exclusive to this kit. Repeat for several.", collectValues, [])
      .option("--clear", "Remove every manual base skill from the kit."),
  ).action(async function baseSkillsSetAction(
    this: Command,
    options: {
      kit?: string
      input?: string
      builtIn?: string[]
      installed?: string[]
      exclusiveInstalled?: string[]
      clear?: boolean
      batch?: string
    },
  ) {
    if (options.batch !== undefined) {
      refuseWithBatch(options, { kit: "--kit", input: "--input" })
      await runSkillBatch(this, dependencies, options.batch, {
        members: { ...BASE_SKILL_MEMBERS, exclusiveInstalled: "list", clear: "flag", baseSkills: "documents" },
        idKey: null,
        exclusive: [["clear", "baseSkills", "builtIn"], ["clear", "baseSkills", "installed"], ["clear", "baseSkills", "exclusiveInstalled"]],
        defaults: options,
        build: (entry) => {
          const refs = buildRequestedBaseSkills(entry)
          if ([entry.clear === true, entry.baseSkills !== undefined, refs.length > 0].filter(Boolean).length !== 1) {
            throw new CliUsageError("Pass exactly one of clear, baseSkills, or builtIn/installed/exclusiveInstalled.")
          }
          const baseSkills = entry.clear === true ? [] : entry.baseSkills !== undefined ? parseInputBaseSkills(entry.baseSkills) : refs
          return { kit: requiredMember(entry, "kit"), mode: "set" as const, baseSkills }
        },
        send: (api, items) => api.setSkillKitsBaseSkills(items),
        done: "Updated",
      })
      return
    }
    requireSkillKitReference(options.kit ?? "")
    const hasFlagRefs = (options.builtIn?.length ?? 0) > 0 || (options.installed?.length ?? 0) > 0 || (options.exclusiveInstalled?.length ?? 0) > 0
    if (options.clear && (options.input !== undefined || hasFlagRefs)) {
      throw new CliUsageError("Pass --clear by itself, not with --input or skill flags.")
    }
    if (options.input !== undefined && hasFlagRefs) {
      throw new CliUsageError("Pass --input or skill flags (--built-in, --installed, --exclusive-installed), not both.")
    }
    if (!options.clear && options.input === undefined && !hasFlagRefs) {
      throw new CliUsageError("set needs --built-in, --installed, --exclusive-installed, --input, or --clear.")
    }

    let nextBaseSkills: SkillKitBaseSkillInputDto[]
    if (options.clear) {
      nextBaseSkills = []
    } else if (options.input !== undefined) {
      nextBaseSkills = parseInputBaseSkills(await loadStructuredJson<unknown>(options.input))
    } else {
      nextBaseSkills = buildRequestedBaseSkills(options)
    }

    const context = createCommandContext(this, dependencies)
    const kit = await resolveSkillKit(context.api, options.kit ?? "")
    ensureCustomKitForBaseSkills(kit)

    const updated = await context.api.setSkillKitBaseSkills(kit.id, nextBaseSkills)
    context.io.stdout(context.outputJson ? formatJson({ kit: updated }) : formatSkillKitDetailHuman(updated))
  })

  addJsonOption(
    addSkillBatchOption(baseSkills.command("add"), "{kit, builtIn?: [], installed?: [], exclusiveInstalled?: []}; the options are defaults")
      .description("Add manual base skills to a custom Skill Kit, keeping its existing manual members; many Kits with --batch.")
      .option("--kit <name-or-id>", "Custom Skill Kit name or id.")
      .option("--built-in <slug>", "Built-in skill slug to add. Repeat for several.", collectValues, [])
      .option("--installed <baseId/slug>", "Installed skill reference to add. Repeat for several.", collectValues, [])
      .option("--exclusive-installed <baseId/slug>", "Installed skill reference to add as exclusive. Repeat for several.", collectValues, []),
  ).action(async function baseSkillsAddAction(
    this: Command,
    options: { kit?: string; builtIn?: string[]; installed?: string[]; exclusiveInstalled?: string[]; batch?: string },
  ) {
    if (options.batch !== undefined) {
      refuseWithBatch(options, { kit: "--kit" })
      await runSkillBatch(this, dependencies, options.batch, {
        members: { ...BASE_SKILL_MEMBERS, exclusiveInstalled: "list" },
        idKey: null,
        defaults: options,
        build: (entry) => {
          const baseSkills = buildRequestedBaseSkills(entry)
          if (baseSkills.length === 0) {
            throw new CliUsageError("add needs builtIn, installed, or exclusiveInstalled.")
          }
          return { kit: requiredMember(entry, "kit"), mode: "add" as const, baseSkills }
        },
        send: (api, items) => api.setSkillKitsBaseSkills(items),
        done: "Updated",
      })
      return
    }
    requireSkillKitReference(options.kit ?? "")
    const additions = buildRequestedBaseSkills(options)
    if (additions.length === 0) {
      throw new CliUsageError("add needs at least one --built-in, --installed, or --exclusive-installed.")
    }

    const context = createCommandContext(this, dependencies)
    const kit = await resolveSkillKit(context.api, options.kit ?? "")
    ensureCustomKitForBaseSkills(kit)

    const updated = await context.api.changeSkillKitBaseSkills(kit.id, "add", additions)
    context.io.stdout(context.outputJson ? formatJson({ kit: updated }) : formatSkillKitDetailHuman(updated))
  })

  addJsonOption(
    addSkillBatchOption(baseSkills.command("remove"), "{kit, builtIn?: [], installed?: []}; the options are defaults")
      .description("Remove manual base skills from a custom Skill Kit, or from many with --batch.")
      .option("--kit <name-or-id>", "Custom Skill Kit name or id.")
      .option("--built-in <slug>", "Built-in skill slug to remove. Repeat for several.", collectValues, [])
      .option("--installed <baseId/slug>", "Installed skill reference to remove. Repeat for several.", collectValues, []),
  ).action(async function baseSkillsRemoveAction(this: Command, options: { kit?: string; builtIn?: string[]; installed?: string[]; batch?: string }) {
    if (options.batch !== undefined) {
      refuseWithBatch(options, { kit: "--kit" })
      await runSkillBatch(this, dependencies, options.batch, {
        members: { ...BASE_SKILL_MEMBERS },
        idKey: null,
        defaults: options,
        build: (entry) => {
          const baseSkills = buildRequestedBaseSkills({ builtIn: entry.builtIn, installed: entry.installed })
          if (baseSkills.length === 0) {
            throw new CliUsageError("remove needs builtIn or installed.")
          }
          return { kit: requiredMember(entry, "kit"), mode: "remove" as const, baseSkills }
        },
        send: (api, items) => api.setSkillKitsBaseSkills(items),
        done: "Updated",
      })
      return
    }
    requireSkillKitReference(options.kit ?? "")
    const removals = buildRequestedBaseSkills({ builtIn: options.builtIn, installed: options.installed })
    if (removals.length === 0) {
      throw new CliUsageError("remove needs at least one --built-in or --installed.")
    }

    const context = createCommandContext(this, dependencies)
    const kit = await resolveSkillKit(context.api, options.kit ?? "")
    ensureCustomKitForBaseSkills(kit)

    const updated = await context.api.changeSkillKitBaseSkills(kit.id, "remove", removals)
    context.io.stdout(context.outputJson ? formatJson({ kit: updated }) : formatSkillKitDetailHuman(updated))
  })
}

function ensureScanKit(kit: SkillKitDto): void {
  if (kit.kind !== "scan") {
    throw new CliUsageError(
      `Skill Kit "${kit.name}" (${kit.id}) is not a scan Kit, so it has no kit files. Only the Skill Kits generated from a skill base (id scan-<baseId>) hold kit.json, icon.avif and README.md.`,
    )
  }
}

function registerFilesCommands(kitCommand: Command, dependencies: AppDependencies): void {
  const files = kitCommand
    .command("files")
    .description(`Read, write or delete the kit files (${KIT_FILE_NAMES.join(", ")}) of a scan Skill Kit, the Kit generated from a skill base.`)

  addJsonOption(
    files
      .command("list")
      .description("List the kit files of a scan Skill Kit with their sizes and the Kit description. Read-only.")
      .requiredOption("--kit <name-or-id>", "Scan Skill Kit name or id (scan-<baseId>)."),
  ).action(async function filesListAction(this: Command, options: { kit: string }) {
    requireSkillKitReference(options.kit)
    const context = createCommandContext(this, dependencies)
    const kit = await resolveSkillKit(context.api, options.kit)
    ensureScanKit(kit)

    context.io.stdout(context.outputJson ? formatJson({ kit }) : formatSkillKitDetailHuman(kit))
  })

  addJsonOption(
    files
      .command("get")
      .description("Read one kit file. Text files print to stdout; icon.avif needs --out. Read-only.")
      .requiredOption("--kit <name-or-id>", "Scan Skill Kit name or id.")
      .requiredOption("--name <file>", `Kit file: ${KIT_FILE_NAMES.join(", ")}.`)
      .option("--out <path>", "Write the file to this path instead of stdout."),
  ).action(async function filesGetAction(this: Command, options: { kit: string; name: string; out?: string }) {
    requireSkillKitReference(options.kit)
    const name = requireKitFileName(options.name)
    if (name === "icon.avif" && !options.out) {
      throw new CliUsageError("icon.avif is a binary image; pass --out <path> to save it.")
    }

    const context = createCommandContext(this, dependencies)
    const kit = await resolveSkillKit(context.api, options.kit)
    ensureScanKit(kit)
    const file = await context.api.getSkillKitFile(kit.id, name)

    if (options.out) {
      await writeFile(options.out, file.content)
      context.io.stdout(context.outputJson ? formatJson({ file: { name, bytes: file.content.length, path: options.out } }) : `Wrote ${name} (${file.content.length} bytes) to ${options.out}.`)
      return
    }

    const text = new TextDecoder().decode(file.content)
    context.io.stdout(context.outputJson ? formatJson({ file: { name, bytes: file.content.length, content: text } }) : text)
  })

  addJsonOption(
    addSkillBatchOption(files.command("set"), "{kit, name, file or description}; --kit and --name are defaults")
      .description("Write one kit file of a scan Skill Kit after checking it locally (name, size, AVIF format, kit.json fields). Use --description to write kit.json. Many files with --batch.")
      .option("--kit <name-or-id>", "Scan Skill Kit name or id.")
      .option("--name <file>", `Kit file: ${KIT_FILE_NAMES.join(", ")}.`)
      .option("--file <path>", "Local file whose bytes are the new content.")
      .option("--description <text>", "Only for kit.json: write { schemaVersion: 1, description } (at most 500 characters)."),
  ).action(async function filesSetAction(this: Command, options: { kit?: string; name?: string; file?: string; description?: string; batch?: string }) {
    if (options.batch !== undefined) {
      refuseWithBatch(options, { file: "--file", description: "--description" })
      await runSkillBatch(this, dependencies, options.batch, {
        members: { kit: "text", name: "text", file: "text", description: "text" },
        idKey: null,
        defaults: options,
        build: (entry) => {
          if ((entry.file === undefined) === (entry.description === undefined)) {
            throw new CliUsageError("An entry needs exactly one of file or description.")
          }
          const name = requireKitFileName(requiredMember(entry, "name"))
          if (entry.description !== undefined && name !== "kit.json") {
            throw new CliUsageError("description only writes kit.json; use file for the other files.")
          }
          // A file is read here; the server checks each one, so a refused file fails its own entry only.
          const content = entry.description !== undefined ? buildKitJson(entry.description) : new Uint8Array(readFileSync(requiredMember(entry, "file")))
          return { kit: requiredMember(entry, "kit"), name, content }
        },
        send: (api, items) => api.putSkillKitFiles(items),
        done: "Written",
      })
      return
    }
    requireSkillKitReference(options.kit ?? "")
    const name = requireKitFileName(options.name ?? "")
    if ((options.file === undefined) === (options.description === undefined)) {
      throw new CliUsageError("set needs exactly one of --file or --description.")
    }
    if (options.description !== undefined && name !== "kit.json") {
      throw new CliUsageError("--description only writes kit.json; use --file for the other files.")
    }

    const content = options.description !== undefined ? buildKitJson(options.description) : new Uint8Array(await readFile(requireOptionValue(options.file, "--file")))
    validateKitFile(name, content)

    const context = createCommandContext(this, dependencies)
    const kit = await resolveSkillKit(context.api, options.kit ?? "")
    ensureScanKit(kit)
    const updated = await context.api.putSkillKitFile(kit.id, name, content)

    context.io.stdout(context.outputJson ? formatJson({ kit: updated }) : formatSkillKitDetailHuman(updated))
  })

  addJsonOption(
    addSkillBatchOption(files.command("remove"), "{kit, name}; --kit and --name are defaults")
      .description("Delete one kit file of a scan Skill Kit, or many with --batch. Requires --yes.")
      .option("--kit <name-or-id>", "Scan Skill Kit name or id.")
      .option("--name <file>", `Kit file: ${KIT_FILE_NAMES.join(", ")}.`)
      .option("--yes", "Confirm deletion. Without it nothing is deleted."),
  ).action(async function filesRemoveAction(this: Command, options: { kit?: string; name?: string; yes?: boolean; batch?: string }) {
    if (options.batch !== undefined) {
      requireBatchYes(options.yes, "kit files")
      await runSkillBatch(this, dependencies, options.batch, {
        members: { kit: "text", name: "text" },
        idKey: null,
        defaults: options,
        build: (entry) => ({ kit: requiredMember(entry, "kit"), name: requireKitFileName(requiredMember(entry, "name")) }),
        send: (api, items) => api.deleteSkillKitFiles(items),
        done: "Deleted",
      })
      return
    }
    requireSkillKitReference(options.kit ?? "")
    const name = requireKitFileName(options.name ?? "")
    const context = createCommandContext(this, dependencies)
    const kit = await resolveSkillKit(context.api, options.kit ?? "")
    ensureScanKit(kit)

    if (options.yes !== true) {
      throw new CliUsageError(`Refusing to delete ${name} of Skill Kit ${kit.name} (${kit.id}) without --yes. Nothing was deleted.`)
    }

    const updated = await context.api.deleteSkillKitFile(kit.id, name)
    context.io.stdout(context.outputJson ? formatJson({ kit: updated }) : formatSkillKitDetailHuman(updated))
  })
}

const GLOBAL_KIT_LABEL = { id: GLOBAL_SKILL_KIT_ID, name: "Global Skill Kit" }

function evolutionOutput(settings: SkillKitEvolutionSettingsDto, json: boolean): string {
  return json ? formatJson({ kit: GLOBAL_KIT_LABEL, mode: "Global", effective: settings }) : formatSkillKitEvolutionSettingsHuman(settings)
}

function registerEvolutionCommands(kitCommand: Command, dependencies: AppDependencies): void {
  const evolution = kitCommand.command("evolution").description("Read or set the Self Evolution review settings, one set shared by every Skill Kit.")

  addJsonOption(
    evolution
      .command("get")
      .description("Read the Self Evolution review settings. Read-only.")
      .option("--kit <name-or-id>", "Only the Global Skill Kit (default) is accepted; per-kit overrides were retired."),
  ).action(async function evolutionGetAction(this: Command, options: { kit?: string }) {
    if (options.kit !== undefined) {
      requireSkillKitReference(options.kit)
    }

    const context = createCommandContext(this, dependencies)
    await requireGlobalEvolutionTarget(context.api, options.kit)
    const settings = await context.api.getEvolutionSettings()

    context.io.stdout(evolutionOutput(settings, context.outputJson))
  })

  addJsonOption(
    evolution
      .command("set")
      .description("Update the Self Evolution review settings.")
      .option("--kit <name-or-id>", "Only the Global Skill Kit (default) is accepted; per-kit overrides were retired.")
      .option("--window-days <n>", "Review window in days (1 to 90).")
      .option("--max-sessions <n>", "Maximum sessions read per review (1 to 1000).")
      .addOption(new Option("--dry-run", "Enable dry-run mode (preview only)."))
      .addOption(new Option("--no-dry-run", "Disable dry-run mode.")),
  ).action(async function evolutionSetAction(
    this: Command,
    options: { kit?: string; windowDays?: string; maxSessions?: string; dryRun?: boolean },
  ) {
    if (options.kit !== undefined) {
      requireSkillKitReference(options.kit)
    }

    const windowDays = parseWholeNumberInRange(options.windowDays, "--window-days", EVOLUTION_MIN_WINDOW_DAYS, EVOLUTION_MAX_WINDOW_DAYS)
    const maxSessions = parseWholeNumberInRange(options.maxSessions, "--max-sessions", EVOLUTION_MIN_MAX_SESSIONS, EVOLUTION_MAX_MAX_SESSIONS)
    if (windowDays === undefined && maxSessions === undefined && options.dryRun === undefined) {
      throw new CliUsageError("evolution set needs at least one change: --window-days, --max-sessions, --dry-run, or --no-dry-run.")
    }

    const context = createCommandContext(this, dependencies)
    await requireGlobalEvolutionTarget(context.api, options.kit)
    const current = await context.api.getEvolutionSettings()
    const saved = await context.api.setEvolutionSettings({
      windowDays: windowDays ?? current.windowDays,
      maxSessions: maxSessions ?? current.maxSessions,
      dryRun: options.dryRun ?? current.dryRun,
    })

    context.io.stdout(evolutionOutput(saved, context.outputJson))
  })
}

function registerSkillsListCommand(kitCommand: Command, dependencies: AppDependencies): void {
  addJsonOption(
    kitCommand
      .command("skills")
      .description("List the skills each Skill Kit loads (built-in and installed, with the global enabled state). Read-only.")
      .option("--kit <name-or-id>", "Skill Kit name or id. Repeat for several kits. Omit for the Global Skill Kit.", collectValues, [] as string[]),
  ).action(async function kitSkillsAction(this: Command, options: { kit: string[] }) {
    const references = normalizeFlagValues(options.kit, "--kit")
    const context = createCommandContext(this, dependencies)

    const kitNames = new Map<string, string>([[GLOBAL_SKILL_KIT_ID, "Global Skill Kit"]])
    const kitIds: string[] = []
    for (const reference of references) {
      const kit = await resolveSkillKit(context.api, reference)
      kitNames.set(kit.id, kit.name)
      if (!kitIds.includes(kit.id)) {
        kitIds.push(kit.id)
      }
    }

    const sections = await context.api.listSkillKitSkills(kitIds)
    context.io.stdout(context.outputJson ? formatJson({ kits: sections }) : formatSkillKitSkillsHuman(sections, kitNames))
  })
}

export function registerSkillsKitCommands(skills: Command, dependencies: AppDependencies): void {
  const kitCommand = skills.command("kit").description("Manage Skill Kits, their base skills, and Self Evolution review settings.")

  addJsonOption(kitCommand.command("list").description("List the Global Skill Kit and all custom Skill Kits. Read-only.")).action(async function kitListAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const kits = await context.api.listSkillKits()

    context.io.stdout(context.outputJson ? formatJson({ kits }) : formatSkillKitsHuman(kits))
  })

  addJsonOption(
    kitCommand
      .command("get")
      .description("Show one Skill Kit, its base skills, and any skipped rule members. Read-only.")
      .requiredOption("--kit <name-or-id>", "Skill Kit name or id."),
  ).action(async function kitGetAction(this: Command, options: { kit: string }) {
    requireSkillKitReference(options.kit)
    const context = createCommandContext(this, dependencies)
    const kit = await resolveSkillKit(context.api, options.kit)

    context.io.stdout(context.outputJson ? formatJson({ kit }) : formatSkillKitDetailHuman(kit))
  })

  addJsonOption(
    addSkillBatchOption(kitCommand.command("loads-for-every-hero"), "{kit, enable? or disable?} or a kit; --enable or --disable is the default")
      .description("Turn on or off loading a Skill Kit for every Hero, in addition to the Kits each Hero is bound to. The core kit always loads for every Hero. Many Kits with --batch.")
      .option("--kit <name-or-id>", "Skill Kit name or id.")
      .addOption(new Option("--enable", "Load the kit for every Hero."))
      .addOption(new Option("--disable", "Stop loading the kit for every Hero; Heroes bound to it still load it.")),
  ).action(async function kitLoadsForEveryHeroAction(this: Command, options: { kit?: string; enable?: boolean; disable?: boolean; batch?: string }) {
    if (options.batch !== undefined) {
      refuseWithBatch(options, { kit: "--kit" })
      await runSkillBatch(this, dependencies, options.batch, {
        members: { kit: "text", enable: "flag", disable: "flag" },
        idKey: "kit",
        exclusive: [["enable", "disable"]],
        defaults: options,
        build: (entry) => {
          if ((entry.enable === true) === (entry.disable === true)) {
            throw new CliUsageError("Pass enable or disable, exactly one.")
          }
          return { kit: requiredMember(entry, "kit"), loadsForEveryHero: entry.enable === true }
        },
        send: (api, items) => api.setSkillKitsLoadForEveryHero(items),
        done: "Updated",
      })
      return
    }
    requireSkillKitReference(options.kit ?? "")
    if (options.enable === options.disable) {
      throw new CliUsageError("Pass --enable or --disable, exactly one.")
    }

    const context = createCommandContext(this, dependencies)
    const target = await resolveSkillKit(context.api, options.kit ?? "")
    const kit = await context.api.setSkillKitLoadsForEveryHero(target.id, options.enable === true)

    context.io.stdout(
      context.outputJson
        ? formatJson({ kit })
        : `Skill Kit ${kit.name} (${kit.id}) loads for every Hero: ${kit.loadsForEveryHero === true ? "yes" : "no"}.\n`,
    )
  })

  addJsonOption(
    addSkillBatchOption(kitCommand.command("create"), "{name} or a name")
      .description("Create a custom Skill Kit, or many with --batch.")
      .option("--name <name>", "Name of the new Skill Kit."),
  ).action(async function kitCreateAction(this: Command, options: { name?: string; batch?: string }) {
    if (options.batch !== undefined) {
      refuseWithBatch(options, { name: "--name" })
      await runSkillBatch(this, dependencies, options.batch, {
        members: { name: "text" },
        idKey: "name",
        defaults: {},
        build: (entry) => ({ name: requiredMember(entry, "name") }),
        send: (api, items) => api.createSkillKits(items),
        done: "Created",
      })
      return
    }
    const name = requireOptionValue(options.name, "--name")
    const context = createCommandContext(this, dependencies)
    const kit = await context.api.createSkillKit(name)

    context.io.stdout(context.outputJson ? formatJson({ kit }) : formatSkillKitDetailHuman(kit))
  })

  addJsonOption(
    addSkillBatchOption(kitCommand.command("rename"), "{kit, name}")
      .description("Rename a custom Skill Kit, keeping its id, or many with --batch.")
      .option("--kit <name-or-id>", "Custom Skill Kit name or id.")
      .option("--name <name>", "New Skill Kit name."),
  ).action(async function kitRenameAction(this: Command, options: { kit?: string; name?: string; batch?: string }) {
    if (options.batch !== undefined) {
      refuseWithBatch(options, { kit: "--kit", name: "--name" })
      await runSkillBatch(this, dependencies, options.batch, {
        members: { kit: "text", name: "text" },
        idKey: null,
        defaults: {},
        build: (entry) => ({ kit: requiredMember(entry, "kit"), name: requiredMember(entry, "name") }),
        send: (api, items) => api.renameSkillKits(items),
        done: "Renamed",
      })
      return
    }
    requireSkillKitReference(options.kit ?? "")
    const name = requireOptionValue(options.name, "--name")
    const context = createCommandContext(this, dependencies)
    const kit = await resolveSkillKit(context.api, options.kit ?? "")
    const renamed = await context.api.renameSkillKit(kit.id, name)

    context.io.stdout(context.outputJson ? formatJson({ kit: renamed }) : formatSkillKitDetailHuman(renamed))
  })

  addJsonOption(
    addSkillBatchOption(kitCommand.command("delete"), "{kit, confirmedBoundHeroes?} or a kit")
      .description("Delete a custom Skill Kit, or many with --batch. Requires --yes; pass --confirmed-bound-heroes <n> when Heroes are bound to it.")
      .option("--kit <name-or-id>", "Custom Skill Kit name or id.")
      .option("--confirmed-bound-heroes <n>", "Confirmed count of Heroes bound to this kit (required when any Hero is bound).")
      .option("--yes", "Confirm deletion. Without it nothing is deleted."),
  ).action(async function kitDeleteAction(this: Command, options: { kit?: string; confirmedBoundHeroes?: string; yes?: boolean; batch?: string }) {
    if (options.batch !== undefined) {
      refuseWithBatch(options, { kit: "--kit", confirmedBoundHeroes: "--confirmed-bound-heroes" })
      requireBatchYes(options.yes, "Skill Kits")
      await runSkillBatch(this, dependencies, options.batch, {
        members: { kit: "text", confirmedBoundHeroes: "integer" },
        idKey: "kit",
        defaults: {},
        build: (entry) => ({ kit: requiredMember(entry, "kit"), confirmedBoundHeroCount: entry.confirmedBoundHeroes }),
        send: (api, items) => api.deleteSkillKits(items),
        done: "Deleted",
      })
      return
    }
    requireSkillKitReference(options.kit ?? "")
    const confirmedBoundHeroCount = parseWholeNumberInRange(options.confirmedBoundHeroes, "--confirmed-bound-heroes", 0)
    const context = createCommandContext(this, dependencies)
    const kit = await resolveSkillKit(context.api, options.kit ?? "")

    if (options.yes !== true) {
      throw new CliUsageError(`Refusing to delete Skill Kit ${kit.name} (${kit.id}) without --yes. Nothing was deleted.`)
    }

    await context.api.deleteSkillKit(kit.id, confirmedBoundHeroCount)
    const summary = { id: kit.id, name: kit.name }
    context.io.stdout(context.outputJson ? formatJson({ deleted: summary }) : formatSkillKitDeletedHuman(summary))
  })

  registerSkillsListCommand(kitCommand, dependencies)
  registerBaseSkillsCommands(kitCommand, dependencies)
  registerFilesCommands(kitCommand, dependencies)
  registerEvolutionCommands(kitCommand, dependencies)
}
