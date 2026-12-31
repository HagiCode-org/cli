import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatHeroDeletedHuman } from "../../formatters/hero"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { loadHero } from "../../runtime/heroLookup"
import { addHeroBatchOption, readEntry, runHeroBatch } from "./batch"

export function registerHeroDeleteCommand(hero: Command, dependencies: AppDependencies): void {
  addJsonOption(
    addHeroBatchOption(hero.command("delete"), "a Hero name or id, or {hero}")
      .description("Delete one Hero, or many with --batch. It also removes persona files and scenario membership, so --yes is required.")
      .option("--hero <name-or-id>", "The Hero to delete, by name or id.")
      .option("--yes", "Confirm the deletion. Without it nothing is deleted."),
  ).action(async function heroDeleteAction(this: Command, options: { hero?: string; yes?: boolean; batch?: string }) {
    if (options.batch !== undefined) {
      if (options.hero !== undefined) {
        throw new CliUsageError("--hero cannot be used with --batch: put the Heroes in the entries.")
      }
      if (options.yes !== true) {
        throw new CliUsageError("Refusing to delete a batch of Heroes without --yes. Nothing was deleted.")
      }
      await runHeroBatch(this, dependencies, options.batch, {
        build: (raw) => String(readEntry(raw, { hero: "text" }, "hero").hero ?? ""),
        send: (api, heroes) => api.deleteHeroes(heroes),
        done: "Deleted",
      })
      return
    }
    if (options.hero === undefined) {
      throw new CliUsageError("Missing required option: --hero (or --batch).")
    }

    const context = createCommandContext(this, dependencies)
    const target = await loadHero(context.api, options.hero)
    const summary = { heroId: target.id ?? "", name: target.name }

    if (options.yes !== true) {
      throw new CliUsageError(`Refusing to delete Hero ${summary.name} (${summary.heroId}) without --yes. Nothing was deleted.`)
    }

    await context.api.deleteHero(summary.heroId)
    context.io.stdout(context.outputJson ? formatJson({ deleted: summary }) : formatHeroDeletedHuman(summary))
  })
}
