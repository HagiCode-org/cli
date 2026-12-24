import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatLoopListHuman, formatLoopSummaryHuman } from "../../formatters/loop"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import type { HagiApi } from "../../runtime/hagiApi"
import type { LoopSummary } from "../../runtime/loopTypes"
import { addLoopIdOption, requireLoopId, type LoopIdOptions } from "./shared"

type ControlAction = {
  name: string
  description: string
  heading: string
  run: (api: HagiApi, loopId: string) => Promise<LoopSummary>
}

const ACTIONS: ControlAction[] = [
  { name: "enable", description: "Turn a Loop on. Both stop counters are cleared.", heading: "Loop enabled", run: (api, id) => api.setLoopEnabled(id, true) },
  { name: "disable", description: "Turn a Loop off. A running round finishes first.", heading: "Loop disabled", run: (api, id) => api.setLoopEnabled(id, false) },
  { name: "stop", description: "Pause at once and cancel the controller and the workers of the round.", heading: "Loop stopped", run: (api, id) => api.stopLoopNow(id) },
  {
    name: "run",
    description: 'Start a round now. Skips the interval, "pause until" and the time window, never the quota floor or the repository claim.',
    heading: "Round requested",
    run: (api, id) => api.runLoopNow(id),
  },
  { name: "archive", description: "Stop a Loop for good.", heading: "Loop archived", run: (api, id) => api.archiveLoop(id) },
]

export function registerLoopControlCommands(loop: Command, dependencies: AppDependencies): void {
  for (const action of ACTIONS) {
    addLoopIdOption(addJsonOption(loop.command(action.name).description(action.description))).action(async function loopControlAction(this: Command, options: LoopIdOptions) {
      const loopId = requireLoopId(options)
      const context = createCommandContext(this, dependencies)
      const summary = await action.run(context.api, loopId)
      context.io.stdout(context.outputJson ? formatJson({ loop: summary }) : `${action.heading}\n${formatLoopSummaryHuman(summary)}`)
    })
  }

  addJsonOption(loop.command("pause-all").description("Pause every Loop.")).action(async function loopPauseAllAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const loops = await context.api.pauseAllLoops()
    context.io.stdout(context.outputJson ? formatJson({ loops }) : formatLoopListHuman(loops))
  })
}
