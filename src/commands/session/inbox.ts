import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatSessionSummaryHuman, toSessionView } from "../../formatters/session"
import { renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"
import { addSessionBatchOption, refuseSessionOptions, requireText, runSessionBatch } from "./batch"

/** `show` and `hide` set the session's own choice; `auto` clears it. */
const PORTRAIT_CHOICES = ["show", "hide", "auto"]

/** The stored choice for what was typed: absent for `auto`. */
function portraitChoice(raw: string, name: string): string | undefined {
  const choice = raw.toLowerCase()
  if (!PORTRAIT_CHOICES.includes(choice)) {
    throw new CliUsageError(`${name} must be one of: ${PORTRAIT_CHOICES.join(", ")}.`)
  }
  return choice === "auto" ? undefined : choice
}

/** Registers `session unread`, `session read` and `session portrait`: the per-session state the session list shows. */
export function registerSessionInboxCommands(session: Command, dependencies: AppDependencies): void {
  addJsonOption(session.command("unread").description("List the unread sessions, newest event first.")).action(async function sessionUnreadAction(this: Command) {
    const context = createCommandContext(this, dependencies)
    const sessions = await context.api.listUnreadSessions()
    if (context.outputJson) {
      context.io.stdout(formatJson({ sessions }))
      return
    }
    if (sessions.length === 0) {
      context.io.stdout("No unread sessions.\n")
      return
    }
    context.io.stdout(
      `${renderTable(
        [
          { header: "Session", value: (item) => item.sessionId },
          { header: "Reason", value: (item) => item.reason },
          { header: "Occurred at", value: (item) => item.occurredAt ?? "-" },
        ],
        sessions,
      )}\n`,
    )
  })

  addSessionBatchOption(
    addJsonOption(session.command("read").description("Mark a session read. A session that is read already, or does not exist, changes nothing.")),
    'a session id string or {"sessionId"}',
  )
    .option("--session-id <id>", "Session id (required without --batch).")
    .action(async function sessionReadAction(this: Command, raw: { sessionId?: string; batch?: string }) {
      if (raw.batch !== undefined) {
        refuseSessionOptions(raw, { sessionId: "--session-id" })
        await runSessionBatch(this, dependencies, raw.batch, {
          idKey: "sessionId",
          members: { sessionId: "text" },
          build: (entry) => requireText(entry, "sessionId"),
          send: (api, ids) => api.markSessionsRead(ids),
          done: "Marked read",
        })
        return
      }
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      await context.api.markSessionRead(sessionId)
      context.io.stdout(context.outputJson ? formatJson({ sessionId, read: true }) : `Session ${sessionId} marked read.\n`)
    })

  addSessionBatchOption(
    addJsonOption(session.command("portrait").description("Show or hide the Agent portrait of a session, or clear the session's own choice.")),
    'a session id string or {"sessionId", "visibility"?}; --visibility applies to entries without it',
  )
    .option("--session-id <id>", "Session id (required without --batch).")
    .option("--visibility <choice>", "show, hide, or auto to clear the choice (required).")
    .action(async function sessionPortraitAction(this: Command, raw: { sessionId?: string; visibility?: string; batch?: string }) {
      if (raw.batch !== undefined) {
        refuseSessionOptions(raw, { sessionId: "--session-id" })
        await runSessionBatch(this, dependencies, raw.batch, {
          idKey: "sessionId",
          members: { sessionId: "text", visibility: "text" },
          defaults: { visibility: raw.visibility },
          build: (entry) => ({
            sessionId: requireText(entry, "sessionId"),
            visibility: portraitChoice(requireText(entry, "visibility"), '"visibility"'),
          }),
          send: (api, entries) => api.setSessionPortraitVisibilities(entries),
          done: "Portrait set for",
        })
        return
      }
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const visibility = portraitChoice(requireOptionValue(raw.visibility, "--visibility"), "--visibility")
      const context = createCommandContext(this, dependencies)
      const updated = await context.api.setSessionPortraitVisibility(sessionId, visibility)
      const view = toSessionView(updated)
      context.io.stdout(
        context.outputJson
          ? formatJson({ session: view, portraitVisibility: updated.portraitVisibility ?? null })
          : `${formatSessionSummaryHuman(view, [["portraitVisibility", updated.portraitVisibility ?? "auto"]])}\n`,
      )
    })
}
