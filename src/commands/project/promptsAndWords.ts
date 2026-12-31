import { readFileSync } from "node:fs"
import { readFile } from "node:fs/promises"
import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { emitRecord } from "../../formatters/object"
import { renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { loadStructuredJson } from "../../runtime/inputLoader"
import { addSkillBatchOption, refuseWithBatch, requiredMember, runSkillBatch } from "../skills/batch"

export function registerProjectPromptsAndWordsCommands(project: Command, dependencies: AppDependencies): void {
  addJsonOption(project.command("paths").description("List path reference candidates across projects and vaults.")).action(async function projectPathsAction(
    this: Command,
  ) {
    const context = createCommandContext(this, dependencies)
    emitRecord(context, await context.api.getPathReferenceCandidates())
  })

  const standardWords = project.command("standard-words").description("Inspect and manage project standard words / glossary.")

  addJsonOption(standardWords.command("get").description("Read resolved standard words for a project."))
    .requiredOption("--project-id <id>", "Project id.")
    .option("--refresh", "Force refreshing standard words on the server.")
    .action(async function standardWordsGetAction(this: Command, raw: { projectId: string; refresh?: boolean }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getProjectStandardWords(projectId, raw.refresh === true))
    })

  addJsonOption(standardWords.command("manage").description("Read editable standard words management document for a project."))
    .requiredOption("--project-id <id>", "Project id.")
    .action(async function standardWordsManageAction(this: Command, raw: { projectId: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getProjectStandardWordsManagement(projectId))
    })

  addJsonOption(standardWords.command("save").description("Save editable standard words management document for a project."))
    .requiredOption("--project-id <id>", "Project id.")
    .requiredOption("--from <json-or-file>", "JSON SaveProjectStandardWordsManagementRequestDto payload.")
    .action(async function standardWordsSaveAction(this: Command, raw: { projectId: string; from: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.saveProjectStandardWordsManagement(projectId, body))
    })

  const prompt = project.command("prompt").description("Inspect and manage project prompt files, prompt library, collections, and global prompt metadata.")

  addJsonOption(prompt.command("files").description("List text files in a project directory."))
    .requiredOption("--project-id <id>", "Project id.")
    .option("--path <dir>", "Relative directory path inside the project.")
    .action(async function projectTextFilesAction(this: Command, raw: { projectId: string; path?: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const path = raw.path?.trim() || undefined
      const context = createCommandContext(this, dependencies)
      const list = await context.api.getProjectTextFiles(projectId, path)

      if (context.outputJson) {
        context.io.stdout(formatJson(list))
        return
      }

      const entries = Array.isArray(list.entries) ? (list.entries as Array<Record<string, unknown>>) : []
      if (entries.length === 0) {
        context.io.stdout("No project text files found.\n")
        return
      }

      context.io.stdout(
        `Project text files (${entries.length})\n${renderTable(
          [
            { header: "Name", value: (item) => String(item.name ?? "-") },
            { header: "Path", value: (item) => String(item.relativePath ?? "-") },
            { header: "Kind", value: (item) => String(item.kind ?? "-") },
          ],
          entries,
        )}\n`,
      )
    })

  addJsonOption(prompt.command("library").description("Read the project prompt library."))
    .requiredOption("--project-id <id>", "Project id.")
    .action(async function projectPromptLibraryAction(this: Command, raw: { projectId: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.getPromptLibrary(projectId))
    })

  addJsonOption(
    addSkillBatchOption(
      prompt.command("save").description("Save a prompt file into the project prompt library, or many with --batch."),
      "{file, frontMatter?, body? or bodyFile?, expectedHash?}; --front-matter is the default for the entries",
    ),
  )
    .requiredOption("--project-id <id>", "Project id.")
    .option("--file <name>", "Prompt file name.")
    .option("--front-matter <text>", "Front matter text (optional).")
    .option("--body <text>", "Prompt markdown body text.")
    .option("--body-file <path>", "Read prompt markdown body from a file.")
    .option("--expected-hash <hash>", "Optional expected content hash.")
    .action(async function projectPromptSaveAction(
      this: Command,
      raw: { projectId: string; file?: string; batch?: string; frontMatter?: string; body?: string; bodyFile?: string; expectedHash?: string },
    ) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      if (raw.batch !== undefined) {
        refuseWithBatch(raw, { file: "--file", body: "--body", bodyFile: "--body-file", expectedHash: "--expected-hash" })
        await runSkillBatch(this, dependencies, raw.batch, {
          members: { file: "text", frontMatter: "text", body: "text", bodyFile: "text", expectedHash: "text" },
          idKey: null,
          defaults: { frontMatter: raw.frontMatter },
          build: (entry) => ({
            fileName: requiredMember(entry, "file"),
            frontMatter: (entry.frontMatter as string | undefined) ?? "",
            body: entry.bodyFile !== undefined ? readFileSync(requiredMember(entry, "bodyFile"), "utf8") : ((entry.body as string | undefined) ?? ""),
            expectedHash: (entry.expectedHash as string | undefined)?.trim() || undefined,
          }),
          send: (api, items) => api.saveProjectPrompts(projectId, items),
          done: "Saved",
        })
        return
      }
      const fileName = requireOptionValue(raw.file, "--file")
      const bodyText = raw.bodyFile ? await readFile(requireOptionValue(raw.bodyFile, "--body-file"), "utf8") : (raw.body ?? "")
      const context = createCommandContext(this, dependencies)
      emitRecord(
        context,
        await context.api.saveProjectPrompt(projectId, fileName, {
          frontMatter: raw.frontMatter ?? "",
          body: bodyText,
          expectedHash: raw.expectedHash?.trim() || undefined,
        }),
      )
    })

  addJsonOption(
    addSkillBatchOption(prompt.command("delete").description("Delete a prompt file from the project prompt library, or many with --batch."), "{file, expectedHash}"),
  )
    .requiredOption("--project-id <id>", "Project id.")
    .option("--file <name>", "Prompt file name.")
    .option("--expected-hash <hash>", "Optional expected content hash.")
    .action(async function projectPromptDeleteAction(this: Command, raw: { projectId: string; file?: string; batch?: string; expectedHash?: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      if (raw.batch !== undefined) {
        refuseWithBatch(raw, { file: "--file", expectedHash: "--expected-hash" })
        await runSkillBatch(this, dependencies, raw.batch, {
          members: { file: "text", expectedHash: "text" },
          idKey: null,
          defaults: {},
          build: (entry) => ({ fileName: requiredMember(entry, "file"), expectedHash: requiredMember(entry, "expectedHash") }),
          send: (api, items) => api.deleteProjectPrompts(projectId, items),
          done: "Deleted",
        })
        return
      }
      const fileName = requireOptionValue(raw.file, "--file")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.deleteProjectPrompt(projectId, fileName, raw.expectedHash?.trim() || undefined))
    })

  addJsonOption(prompt.command("collections").description("Save project prompt collections from structured JSON input."))
    .requiredOption("--project-id <id>", "Project id.")
    .requiredOption("--from <json-or-file>", "JSON ReplaceProjectPromptCollectionsRequestDto payload.")
    .action(async function projectPromptCollectionsAction(this: Command, raw: { projectId: string; from: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const body = await loadStructuredJson<Record<string, unknown>>(requireOptionValue(raw.from, "--from"))
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.saveProjectPromptCollections(projectId, body))
    })

  addJsonOption(prompt.command("sync").description("Sync the project prompt library index with files on disk."))
    .requiredOption("--project-id <id>", "Project id.")
    .action(async function projectPromptSyncAction(this: Command, raw: { projectId: string }) {
      const projectId = requireOptionValue(raw.projectId, "--project-id")
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.syncProjectPromptLibrary(projectId))
    })

  addJsonOption(prompt.command("global").description("List global server prompt scenarios."))
    .option("--tag <tag>", "Optional tag filter.")
    .action(async function globalPromptsAction(this: Command, raw: { tag?: string }) {
      const context = createCommandContext(this, dependencies)
      const items = (await context.api.listGlobalPrompts(raw.tag?.trim() || undefined)) as Array<Record<string, unknown>>
      if (context.outputJson) {
        context.io.stdout(formatJson(items))
        return
      }
      if (items.length === 0) {
        context.io.stdout("No global prompts returned.\n")
        return
      }
      context.io.stdout(
        `Global prompts (${items.length})\n${renderTable(
          [
            { header: "ID", value: (item) => String(item.id ?? "-") },
            { header: "Scenario", value: (item) => String(item.scenario ?? "-") },
            { header: "Locale", value: (item) => String(item.locale ?? "-") },
            { header: "Version", value: (item) => String(item.version ?? "-") },
          ],
          items,
        )}\n`,
      )
    })

  addJsonOption(prompt.command("refresh-images").description("Trigger or refresh prompt preview images on the backend."))
    .option("--from <json-or-file>", "Optional JSON PromptImageRefreshRequest payload.")
    .action(async function promptRefreshImagesAction(this: Command, raw: { from?: string }) {
      const body = raw.from ? await loadStructuredJson<Record<string, unknown>>(raw.from) : {}
      const context = createCommandContext(this, dependencies)
      emitRecord(context, await context.api.refreshPromptImages(body))
    })
}
