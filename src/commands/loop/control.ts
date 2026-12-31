import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatLoopListHuman, formatLoopSummaryHuman } from "../../formatters/loop"
import { addJsonOption, createCommandContext, type AppDependencies } from "../../runtime/commandContext"
import type { HagiApi } from "../../runtime/hagiApi"
import type { LoopSummary } from "../../runtime/loopTypes"
import { addSkillBatchOption, refuseWithBatch, requiredMember, runSkillBatch, type SkillBatch } from "../skills/batch"
import { addLoopIdOption, requireLoopId, type LoopIdOptions } from "./shared"

type ControlAction = {
  name: string
  description: string
  heading: string
  /** Offers `--note <text>`. */
  takesNote?: boolean
  run: (api: HagiApi, loopId: string, note?: string) => Promise<LoopSummary>
  /** How `--batch` sends the same action for many Loops; absent when the action has no batch form. */
  batch?: Pick<SkillBatch<any>, "build" | "send" | "done">
}

/** The batch of an action that needs nothing but the Loop id. */
function byId(send: (api: HagiApi, loopIds: string[]) => ReturnType<HagiApi["sleepLoops"]>, done: string): ControlAction["batch"] {
  return { build: (entry) => requiredMember(entry, "id"), send, done }
}

function toggle(enabled: boolean): ControlAction["batch"] {
  return {
    build: (entry) => ({ loopId: requiredMember(entry, "id"), enabled }),
    send: (api, items) => api.setLoopsEnabled(items),
    done: enabled ? "Enabled" : "Disabled",
  }
}

const ACTIONS: ControlAction[] = [
  { name: "enable", description: "Turn a Loop on. Both stop counters are cleared.", heading: "Loop enabled", run: (api, id) => api.setLoopEnabled(id, true), batch: toggle(true) },
  { name: "disable", description: "Turn a Loop off. A running round finishes first.", heading: "Loop disabled", run: (api, id) => api.setLoopEnabled(id, false), batch: toggle(false) },
  { name: "stop", description: "Pause at once and cancel the controller and the workers of the round.", heading: "Loop stopped", run: (api, id) => api.stopLoopNow(id) },
  {
    name: "run",
    description: 'Start a round now. Skips the interval, "pause until" and the time window, never the quota floor or the repository claim.',
    heading: "Round requested",
    run: (api, id) => api.runLoopNow(id),
    batch: byId((api, ids) => api.runLoopsNow(ids), "Requested a round for"),
  },
  {
    name: "wake",
    description: "Wake a sleeping Loop and start a round. An awake Loop gets the note in its next round. Refused while paused.",
    heading: "Loop woken",
    takesNote: true,
    run: (api, id, note) => api.wakeLoop(id, note),
    batch: {
      build: (entry) => ({ loopId: requiredMember(entry, "id"), note: entry.note as string | undefined }),
      send: (api, items) => api.wakeLoops(items),
      done: "Woke",
    },
  },
  {
    name: "sleep",
    description: "Put a Loop to sleep now, or after the running round. Turns a paused Loop on.",
    heading: "Sleep requested",
    run: (api, id) => api.sleepLoop(id),
    batch: byId((api, ids) => api.sleepLoops(ids), "Requested sleep for"),
  },
  { name: "archive", description: "Stop a Loop for good.", heading: "Loop archived", run: (api, id) => api.archiveLoop(id), batch: byId((api, ids) => api.archiveLoops(ids), "Archived") },
]

export function registerLoopControlCommands(loop: Command, dependencies: AppDependencies): void {
  for (const action of ACTIONS) {
    const batch = action.batch
    const command = addJsonOption(loop.command(action.name).description(action.description))
    if (batch) {
      addSkillBatchOption(command, action.takesNote ? "a Loop id or {id, note?}; --note is the default note" : "a Loop id or {id}").option("--id <id>", "Loop id.")
    } else {
      addLoopIdOption(command)
    }
    if (action.takesNote) {
      command.option("--note <text>", "Message for the round.")
    }
    command.action(async function loopControlAction(this: Command, options: LoopIdOptions & { note?: string; batch?: string }) {
      if (batch && options.batch !== undefined) {
        refuseWithBatch(options, { id: "--id" })
        await runSkillBatch(this, dependencies, options.batch, {
          members: action.takesNote ? { id: "text", note: "text" } : { id: "text" },
          idKey: "id",
          defaults: options,
          ...batch,
        })
        return
      }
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
