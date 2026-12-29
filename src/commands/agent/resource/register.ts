import type { Command } from "commander"
import { formatJson } from "../../../formatters/json"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../../runtime/commandContext"
import { CliUsageError } from "../../../runtime/errors"
import { parsePoolAmount } from "../../../runtime/resource/amounts"
import { addProjectResource, assertDisplayText, parseTagOptions, projectResourceFile, type ParserEntry, type ReportAgentEntry } from "../../../runtime/resource/register"
import { assertResourceName } from "../../../runtime/resource/definitions"
import { collectRepeatable, currentWorkingDirectory } from "./shared"

type RegisterOptions = {
  type?: string
  scope?: string
  system?: boolean
  request?: string[]
  pin?: boolean
  concurrency?: string
  perHour?: string
  field?: string[]
  requiredField?: string[]
  parser?: string[]
  displayName?: string
  description?: string
  tag?: string[]
  json?: boolean
}

/** Splits `--request memory=8GiB,cpu=4` (or repeated flags) into pool and amount text. */
export function parseRequestOptions(values: readonly string[]): Record<string, string> {
  const request: Record<string, string> = {}
  for (const value of values) {
    for (const part of value.split(",")) {
      const trimmed = part.trim()
      if (trimmed.length === 0) continue
      const index = trimmed.indexOf("=")
      if (index <= 0 || index === trimmed.length - 1) {
        throw new CliUsageError(`--request '${trimmed}' is not pool=amount, for example memory=8GiB or cpu=4.`)
      }
      request[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1).trim()
    }
  }
  return request
}

/** `name=description` for a report field. The description is required. */
export function parseFieldOption(value: string, flag: string): ReportAgentEntry {
  const index = value.indexOf("=")
  if (index <= 0) throw new CliUsageError(`${flag} '${value}' is not name=description, for example failed-cases=which cases failed and why.`)
  return { name: value.slice(0, index).trim(), description: value.slice(index + 1).trim(), required: false }
}

/** `kind=glob` for a parser, for example trx=**\/TestResults/*.trx. */
export function parseParserOption(value: string): ParserEntry {
  const index = value.indexOf("=")
  if (index <= 0) throw new CliUsageError(`--parser '${value}' is not kind=glob, for example trx=**/TestResults/*.trx.`)
  return { kind: value.slice(0, index).trim(), path: value.slice(index + 1).trim() }
}

function parseInteger(raw: string | undefined, flag: string): number | undefined {
  if (raw === undefined) return undefined
  if (!/^\d+$/.test(raw.trim())) throw new CliUsageError(`${flag} must be a whole number, 0 for no limit.`)
  return Number(raw.trim())
}

export function registerResourceRegisterCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(
    parent
      .command("register")
      .description(
        "Register a resource. Without --system it is a project resource: it is written to .hagicode/resources.yaml of this repository and applies at once. " +
          "With --system it is a host or global resource, which stays pending until it is confirmed on the web page; the CLI cannot confirm it.",
      )
      .argument("<name>", "Resource name, for example domain-test."),
  )
    .option("--type <type>", "exclusive (one holder at a time, the default) or rate.")
    .option("--scope <scope>", "Project: directory (default) or project. With --system: host (default) or global.")
    .option("--system", "Register a host or global resource with the server. It stays pending until confirmed on the web page.")
    .option("--request <pool=amount>", "Amount each run asks for, for example memory=8GiB or cpu=4. Repeatable, or comma-separated.", collectRepeatable, [])
    .option("--pin", "Always use the definition's amounts, even when history suggests another memory.")
    .option("--concurrency <n>", "Rate resources: most leases at once, 0 for no limit.")
    .option("--per-hour <n>", "Rate resources: most grants per sliding hour, 0 for no limit.")
    .option("--field <name=description>", "A report field the applicant fills in. Repeatable. Declaring any field replaces the default three.", collectRepeatable, [])
    .option("--required-field <name=description>", "A report field that must be filled in. Repeatable.", collectRepeatable, [])
    .option("--parser <kind=glob>", "A result parser: trx or junit, and the glob of its files. Repeatable.", collectRepeatable, [])
    .option("--display-name <text>", "A name people read; the resource is still claimed by <name>.")
    .option("--description <text>", "What the resource is and when to use it.")
    .option("--tag <tag>", "A label to find the resource by. Repeatable, or comma-separated.", collectRepeatable, [])
    .action(async function resourceRegisterAction(this: Command, name: string, options: RegisterOptions) {
      assertResourceName(name)
      const type = options.type ?? "exclusive"
      if (type !== "exclusive" && type !== "rate") throw new CliUsageError("--type must be exclusive or rate.")
      const reportAgent: ReportAgentEntry[] = [
        ...(options.field ?? []).map((value) => parseFieldOption(value, "--field")),
        ...(options.requiredField ?? []).map((value) => ({ ...parseFieldOption(value, "--required-field"), required: true })),
      ]
      const parsers = (options.parser ?? []).map(parseParserOption)
      const request = parseRequestOptions(options.request ?? [])
      assertDisplayText(options.displayName, options.description)
      const tags = parseTagOptions(options.tag ?? [])
      const display = { displayName: options.displayName?.trim(), description: options.description?.trim(), tags }
      const context = createCommandContext(this, dependencies)

      if (options.system) {
        const scope = options.scope ?? "host"
        if (scope !== "host" && scope !== "global") throw new CliUsageError("--system registers a host or global resource: use --scope host or --scope global.")
        const amounts = Object.fromEntries(Object.entries(request).map(([pool, amount]) => [pool, parsePoolAmount(pool, amount, "--request")]))
        const definition = await context.api.registerResource({
          name,
          type,
          scope,
          request: amounts,
          pin: options.pin === true,
          concurrency: parseInteger(options.concurrency, "--concurrency"),
          perHour: parseInteger(options.perHour, "--per-hour"),
          reportFields: reportAgent,
          parsers,
          ...display,
        })
        if (context.outputJson) {
          context.io.stdout(formatJson(definition))
          return
        }
        context.io.stdout(
          `Registered ${scope} resource ${name} as pending. It takes part in scheduling only after it is confirmed on the web page.\n`,
        )
        return
      }

      const scope = options.scope ?? "directory"
      if (scope !== "directory" && scope !== "project") {
        throw new CliUsageError("A project resource is directory or project scope. Host and global resources need --system.")
      }

      const topLevel = currentWorkingDirectory()
      const file = projectResourceFile(topLevel)
      const result = addProjectResource(file, {
        name,
        type,
        scope,
        request,
        pin: options.pin === true,
        concurrency: parseInteger(options.concurrency, "--concurrency"),
        perHour: parseInteger(options.perHour, "--per-hour"),
        reportAgent,
        parsers,
        ...display,
      })
      if (context.outputJson) {
        context.io.stdout(formatJson({ name, type, scope, file, created: result.created }))
        return
      }
      context.io.stdout(`${result.created ? "Created" : "Registered"} ${name} in ${file}. It applies at once; commit the file to share it with other checkouts.\n`)
    })
}
