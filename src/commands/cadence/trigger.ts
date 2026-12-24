import type { Command } from "commander"
import {
  formatCadenceBindingsHuman,
  formatCadenceTriggerFireHuman,
  formatCadenceTriggerHuman,
  formatCadenceTriggerListHuman,
} from "../../formatters/cadence"
import { formatJson } from "../../formatters/json"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { addProjectIdOption, loadDocumentObject, requireProjectId, type ProjectOption } from "./shared"

type IdOptions = ProjectOption & { id: string }

/**
 * The acceptance configuration of a claude-window trigger: wake on a usage snapshot, pass a quota gate, then wait for a person.
 * manualConfirmation must be the last gate and at most one per trigger.
 */
const MANUAL_CONFIRMATION_EXAMPLE = `{
  "name": "Claude window worker",
  "enabled": true,
  "wake": { "type": "usageSnapshotUpdated", "pollMinutes": 15 },
  "gates": [
    { "type": "quota", "window": "five_hour", "minRemainingPercent": 30, "maxMinutesBeforeReset": 60 },
    { "type": "manualConfirmation", "timeoutMinutes": 60, "skipDuringUnattendedHours": true }
  ],
  "decider": { "mode": "none" }
}`

function addIdOption(command: Command, what: string): Command {
  return command.requiredOption("--id <id>", `${what} id.`)
}

async function setEnabled(command: Command, dependencies: AppDependencies, options: IdOptions, enabled: boolean): Promise<void> {
  const context = createCommandContext(command, dependencies)
  const trigger = await context.api.setCadenceTriggerEnabled(requireProjectId(options), requireOptionValue(options.id, "--id"), enabled)
  if (context.outputJson) {
    context.io.stdout(formatJson({ trigger }))
    return
  }
  context.io.stdout(`Trigger ${enabled ? "enabled" : "disabled"}\n${formatCadenceTriggerHuman(trigger)}`)
}

