import { Command, Option } from "commander"
import { formatJson } from "../../formatters/json"
import { renderKeyValueTable, renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliNotFoundError, CliOperationFailedError, CliUsageError } from "../../runtime/errors"
import { addSessionBatchOption, refuseSessionOptions, requireText, runSessionBatch } from "./batch"

export type SessionControlCommandOptions = {
  label: string
  includeOpenSpec?: boolean
  includePause?: boolean
}

function parseNonNegativeWholeNumber(raw: string, flag: string): number {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) {
    throw new CliUsageError(`${flag} must be a non-negative whole number.`)
  }
  return Number(trimmed)
}

function parsePositiveWholeNumber(raw: string, flag: string): number {
  const value = parseNonNegativeWholeNumber(raw, flag)
  if (value <= 0) {
    throw new CliUsageError(`${flag} must be a positive whole number.`)
  }
  return value
}

/**
 * Registers shared runtime/session control commands (`cancel`, `queue`, `process`, `workspace`) on `chat`, `proposal`,
 * and `hagitask` so every session family exposes the same lifecycle and inspection controls without duplicated code.
 */
export function registerSessionControlCommands(
  parent: Command,
  dependencies: AppDependencies,
  options: SessionControlCommandOptions,
): void {
  addJsonOption(parent.command("cancel").description(`Cancel an active ${options.label} run.`))
    .requiredOption("--session-id <id>", "Session id to cancel.")
    .action(async function sessionCancelAction(this: Command, raw: { sessionId: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      const result = await context.api.cancelSession(sessionId)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
        return
      }

      context.io.stdout(
        renderKeyValueTable([
          ["sessionId", result.sessionId],
          ["status", result.status],
          ["cancelledAt", result.cancelledAt ?? "-"],
          ["runId", result.runId ?? undefined],
        ]) + "\n",
      )
    })

  if (options.includePause) {
    addJsonOption(parent.command("pause").description(`Pause an active ${options.label} run.`))
      .requiredOption("--session-id <id>", "Session id to pause.")
      .action(async function sessionPauseAction(this: Command, raw: { sessionId: string }) {
        const sessionId = requireOptionValue(raw.sessionId, "--session-id")
        const context = createCommandContext(this, dependencies)
        const result = await context.api.pauseSession(sessionId)

        if (context.outputJson) {
          context.io.stdout(formatJson(result))
          return
        }

        context.io.stdout(
          renderKeyValueTable([
            ["sessionId", result.sessionId],
            ["status", result.status],
            ["pausedAt", result.pausedAt ?? "-"],
            ["runId", result.runId ?? undefined],
          ]) + "\n",
        )
      })
  }

  const queue = parent.command("queue").description(`Inspect and manage queued or scheduled messages of a ${options.label}.`)

  addJsonOption(queue.command("status").description("Read processing status, queued messages, and scheduled messages."))
    .requiredOption("--session-id <id>", "Session id to inspect.")
    .action(async function queueStatusAction(this: Command, raw: { sessionId: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      const status = await context.api.getSessionProcessingStatus(sessionId)

      if (context.outputJson) {
        context.io.stdout(formatJson(status))
        return
      }

      const summary = renderKeyValueTable([
        ["sessionId", status.sessionId],
        ["isProcessing", status.isProcessing ? "yes" : "no"],
        ["queuedMessageCount", String(status.queuedMessageCount)],
        ["scheduledMessageCount", String(status.scheduledMessageCount)],
        ["processingStartedAt", status.processingStartedAt ?? undefined],
      ])
      const queuedRows = status.queueMessages ?? []
      const queuedTable =
        queuedRows.length > 0
          ? `\nQueued (${queuedRows.length})\n${renderTable(
              [
                { header: "Index", value: (item) => String(item.index) },
                { header: "Can Steer", value: (item) => (item.canSteer ? "yes" : "no") },
                { header: "Execution ID", value: (item) => item.executionMessageId ?? "-" },
                { header: "Preview", value: (item) => item.contentPreview },
              ],
              queuedRows,
            )}`
          : ""
      const scheduledRows = status.scheduledMessages ?? []
      const scheduledTable =
        scheduledRows.length > 0
          ? `\nScheduled (${scheduledRows.length})\n${renderTable(
              [
                { header: "Index", value: (item) => String(item.index) },
                { header: "Execution ID", value: (item) => item.executionMessageId ?? "-" },
                { header: "Preview", value: (item) => item.contentPreview },
              ],
              scheduledRows,
            )}`
          : ""
      context.io.stdout(`${summary}${queuedTable}${scheduledTable}\n`)
    })

  addSessionBatchOption(
    addJsonOption(queue.command("cancel-pending").description("Cancel queued pending messages by queue index.")),
    '{"sessionId"?, "index"}; --session-id applies to entries without it. Every index is a position in the queue as it is now',
  )
    .option("--session-id <id>", "Session id (required without --batch).")
    .option("--index <n>", "0-based queue index to cancel (required without --batch).")
    .action(async function queueCancelPendingAction(this: Command, raw: { sessionId?: string; index?: string; batch?: string }) {
      if (raw.batch !== undefined) {
        refuseSessionOptions(raw, { index: "--index" })
        await runSessionBatch(this, dependencies, raw.batch, {
          idKey: "index",
          members: { sessionId: "text", index: "revision" },
          defaults: { sessionId: raw.sessionId },
          build: (entry) => ({
            sessionId: requireText(entry, "sessionId"),
            queueIndex: parseNonNegativeWholeNumber(requireText(entry, "index"), '"index"'),
          }),
          send: (api, entries) => api.cancelPendingMessages(entries),
          done: "Cancelled",
        })
        return
      }
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const index = parseNonNegativeWholeNumber(requireOptionValue(raw.index, "--index"), "--index")
      const context = createCommandContext(this, dependencies)
      const result = await context.api.cancelPendingMessage(sessionId, index)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else {
        context.io.stdout(
          renderKeyValueTable([
            ["sessionId", result.sessionId],
            ["success", result.success ? "yes" : "no"],
            ["queueIndex", String(result.queueIndex)],
            ["remainingCount", String(result.remainingCount)],
            ["message", result.message],
          ]) + "\n",
        )
      }

      if (!result.success) {
        throw new CliOperationFailedError(result.message || `Failed to cancel pending message at index ${index}.`)
      }
    })

  addSessionBatchOption(
    addJsonOption(queue.command("cancel-scheduled").description("Cancel scheduled messages by id.")),
    'a message id string or {"sessionId"?, "messageId"}; --session-id applies to entries without it',
  )
    .option("--session-id <id>", "Session id (required without --batch).")
    .option("--message-id <id>", "Scheduled message id to cancel (required without --batch).")
    .action(async function queueCancelScheduledAction(this: Command, raw: { sessionId?: string; messageId?: string; batch?: string }) {
      if (raw.batch !== undefined) {
        refuseSessionOptions(raw, { messageId: "--message-id" })
        await runSessionBatch(this, dependencies, raw.batch, {
          idKey: "messageId",
          members: { sessionId: "text", messageId: "text" },
          defaults: { sessionId: raw.sessionId },
          build: (entry) => ({ sessionId: requireText(entry, "sessionId"), scheduledMessageId: requireText(entry, "messageId") }),
          send: (api, entries) => api.cancelScheduledMessages(entries),
          done: "Cancelled",
        })
        return
      }
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const messageId = requireOptionValue(raw.messageId, "--message-id")
      const context = createCommandContext(this, dependencies)
      const result = await context.api.cancelScheduledMessage(sessionId, messageId)

      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else {
        context.io.stdout(
          renderKeyValueTable([
            ["sessionId", result.sessionId],
            ["success", result.success ? "yes" : "no"],
            ["scheduledMessageId", result.scheduledMessageId],
            ["remainingScheduledCount", String(result.remainingScheduledCount)],
            ["message", result.message],
          ]) + "\n",
        )
      }

      if (!result.success) {
        throw new CliOperationFailedError(result.message || `Failed to cancel scheduled message ${messageId}.`)
      }
    })

  addJsonOption(queue.command("steer").description("Move a queued message into the running turn as a steer."))
    .requiredOption("--session-id <id>", "Session id.")
    .requiredOption("--index <n>", "0-based queue index.")
    .requiredOption("--execution-message-id <id>", "Execution message id from `queue status`.")
    .action(async function queueSteerAction(this: Command, raw: { sessionId: string; index: string; executionMessageId: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const index = parseNonNegativeWholeNumber(requireOptionValue(raw.index, "--index"), "--index")
      const executionMessageId = requireOptionValue(raw.executionMessageId, "--execution-message-id")
      const context = createCommandContext(this, dependencies)
      const result = await context.api.steerQueuedMessage(sessionId, index, executionMessageId)

      if (context.outputJson) {
        context.io.stdout(formatJson({ sessionId, queueIndex: index, executionMessageId, outcome: result.outcome }))
        return
      }

      context.io.stdout(
        renderKeyValueTable([
          ["sessionId", sessionId],
          ["queueIndex", String(index)],
          ["executionMessageId", executionMessageId],
          ["outcome", result.outcome],
        ]) + "\n",
      )
    })

  const processGroup = parent.command("process").description(`Inspect or terminate processes of a ${options.label}.`)

  addJsonOption(processGroup.command("tree").description("Read a snapshot of the session's process tree."))
    .requiredOption("--session-id <id>", "Session id.")
    .action(async function processTreeAction(this: Command, raw: { sessionId: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      const snapshot = await context.api.getSessionProcessTree(sessionId)

      if (context.outputJson) {
        context.io.stdout(formatJson(snapshot))
        return
      }

      const nodes = snapshot.nodes ?? []
      const header = renderKeyValueTable([
        ["sessionId", snapshot.sessionId],
        ["platform", snapshot.platform],
        ["rootState", snapshot.rootState],
        ["revision", String(snapshot.revision)],
        ["nodes", String(nodes.length)],
        ["sampleError", snapshot.sampleError ?? undefined],
      ])
      const table =
        nodes.length > 0
          ? `\n${renderTable(
              [
                { header: "PID", value: (node) => String(node.pid) },
                { header: "PPID", value: (node) => String(node.parentPid) },
                { header: "Name", value: (node) => node.name },
                { header: "Status", value: (node) => node.status },
                { header: "Orphan", value: (node) => (node.isOrphan ? "yes" : "no") },
                { header: "Started At", value: (node) => node.startedAtUtc ?? "-" },
              ],
              nodes,
            )}`
          : ""
      context.io.stdout(`${header}${table}\n`)
    })

  addJsonOption(processGroup.command("terminate").description("Force-terminate a session process or its subtree."))
    .requiredOption("--session-id <id>", "Session id.")
    .requiredOption("--pid <pid>", "Process id to terminate.")
    .option("--started-at <timestamp>", "Process start timestamp (RFC 3339). When omitted, looked up from `process tree`.")
    .addOption(new Option("--scope <scope>", "Termination scope.").choices(["process", "subtree"]).default("process"))
    .action(async function processTerminateAction(this: Command, raw: { sessionId: string; pid: string; startedAt?: string; scope: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const pid = parsePositiveWholeNumber(requireOptionValue(raw.pid, "--pid"), "--pid")
      const explicitStartedAt = raw.startedAt?.trim() || undefined
      if (explicitStartedAt !== undefined && Number.isNaN(Date.parse(explicitStartedAt))) {
        throw new CliUsageError("--started-at must be a valid RFC 3339 timestamp.")
      }
      const context = createCommandContext(this, dependencies)

      let startedAtUtc = explicitStartedAt
      if (!startedAtUtc) {
        const snapshot = await context.api.getSessionProcessTree(sessionId)
        const node = (snapshot.nodes ?? []).find((candidate) => candidate.pid === pid)
        if (!node?.startedAtUtc) {
          throw new CliNotFoundError(`Process ${pid} was not found with a start timestamp in session ${sessionId}; pass --started-at explicitly.`)
        }
        startedAtUtc = node.startedAtUtc
      }

      const result = await context.api.terminateSessionProcess(sessionId, pid, startedAtUtc, raw.scope)
      if (context.outputJson) {
        context.io.stdout(formatJson(result))
      } else {
        context.io.stdout(
          renderKeyValueTable([
            ["resultCode", result.resultCode],
            ["pid", String(result.pid)],
            ["scope", result.scope ?? raw.scope],
            ["terminated", String(result.terminated?.length ?? 0)],
            ["failed", String(result.failed?.length ?? 0)],
          ]) + "\n",
        )
      }

      if ((result.failed?.length ?? 0) > 0 || result.resultCode === "InvalidRequest") {
        throw new CliOperationFailedError(`Terminate process ${pid} returned ${result.resultCode}.`)
      }
    })

  const workspace = parent.command("workspace").description(`Inspect changed files and diffs in a ${options.label} workspace.`)

  addJsonOption(workspace.command("files").description("List files recently modified in the session workspace."))
    .requiredOption("--session-id <id>", "Session id.")
    .action(async function workspaceFilesAction(this: Command, raw: { sessionId: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      const changed = await context.api.getSessionChangedFiles(sessionId)

      if (context.outputJson) {
        context.io.stdout(formatJson(changed))
        return
      }

      const items = changed.items ?? []
      if (items.length === 0) {
        context.io.stdout("No changed files recorded.\n")
        return
      }

      context.io.stdout(
        `Changed files (${items.length})\n${renderTable(
          [
            { header: "Path", value: (item) => item.path },
            { header: "Op", value: (item) => item.lastOp },
            { header: "Edits", value: (item) => String(item.editCount) },
            { header: "+/-", value: (item) => `+${item.addedLines ?? 0}/-${item.removedLines ?? 0}` },
          ],
          items,
        )}\n`,
      )
    })

  addJsonOption(workspace.command("diff").description("Read the Git diff of one changed file against HEAD."))
    .requiredOption("--session-id <id>", "Session id.")
    .requiredOption("--path <file>", "Workspace-relative file path.")
    .option("--full-file", "Include every line of the file as context.")
    .action(async function workspaceDiffAction(this: Command, raw: { sessionId: string; path: string; fullFile?: boolean }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const filePath = requireOptionValue(raw.path, "--path")
      const context = createCommandContext(this, dependencies)
      const diff = await context.api.getSessionFileDiff(sessionId, filePath, raw.fullFile === true)

      if (context.outputJson) {
        context.io.stdout(formatJson(diff))
        return
      }

      const header = renderKeyValueTable([
        ["path", diff.path],
        ["status", diff.status],
        ["changes", `+${diff.addedLines}/-${diff.removedLines}`],
        ["sizeBytes", String(diff.sizeBytes)],
      ])
      context.io.stdout(diff.diff ? `${header}\n${diff.diff}\n` : `${header}\n`)
    })

  addJsonOption(
    workspace.command("open").description("Open a workspace path in the file manager or VS Code of the machine the backend runs on (not this machine)."),
  )
    .requiredOption("--session-id <id>", "Session id.")
    .requiredOption("--path <path>", "Absolute path, or a path relative to the session workspace. The path must exist on the backend machine.")
    .option("--mode <mode>", "How to open it: explorer (file manager, the default) or vscode.", "explorer")
    .action(async function workspaceOpenAction(this: Command, raw: { sessionId: string; path: string; mode: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const filePath = requireOptionValue(raw.path, "--path")
      const mode = raw.mode.trim().toLowerCase()
      if (mode !== "explorer" && mode !== "vscode") {
        throw new CliUsageError("--mode must be explorer or vscode.")
      }
      const context = createCommandContext(this, dependencies)
      await context.api.openSessionLocalPath(sessionId, filePath, mode)

      if (context.outputJson) {
        context.io.stdout(formatJson({ opened: { sessionId, path: filePath, mode } }))
      } else {
        context.io.stdout(`Opened ${filePath} with ${mode} on the backend machine.\n`)
      }
    })

  if (options.includeOpenSpec) {
    addJsonOption(workspace.command("openspec").description("Read an OpenSpec file inside a proposal session workspace."))
      .requiredOption("--session-id <id>", "Proposal session id.")
      .requiredOption("--path <relative-path>", "Relative OpenSpec path, e.g. proposal.md or tasks.md.")
      .action(async function workspaceOpenSpecAction(this: Command, raw: { sessionId: string; path: string }) {
        const sessionId = requireOptionValue(raw.sessionId, "--session-id")
        const relativePath = requireOptionValue(raw.path, "--path")
        const context = createCommandContext(this, dependencies)
        const file = await context.api.getSessionOpenSpecFile(sessionId, relativePath)

        if (context.outputJson) {
          context.io.stdout(formatJson(file))
          return
        }

        context.io.stdout(file.content.endsWith("\n") ? file.content : `${file.content}\n`)
      })
  }

  addJsonOption(parent.command("switch-agent").description(`Switch the Hero / agent binding on a stopped ${options.label}.`))
    .requiredOption("--session-id <id>", "Stopped session id.")
    .requiredOption("--hero-id <id>", "Target Hero id.")
    .action(async function switchStoppedAgentAction(this: Command, raw: { sessionId: string; heroId: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const heroId = requireOptionValue(raw.heroId, "--hero-id")
      const context = createCommandContext(this, dependencies)
      const updated = await context.api.switchStoppedSessionAgent(sessionId, heroId)

      if (context.outputJson) {
        context.io.stdout(formatJson(updated))
        return
      }

      context.io.stdout(
        renderKeyValueTable([
          ["sessionId", updated.sessionId?.value ?? sessionId],
          ["title", updated.title ?? "-"],
          ["chatExecutorType", String(updated.chatExecutorType ?? "-")],
          ["status", updated.status],
          ["heroId", heroId],
        ]) + "\n",
      )
    })
}
