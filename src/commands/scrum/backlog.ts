import type { Command } from "commander"
import { formatScrumItemsHuman } from "../../formatters/scrum"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, normalizeOptionalString, type AppDependencies } from "../../runtime/commandContext"
import { parseScrumArchiveFilter, parseScrumOwnerFilter } from "./options"
import { parseScrumDate } from "./writeSupport"

type ScrumBacklogOptions = {
  milestone?: string
  status?: string
  owner?: string
  archive?: string
  dueFrom?: string
  dueTo?: string
  overdue?: boolean
  json?: boolean
}

/** `hagi scrum backlog`: the items, filtered. Archived items are hidden unless `--archive archived|all`. */
export function registerScrumBacklogCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(parent.command("backlog").description("List backlog items. Archived items are hidden unless --archive says otherwise."))
    .option("--milestone <id>", "Only items of this milestone.")
    .option("--status <status>", "Only items in this status (draft, ready, todo, in-progress, in-review, blocked or closed).")
    .option("--owner <owner>", "Only items this party holds: none, human:<id> or agent:<id>.")
    .option("--archive <filter>", "active (the default), archived or all.")
    .option("--due-from <date>", "Only items due on or after this date (yyyy-MM-dd). Items without a due date are left out.")
    .option("--due-to <date>", "Only items due on or before this date (yyyy-MM-dd). Items without a due date are left out.")
    .option("--overdue", "Only open items whose due date has passed.")
    .action(async function scrumBacklogAction(this: Command, options: ScrumBacklogOptions) {
      const context = createCommandContext(this, dependencies)
      const items = await context.api.listScrumItems({
        milestoneId: normalizeOptionalString(options.milestone),
        status: normalizeOptionalString(options.status),
        owner: parseScrumOwnerFilter(normalizeOptionalString(options.owner)),
        archive: parseScrumArchiveFilter(normalizeOptionalString(options.archive)),
        dueFrom: parseScrumDate(options.dueFrom, "--due-from"),
        dueTo: parseScrumDate(options.dueTo, "--due-to"),
        overdueOnly: options.overdue === true,
      })

      context.io.stdout(context.outputJson ? formatJson(items) : formatScrumItemsHuman(items))
    })
}