export function registerCadenceTriggerCommands(cadence: Command, dependencies: AppDependencies): void {
  const trigger = cadence
    .command("trigger")
    .description("Manage Cadence triggers: when they wake, which gates they pass, and which HagiTask definitions they fire.")

  addProjectIdOption(addJsonOption(trigger.command("list").description("List the triggers of a project, and the trigger files that could not be used."))).action(
    async function cadenceTriggerListAction(this: Command, options: ProjectOption) {
      const context = createCommandContext(this, dependencies)
      const list = await context.api.listCadenceTriggers(requireProjectId(options))
      context.io.stdout(context.outputJson ? formatJson(list) : formatCadenceTriggerListHuman(list))
    },
  )

  addIdOption(addProjectIdOption(addJsonOption(trigger.command("get").description("Show one trigger, with its wake, gates, decider and bindings."))), "Trigger").action(
    async function cadenceTriggerGetAction(this: Command, options: IdOptions) {
      const context = createCommandContext(this, dependencies)
      const found = await context.api.getCadenceTrigger(requireProjectId(options), requireOptionValue(options.id, "--id"))
      context.io.stdout(context.outputJson ? formatJson({ trigger: found }) : formatCadenceTriggerHuman(found))
    },
  )

  addProjectIdOption(
    addJsonOption(
      trigger
        .command("create")
        .description(
          "Create a trigger from a JSON document: { id?, name, description?, enabled, wake, gates?, decider?, fire?, bindings? }. The server sets schemaVersion and projectId. An empty id is derived from the name. A manualConfirmation gate (timeoutMinutes 1 to 1440, default 60; skipDuringUnattendedHours, default false) must be the last gate, and at most one is allowed. fire.dispatch paces the bindings into sessions: { maxParallel?, spacingSeconds?, jitterSeconds?, order? (binding or shuffle), minRemainingPercent?, maxWaitMinutes? }.",
        ),
    ),
  )
    .requiredOption("--input <file|->", "Trigger JSON file path, or - to read from stdin.")
    .addHelpText(
      "after",
      `\nExample document (a quota gate, then a manual confirmation that waits for a person, skipped in unattended hours):\n${MANUAL_CONFIRMATION_EXAMPLE}\n\nA firing that reaches the manualConfirmation gate waits for \`hagi cadence firing confirm\` or \`cancel\`, or times out.\n`,
    )
    .action(async function cadenceTriggerCreateAction(this: Command, options: ProjectOption & { input: string }) {
      const context = createCommandContext(this, dependencies)
      const created = await context.api.createCadenceTrigger(requireProjectId(options), await loadDocumentObject(options.input))
      context.io.stdout(context.outputJson ? formatJson({ trigger: created }) : `Trigger created\n${formatCadenceTriggerHuman(created)}`)
    })

  addIdOption(
    addProjectIdOption(
      addJsonOption(trigger.command("update").description("Replace a whole trigger from a JSON document, bindings included. To change only the bindings use bind and unbind.")),
    ),
    "Trigger",
  )
    .requiredOption("--input <file|->", "Trigger JSON file path, or - to read from stdin. It replaces the stored trigger.")
    .action(async function cadenceTriggerUpdateAction(this: Command, options: IdOptions & { input: string }) {
      const context = createCommandContext(this, dependencies)
      const updated = await context.api.updateCadenceTrigger(requireProjectId(options), requireOptionValue(options.id, "--id"), await loadDocumentObject(options.input))
      context.io.stdout(context.outputJson ? formatJson({ trigger: updated }) : `Trigger updated\n${formatCadenceTriggerHuman(updated)}`)
    })

  addIdOption(addProjectIdOption(addJsonOption(trigger.command("delete").description("Delete a trigger file. HagiTask definitions it bound are not changed."))), "Trigger").action(
    async function cadenceTriggerDeleteAction(this: Command, options: IdOptions) {
      const context = createCommandContext(this, dependencies)
      const triggerId = requireOptionValue(options.id, "--id")
      await context.api.deleteCadenceTrigger(requireProjectId(options), triggerId)
      context.io.stdout(context.outputJson ? formatJson({ triggerId, deleted: true }) : `Trigger ${triggerId} deleted\n`)
    },
  )

  addIdOption(addProjectIdOption(addJsonOption(trigger.command("enable").description("Enable a trigger so the scheduler evaluates it."))), "Trigger").action(
    async function cadenceTriggerEnableAction(this: Command, options: IdOptions) {
      await setEnabled(this, dependencies, options, true)
    },
  )

  addIdOption(addProjectIdOption(addJsonOption(trigger.command("disable").description("Disable a trigger. Manual runs still work."))), "Trigger").action(
    async function cadenceTriggerDisableAction(this: Command, options: IdOptions) {
      await setEnabled(this, dependencies, options, false)
    },
  )

  addIdOption(
    addProjectIdOption(addJsonOption(trigger.command("bind").description("Bind a HagiTask definition to a trigger. Other bindings are not overwritten."))),
    "Trigger",
  )
    .requiredOption("--task-id <id>", "HagiTask definition id to bind.")
    .option("--disabled", "Add the binding disabled. Without it the binding starts enabled.")
    .action(async function cadenceTriggerBindAction(this: Command, options: IdOptions & { taskId: string; disabled?: boolean }) {
      const context = createCommandContext(this, dependencies)
      const bound = await context.api.bindCadenceTask(
        requireProjectId(options),
        requireOptionValue(options.id, "--id"),
        requireOptionValue(options.taskId, "--task-id"),
        options.disabled ? false : undefined,
      )
      context.io.stdout(context.outputJson ? formatJson({ trigger: bound }) : `Task bound\n${formatCadenceTriggerHuman(bound)}`)
    })

  addIdOption(addProjectIdOption(addJsonOption(trigger.command("unbind").description("Remove one HagiTask binding from a trigger."))), "Trigger")
    .requiredOption("--task-id <id>", "HagiTask definition id to unbind.")
    .action(async function cadenceTriggerUnbindAction(this: Command, options: IdOptions & { taskId: string }) {
      const context = createCommandContext(this, dependencies)
      const unbound = await context.api.unbindCadenceTask(requireProjectId(options), requireOptionValue(options.id, "--id"), requireOptionValue(options.taskId, "--task-id"))
      context.io.stdout(context.outputJson ? formatJson({ trigger: unbound }) : `Task unbound\n${formatCadenceTriggerHuman(unbound)}`)
    })

  addIdOption(addProjectIdOption(addJsonOption(trigger.command("bindings").description("List the bindings of a trigger and whether each definition still exists."))), "Trigger").action(
    async function cadenceTriggerBindingsAction(this: Command, options: IdOptions) {
      const context = createCommandContext(this, dependencies)
      const bindings = await context.api.listCadenceBindings(requireProjectId(options), requireOptionValue(options.id, "--id"))
      context.io.stdout(context.outputJson ? formatJson({ bindings }) : formatCadenceBindingsHuman(bindings))
    },
  )

  addIdOption(
    addProjectIdOption(addJsonOption(trigger.command("run").description("Fire a trigger now, outside its schedule, even when it is disabled. Gates are not evaluated, overlap skip still applies, and the written firing records are printed."))),
    "Trigger",
  ).action(async function cadenceTriggerRunAction(this: Command, options: IdOptions) {
    const context = createCommandContext(this, dependencies)
    const fired = await context.api.fireCadenceTrigger(requireProjectId(options), requireOptionValue(options.id, "--id"))
    context.io.stdout(context.outputJson ? formatJson(fired) : formatCadenceTriggerFireHuman(fired))
  })
}
