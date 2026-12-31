import type { Command } from "commander"
import { formatDataSetListHuman } from "../formatters/data"
import { formatJson } from "../formatters/json"
import { createCommandContext, type AppDependencies } from "../runtime/commandContext"
import { registerDataLedgerCommands } from "./data/ledger"
import { addScopeOptions, resolveScope, type ScopeOptions } from "./data/shared"
import { registerDataStateCommands } from "./data/state"
import { registerDataTableCommands } from "./data/table"

/** `hagi data`: ledgers, run states and tables of a data vault. Every write goes through the backend. */
export function registerDataCommands(program: Command, dependencies: AppDependencies): void {
  const data = program
    .command("data")
    .description("Structured data in a data vault: ledgers (what was done), run states (where to resume) and tables. The files may be read directly; write only with these commands.")

  addScopeOptions(data.command("list").description("List datasets: of every project, or of --project or --shared."))
    .action(async function dataListAction(this: Command, options: ScopeOptions) {
      const context = createCommandContext(this, dependencies)
      const list = await context.api.listDataSets(resolveScope(options, context.env, false))
      context.io.stdout(context.outputJson ? formatJson(list) : formatDataSetListHuman(list))
    })

  registerDataLedgerCommands(data, dependencies)
  registerDataStateCommands(data, dependencies)
  registerDataTableCommands(data, dependencies)
}
