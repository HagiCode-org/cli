import type { Command } from "commander"
import { formatJson } from "../../../formatters/json"
import { releaseLine } from "../../../formatters/resource"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../../runtime/commandContext"
import { CliUsageError } from "../../../runtime/errors"
import { releaseLeaseById } from "../../../runtime/resource/release"
import { lockClock } from "../lock/options"

export function registerResourceReleaseCommand(parent: Command, dependencies: AppDependencies): void {
  addJsonOption(
    parent
      .command("release")
      .description("Give back a lease taken by `resource acquire`, by its lease ID. On the same machine it waits until that holder has exited with 0. Releasing a lease that is already gone is not an error."),
  ).argument("<leaseId>", "Lease ID printed by acquire, for example res-….").action(async function resourceReleaseAction(this: Command, leaseId: string) {
    if (!/^res-[0-9a-f]{32}$/.test(leaseId.trim())) {
      throw new CliUsageError("A lease ID looks like res- followed by 32 hexadecimal characters, as acquire prints it.")
    }

    const context = createCommandContext(this, dependencies)
    const outcome = await releaseLeaseById(context.api, leaseId.trim(), { env: context.env, clock: lockClock(dependencies) })
    if (context.outputJson) {
      context.io.stdout(formatJson(outcome))
      return
    }

    context.io.stdout(
      outcome.found ? `${releaseLine(outcome.leaseId, outcome.state ?? "released")}\n` : `Lease ${outcome.leaseId} is not held or queued on this machine; nothing to release.\n`,
    )
  })
}
