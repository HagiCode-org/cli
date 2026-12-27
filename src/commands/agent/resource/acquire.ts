import type { Command } from "commander"
import { createCommandContext, onProcessInterrupt, type AppDependencies } from "../../../runtime/commandContext"
import { CliCommandExitError, CliUsageError } from "../../../runtime/errors"
import { acquireResource, ACQUIRE_MAX_TIMEOUT_SECONDS } from "../../../runtime/resource/acquire"
import { lockClock, parseWholeSeconds } from "../lock/options"
import { claimFromOptions, collectRepeatable } from "./shared"
import { workingTreeTopLevel } from "../../../runtime/resource/fingerprint"
import { realpathSync } from "node:fs"

type ResourceAcquireOptions = { timeout?: string; with?: string[]; memory?: string; cpu?: string; scope?: string; variant?: string; json?: boolean; callback?: boolean }

export function registerResourceAcquireCommand(parent: Command, dependencies: AppDependencies): void {
  parent
    .command("acquire")
    .description(
      "Take shared resources and hold them until `resource release <leaseId>`. The command waits in the queue, prints the lease ID, " +
        "and keeps renewing the lease. Run it in the background and watch it. A signal stops it without releasing the lease.",
    )
    .argument("<name>", "Resource name, for example domain-test.")
    .option("--timeout <seconds>", "Give up waiting in the queue after this many seconds, 900 by default and at most 86400 (exit 31; the queue entry is released).")
    .option("--callback", "Do not wait when queued: exit 33; end your turn and the session is woken to run the same command again. Not with --timeout.")
    .option("--with <name>", "Also take this resource, granted together with the first one. Repeatable.", collectRepeatable, [])
    .option("--memory <amount>", "Memory asked for, for example 8GiB.")
    .option("--cpu <count>", "CPU count asked for.")
    .option("--scope <scope>", "Scope of the resource: directory, project, host or global. Absent means the definition's scope.")
    .option("--variant <name>", "Group the lease under this variant. Absent means default.")
    .option("--json", "On grant, print the lease and its guidance as JSON on stdout. The lines on stderr are unchanged.")
    .action(async function resourceAcquireAction(this: Command, name: string, options: ResourceAcquireOptions) {
      const timeoutSeconds = parseWholeSeconds(options.timeout, "--timeout", 1)
      if (timeoutSeconds !== undefined && timeoutSeconds > ACQUIRE_MAX_TIMEOUT_SECONDS) {
        throw new CliUsageError(`--timeout must be ${ACQUIRE_MAX_TIMEOUT_SECONDS} seconds or less.`)
      }
      const claim = claimFromOptions(options)
      const context = createCommandContext(this, dependencies)
      const result = await acquireResource(
        { name, with: options.with ?? [], scope: claim.scope, amounts: claim.amounts, variant: claim.variant, timeoutSeconds, callback: options.callback === true, json: options.json === true },
        {
          api: context.api,
          env: context.env,
          cwd: process.cwd(),
          clock: lockClock(dependencies),
          stdout: (text) => context.io.stdout(text),
          stderr: (text) => context.io.stderr(text),
          topLevel: (directory) => workingTreeTopLevel(directory, (path) => realpathSync(path)),
          onInterrupt: dependencies.onInterrupt ?? onProcessInterrupt,
        },
      )
      if (result.exitCode !== 0) {
        if (result.message) context.io.stderr(`hagi-resource: ${result.message}\n`)
        throw new CliCommandExitError("", result.exitCode, { reported: true })
      }
    })
}
