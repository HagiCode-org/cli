import type { Command } from "commander"
import { formatJson } from "../../formatters/json"
import { formatSessionSummaryHuman, toSessionView } from "../../formatters/session"
import { renderTable } from "../../formatters/table"
import { addJsonOption, createCommandContext, requireOptionValue, type AppDependencies } from "../../runtime/commandContext"
import { CliUsageError } from "../../runtime/errors"

/** `show` and `hide` set the session's own choice; `auto` clears it. */
const PORTRAIT_CHOICES = ["show", "hide", "auto"]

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

  addJsonOption(session.command("read").description("Mark a session read. A session that is read already, or does not exist, changes nothing."))
    .requiredOption("--session-id <id>", "Session id.")
    .action(async function sessionReadAction(this: Command, raw: { sessionId: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const context = createCommandContext(this, dependencies)
      await context.api.markSessionRead(sessionId)
      context.io.stdout(context.outputJson ? formatJson({ sessionId, read: true }) : `Session ${sessionId} marked read.\n`)
    })

  addJsonOption(session.command("portrait").description("Show or hide the Agent portrait of one session, or clear the session's own choice."))
    .requiredOption("--session-id <id>", "Session id.")
    .requiredOption("--visibility <choice>", "show, hide, or auto to clear the choice.")
    .action(async function sessionPortraitAction(this: Command, raw: { sessionId: string; visibility: string }) {
      const sessionId = requireOptionValue(raw.sessionId, "--session-id")
      const visibility = requireOptionValue(raw.visibility, "--visibility").toLowerCase()
      if (!PORTRAIT_CHOICES.includes(visibility)) {
        throw new CliUsageError(`--visibility must be one of: ${PORTRAIT_CHOICES.join(", ")}.`)
      }
      const context = createCommandContext(this, dependencies)
      const updated = await context.api.setSessionPortraitVisibility(sessionId, visibility === "auto" ? undefined : visibility)
      const view = toSessionView(updated)
      context.io.stdout(
        context.outputJson
          ? formatJson({ session: view, portraitVisibility: updated.portraitVisibility ?? null })
          : `${formatSessionSummaryHuman(view, [["portraitVisibility", updated.portraitVisibility ?? "auto"]])}\n`,
      )
    })
}
