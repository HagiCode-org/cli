import type { Command } from "commander"
import { formatJson } from "../../../formatters/json"
import { formatResourceDefinition, formatResourceList, formatRunHistory, formatReportResult } from "../../../formatters/resource"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../../runtime/commandContext"
import { CliUsageError } from "../../../runtime/errors"
import { assertResourceName } from "../../../runtime/resource/definitions"
import { parseTagOptions } from "../../../runtime/resource/register"
import { collectRepeatable, parseBoundedInteger, resourceScopeContext } from "./shared"

type VariantOptions = { variant?: string }

/** `resource list`, `show`, `history`, `report`: the read and report commands of the resource group (design D11). */
export function registerResourceInspectCommands(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(parent.command("list").description("List the resource definitions that apply here: project files, host and global definitions, and their status."))
    .option("--tag <tag>", "Only resources with this tag. Repeatable, or comma-separated: a resource needs one of them.", collectRepeatable, [])
    .action(async function resourceListAction(this: Command, options: { tag?: string[] }) {
      const wanted = parseTagOptions(options.tag ?? []).map((tag) => tag.toLowerCase())
      const context = createCommandContext(this, dependencies)
      const all = await context.api.listResources(resourceScopeContext(context.env))
      const list =
        wanted.length === 0 ? all : { ...all, resources: all.resources.filter((resource) => resource.tags.some((tag) => wanted.includes(tag.toLowerCase()))) }
      if (!context.outputJson && wanted.length > 0 && list.resources.length === 0) {
        context.io.stdout(`No resource has the tag ${wanted.join(" or ")}.\n`)
        return
      }
      context.io.stdout(context.outputJson ? formatJson(list) : formatResourceList(list))
    })

  addJsonOption(
    parent
      .command("show")
      .description("Show one resource definition: its scope, request, report fields, suggested memory and run-time estimates from history.")
      .argument("<name>", "Resource name."),
  )
    .option("--variant <name>", "Read the history of this variant. Absent means default.")
    .action(async function resourceShowAction(this: Command, name: string, options: VariantOptions) {
      assertResourceName(name)
      if (options.variant !== undefined) assertResourceName(options.variant)
      const context = createCommandContext(this, dependencies)
      const resource = await context.api.getResource({ name, ...resourceScopeContext(context.env), variant: options.variant })
      context.io.stdout(context.outputJson ? formatJson(resource) : formatResourceDefinition(resource))
    })

  addJsonOption(
    parent.command("history").description("List the finished runs of one resource, newest first, with the memory suggestion and the run-time estimates.").argument("<name>", "Resource name."),
  )
    .option("--variant <name>", "Read the history of this variant. Absent means default.")
    .option("--limit <n>", "How many runs to list, 1 to 50 (default 50).")
    .action(async function resourceHistoryAction(this: Command, name: string, options: VariantOptions & { limit?: string }) {
      assertResourceName(name)
      if (options.variant !== undefined) assertResourceName(options.variant)
      const limit = parseBoundedInteger(options.limit, "--limit", 1, 50)
      const context = createCommandContext(this, dependencies)
      const history = await context.api.listResourceRuns({ resourceName: name, ...resourceScopeContext(context.env), variant: options.variant, limit })
      context.io.stdout(context.outputJson ? formatJson(history) : formatRunHistory(name, history))
    })

  addJsonOption(
    parent
      .command("report")
      .description(
        "Report what a run found, against its lease: key=value pairs, for example purpose=regression. A name the resource does not declare is refused, " +
          "and the refusal lists the fields it accepts. A later value of the same name replaces the earlier one. It may be sent before or after the run ends.",
      )
      .argument("<leaseId>", "Lease ID printed when the run or acquire was granted.")
      .argument("<fields...>", "One or more key=value pairs. The value may contain '='; the key ends at the first '='."),
  ).action(async function resourceReportAction(this: Command, leaseId: string, fields: string[]) {
    const parsed: Record<string, string> = {}
    for (const field of fields) {
      const index = field.indexOf("=")
      if (index <= 0) {
        throw new CliUsageError(`'${field}' is not key=value. Write the name, then '=', then the value, for example purpose=regression.`)
      }
      parsed[field.slice(0, index).trim()] = field.slice(index + 1)
    }

    const context = createCommandContext(this, dependencies)
    const result = await context.api.reportResourceRun({ leaseId: leaseId.trim(), fields: parsed })
    context.io.stdout(context.outputJson ? formatJson({ leaseId, fields: parsed, ...result }) : formatReportResult(leaseId, parsed, result))
  })
}
