import type { LoopDetail, LoopRound, LoopRoundPage, LoopSummary } from "../runtime/loopTypes"
import { renderKeyValueTable, renderTable } from "./table"

/** Finished items printed by `loop get`; `--json` carries the whole ledger. */
const SHOWN_DONE_ITEMS = 10

/** Why an enabled Loop waits, or why a paused one is paused. */
function holdReason(loop: LoopSummary): string {
  return loop.waitReason ?? loop.pauseReason ?? "-"
}

function roundText(loop: LoopSummary): string {
  return loop.roundPhase ? `${loop.roundNumber} (${loop.roundPhase})` : String(loop.roundNumber)
}

export function formatLoopListHuman(loops: LoopSummary[]): string {
  if (loops.length === 0) {
    return "No Loops found.\n"
  }
  return `Loops (${loops.length})\n${renderTable(
    [
      { header: "Loop ID", value: (loop) => loop.loopId },
      { header: "Name", value: (loop) => loop.name },
      { header: "Status", value: (loop) => (loop.archived ? "archived" : loop.status) },
      { header: "Attention", value: (loop) => loop.attention },
      { header: "Round", value: roundText },
      { header: "Workers", value: (loop) => String(loop.activeWorkerCount) },
      { header: "Decisions", value: (loop) => String(loop.pendingDecisionCount) },
      { header: "Holds", value: holdReason },
    ],
    loops,
  )}\n`
}

export function formatLoopSummaryHuman(loop: LoopSummary): string {
  return renderKeyValueTable([
    ["Loop ID", loop.loopId],
    ["Name", loop.name],
    ["Project", loop.projectId],
    ["Controller", loop.controllerSessionId],
    ["Status", loop.status],
    ["Enabled", loop.enabled ? "yes" : "no"],
    ["Archived", loop.archived ? "yes" : undefined],
    ["Attention", loop.attention],
    ["Round", roundText(loop)],
    ["Wait reason", loop.waitReason],
    ["Pause reason", loop.pauseReason],
    ["Error", loop.errorMessage],
    ["Next wake", loop.nextWakeAtUtc],
    ["Quota reset", loop.quotaResetAtUtc],
    ["Pause until", loop.pauseUntilUtc],
    ["Workers", `${loop.activeWorkerCount} active, ${loop.maxParallelWorkers} parallel at most`],
    ["Open decisions", String(loop.pendingDecisionCount)],
    ["Interval", `${loop.intervalMinutes} min`],
    ["Round timeout", `${loop.roundTimeoutMinutes} min`],
    ["Quota floor", loop.quotaSupported ? `${loop.quotaFloorPercent}%` : `${loop.quotaFloorPercent}% (not supported: ${loop.quotaUnsupportedReason ?? "unknown"})`],
    ["Rounds today", loop.maxRoundsPerDay === undefined ? String(loop.roundsToday) : `${loop.roundsToday} of ${loop.maxRoundsPerDay}`],
    ["Spend today", loop.costSupported ? `${loop.costTodayUsd ?? 0} USD${loop.maxCostUsdPerDay === undefined ? "" : ` of ${loop.maxCostUsdPerDay}`}` : undefined],
    ["Time zone", loop.timeZone],
    ["Writable", loop.writableRepositories.length > 0 ? loop.writableRepositories.join(", ") : "none"],
    ["In session list", loop.showInSessionList ? "yes" : "no"],
    ["Allow push", loop.allowPush ? "yes" : "no"],
    ["Next round note", loop.hasNextRoundNote ? "held" : undefined],
  ])
}

function formatRoundHuman(round: LoopRound): string {
  return renderKeyValueTable([
    ["Round", `${round.number} (${round.phase}${round.manual ? ", manual" : ""})`],
    ["Started", round.startedAtUtc],
    ["Ended", round.endedAtUtc],
    ["Workers", round.workers.length > 0 ? round.workers.map((worker) => worker.sessionId).join(", ") : "none"],
    ["Header message", round.headerMessageId],
    ["Error", round.error],
  ])
}

export function formatLoopDetailHuman(detail: LoopDetail): string {
  const { ledger } = detail
  const sections = [formatLoopSummaryHuman(detail.loop)]

  sections.push(
    `Ledger (revision ${ledger.revision})\n${renderKeyValueTable([
      ["Goal", ledger.goal],
      ["Acceptance", ledger.acceptanceCriteria],
      ["Next step", ledger.nextStep || "-"],
      ["Goal met", ledger.goalEvidence === undefined ? undefined : `round ${ledger.goalMetRound ?? "?"}: ${ledger.goalEvidence}`],
      ["Next round note", detail.nextRoundNote],
    ])}`,
  )

  if (ledger.done.length > 0) {
    const shown = ledger.done.slice(-SHOWN_DONE_ITEMS)
    sections.push(`Done (${shown.length} of ${ledger.done.length}, newest last)\n${shown.map((item) => `  - [round ${item.round ?? "?"}] ${item.text}`).join("\n")}\n`)
  }

  if (ledger.decisions.length > 0) {
    sections.push(
      `Decisions\n${renderTable(
        [
          { header: "Decision ID", value: (decision) => decision.id },
          { header: "Status", value: (decision) => decision.status },
          { header: "Question", value: (decision) => decision.question },
          { header: "Answer", value: (decision) => decision.answer ?? "-" },
        ],
        ledger.decisions,
      )}\n`,
    )
  }

  if (detail.currentRound) {
    sections.push(`Current round\n${formatRoundHuman(detail.currentRound)}`)
  }

  if (detail.timeWindow) {
    sections.push(
      `Time window (${detail.timeWindow.timeZone})\n${detail.timeWindow.ranges
        .map((range) => `  ${range.from}-${range.to}${range.daysOfWeek?.length ? ` ${range.daysOfWeek.join(",")}` : ""}`)
        .join("\n")}\n`,
    )
  }

  return sections.join("\n")
}

export function formatLoopRoundsHuman(page: LoopRoundPage): string {
  if (page.rounds.length === 0) {
    return "No rounds found.\n"
  }
  return `Rounds (${page.rounds.length} of ${page.totalCount}, page ${page.page})\n${renderTable(
    [
      { header: "Round", value: (round) => String(round.number) },
      { header: "Phase", value: (round) => round.phase },
      { header: "Started", value: (round) => round.startedAtUtc ?? "-" },
      { header: "Ended", value: (round) => round.endedAtUtc ?? "-" },
      { header: "Workers", value: (round) => String(round.workers.length) },
      { header: "Done", value: (round) => String(round.doneItems.length) },
      { header: "Header message", value: (round) => round.headerMessageId ?? "-" },
      { header: "Error", value: (round) => round.error ?? "-" },
    ],
    page.rounds,
  )}\n`
}
