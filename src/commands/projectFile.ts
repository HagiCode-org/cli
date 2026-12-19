import type { Command } from "commander"
import path from "node:path"
import { formatJson } from "../formatters/json"
import { addJsonOption, type AppDependencies } from "../runtime/commandContext"
import { CliUsageError } from "../runtime/errors"
import { formatFindings } from "../runtime/manifest/findings"
import {
  applyProjectFileChange,
  assertProjectFileValid,
  loadProjectFile,
  PROJECT_FILE_RELATIVE_PATH,
  settingProblem,
  summarizeProjectFile,
  type ProjectFileSummary,
  type SetProjectFileInput,
} from "../runtime/manifest/projectFile"
import { writeYamlFile } from "../runtime/manifest/yamlFile"
import { addRootOption, addWriteOptions, finishWithFindings, manifestContext, resolveRootOption } from "./manifest/shared"

const ROOT_HELP = "Repository directory that holds (or will hold) .hagicode/project.yaml. Default: the current directory; parent directories are not searched."

function collect(value: string, previous: string[]): string[] {
  return [...previous, value]
}

function formatKit(id: string, settings: Record<string, string> | undefined): string {
  const pairs = Object.entries(settings ?? {}).map(([key, value]) => `${key}=${value}`)
  return pairs.length > 0 ? `${id} (${pairs.join(", ")})` : id
}

/** Parses `kit:key=value` (the value may be empty to remove the setting). */
function parseKitSetting(text: string): { kit: string; key: string; value: string } {
  const match = /^([^:=\s]+):([^=\s]+)=(.*)$/.exec(text.trim())
  if (!match) {
    throw new CliUsageError(`--kit-setting expects <kit-id>:<key>=<value>, got "${text}".`)
  }
  const [, kit, key, value] = match
  const problem = value === "" ? undefined : settingProblem(key, value)
  if (problem) {
    throw new CliUsageError(problem)
  }
  return { kit, key, value }
}

export function formatProjectFileHuman(summary: ProjectFileSummary): string {
  const lines = [`Project file: ${summary.file}${summary.exists ? "" : " (missing)"}`]
  if (summary.exists) {
    lines.push(`  name: ${summary.name ?? "-"}`, `  icon: ${summary.icon ?? "-"}`, `  skillKits: ${summary.skillKits.length > 0 ? summary.skillKits.map((id) => formatKit(id, summary.skillKitSettings[id])).join(", ") : "-"}`)
  }
  const findings = summary.findings.length > 0 ? `\n${formatFindings(summary.findings)}\n` : ""
  return `${lines.join("\n")}\n${findings}`
}

export function registerProjectFileCommands(program: Command, dependencies: AppDependencies): void {
  const projectFile = program
    .command("project-file")
    .description("Read and edit a repository's .hagicode/project.yaml (name, icon, skillKits) directly on disk. No backend is needed; every write validates first and leaves the file untouched on failure.")

  addRootOption(addJsonOption(projectFile.command("show").description("Show the values the server would use, and any value it would silently drop.")), ROOT_HELP).action(function projectFileShow(this: Command, options: { root?: string }) {
    const context = manifestContext(this, dependencies)
    const root = resolveRootOption(options.root)
    const summary = summarizeProjectFile(root, loadProjectFile(root))
    context.io.stdout(context.outputJson ? formatJson(summary) : formatProjectFileHuman(summary))
  })

  addRootOption(addJsonOption(projectFile.command("validate").description("Validate the file. Exits 30 when a value is unusable (the server would drop it without a message). A missing file is valid.")), ROOT_HELP).action(function projectFileValidate(this: Command, options: { root?: string }) {
    const context = manifestContext(this, dependencies)
    const root = resolveRootOption(options.root)
    const summary = summarizeProjectFile(root, loadProjectFile(root))
    finishWithFindings(context, summary, formatProjectFileHuman(summary), PROJECT_FILE_RELATIVE_PATH)
  })

  addRootOption(
    addWriteOptions(
      projectFile
        .command("set")
        .description("Change name, icon or skillKits. Creates the file when it is missing. Only the keys you change are touched; other keys and comments stay.")
        .option("--name <name>", "Project name (at most 200 characters, no control characters).")
        .option("--clear-name", "Remove name.")
        .option("--icon <path>", "Icon: an existing .avif, .png, .webp or .svg file inside the repository, relative to its root.")
        .option("--clear-icon", "Remove icon.")
        .option("--skill-kit <id>", "Replace skillKits with these Kit ids. Repeatable.", collect, [])
        .option("--add-skill-kit <id>", "Add a Kit id. Repeatable.", collect, [])
        .option("--remove-skill-kit <id>", "Remove a Kit id. Repeatable.", collect, [])
        .option("--clear-skill-kits", "Remove skillKits.")
        .option("--kit-setting <kit:key=value>", "Set one setting of a declared Kit, such as hagicode-extend:workflow=local-hub-source; an empty value removes it. Repeatable.", collect, []),
    ),
    ROOT_HELP,
  ).action(function projectFileSet(
    this: Command,
    options: { root?: string; name?: string; clearName?: boolean; icon?: string; clearIcon?: boolean; skillKit: string[]; addSkillKit: string[]; removeSkillKit: string[]; clearSkillKits?: boolean; kitSetting: string[] },
  ) {
    const input: SetProjectFileInput = {
      name: options.name,
      clearName: options.clearName,
      icon: options.icon,
      clearIcon: options.clearIcon,
      skillKits: options.skillKit.length > 0 ? options.skillKit : undefined,
      addSkillKits: options.addSkillKit,
      removeSkillKits: options.removeSkillKit,
      clearSkillKits: options.clearSkillKits,
      kitSettings: options.kitSetting.map(parseKitSetting),
    }
    const hasChange = input.name !== undefined || input.clearName || input.icon !== undefined || input.clearIcon || input.skillKits !== undefined || input.addSkillKits!.length > 0 || input.removeSkillKits!.length > 0 || input.clearSkillKits || input.kitSettings!.length > 0
    if (!hasChange) {
      throw new CliUsageError("Provide at least one change: --name, --clear-name, --icon, --clear-icon, --skill-kit, --add-skill-kit, --remove-skill-kit, --clear-skill-kits, --kit-setting.")
    }
    if ((input.name !== undefined && input.clearName) || (input.icon !== undefined && input.clearIcon)) {
      throw new CliUsageError("A value and its --clear option cannot be used together.")
    }
    if (input.skillKits !== undefined && (input.addSkillKits!.length > 0 || input.removeSkillKits!.length > 0 || input.clearSkillKits)) {
      throw new CliUsageError("--skill-kit replaces the whole list; do not combine it with --add-skill-kit, --remove-skill-kit or --clear-skill-kits.")
    }

    const context = manifestContext(this, dependencies)
    const root = resolveRootOption(options.root)
    const file = loadProjectFile(root)
    applyProjectFileChange(file.document, input)
    assertProjectFileValid(file.document, root)
    if (!context.dryRun) {
      writeYamlFile(file)
    }
    const summary = summarizeProjectFile(root, { ...file, exists: true })
    if (context.outputJson) {
      context.io.stdout(formatJson({ ...summary, written: !context.dryRun }))
      return
    }
    context.io.stdout(`${context.dryRun ? "Dry run, nothing written. " : "Saved. "}${path.join(".hagicode", "project.yaml")}\n${formatProjectFileHuman(summary)}`)
  })
}
