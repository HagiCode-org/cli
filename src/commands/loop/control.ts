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
  /** Offers `--note <text>`. */
  takesNote?: boolean
  run: (api: HagiApi, loopId: string, note?: string) => Promise<LoopSummary>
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
  {
    name: "wake",
    description: "Wake a sleeping Loop and start a round. An awake Loop gets the note in its next round. Refused while paused.",
    heading: "Loop woken",
    takesNote: true,
    run: (api, id, note) => api.wakeLoop(id, note),
  },
  {
    name: "sleep",
    description: "Put a Loop to sleep now, or after the running round. Turns a paused Loop on.",
    heading: "Sleep requested",
    run: (api, id) => api.sleepLoop(id),
  },
  { name: "archive", description: "Stop a Loop for good.", heading: "Loop archived", run: (api, id) => api.archiveLoop(id) },
]

export function registerLoopControlCommands(loop: Command, dependencies: AppDependencies): void {
  for (const action of ACTIONS) {
    const command = addLoopIdOption(addJsonOption(loop.command(action.name).description(action.description)))
    if (action.takesNote) {
      command.option("--note <text>", "Message for the round.")
    }
    command.action(async function loopControlAction(this: Command, options: LoopIdOptions & { note?: string }) {
      const loopId = requireLoopId(options)
      const context = createCommandContext(this, dependencies)
      const summary = await action.run(context.api, loopId, options.note)
      context.io.stdout(context.outputJson ? formatJson({ loop: summary }) : `${action.heading}\n${formatLoopSummaryHuman(summary)}`)
    })
  }

  addJsonOption(loop.command("pause-all").description("Pause every Loop.")).action(async function loopPauseAllAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const loops = await context.api.pauseAllLoops()
    context.io.stdout(context.outputJson ? formatJson({ loops }) : formatLoopListHuman(loops))
  })
}
