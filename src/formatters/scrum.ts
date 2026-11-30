import type {
  ScrumBriefDto,
  ScrumBriefEntryDto,
  ScrumBriefSectionDto,
  ScrumCheckReportDto,
  ScrumClaimDto,
  ScrumCloseSummaryDto,
  ScrumEventDto,
  ScrumInitiativeDto,
  ScrumItemDetailDto,
  ScrumItemDto,
  ScrumResponsibleDto,
  ScrumSettingsDto,
  ScrumSprintDetailDto,
  ScrumSprintDto,
} from '../runtime/scrumMapping';
import { renderKeyValueTable, renderTable } from './table';

/**
 * Human text for the `hagi scrum` read commands. The brief text is a fixed shape (goal.md section 7): the same stored state and
 * the same caller always print the same text, and the golden fixture `tests/fixtures/scrum/brief-expected.txt` pins it.
 */

function responsibleText(responsible: ScrumResponsibleDto | null): string {
  if (!responsible) {
    return 'none';
  }

  const via = responsible.via ? ` via ${responsible.via.kind} ${responsible.via.id}` : '';
  return `${responsible.kind}:${responsible.id}${via}`;
}

function listText(values: string[]): string | undefined {
  return values.length > 0 ? values.join('; ') : undefined;
}

/** The status, and for a closed item its close outcome: `closed (wont-do)`, `closed (fixed)` (K1 fix 2, D-A2). */
function statusText(item: ScrumItemDto): string {
  if (item.status !== 'closed') {
    return item.status;
  }

  const outcome = item.closeReason ?? item.resolution;
  return outcome ? `closed (${outcome})` : 'closed';
}

/** A sprint as a person names it: `Sprint 7`. An ID with no known number is shown as it is. */
function sprintLabel(sprintId: string, sprintNumbers: ReadonlyMap<string, number>): string {
  const number = sprintNumbers.get(sprintId);
  return number === undefined ? sprintId : `Sprint ${number}`;
}

/**
 * Display names of feed targets, keyed by `kind:id`: an item or initiative title, or `Sprint N`. A target with no name in the map
 * is shown by its ID.
 */
export type ScrumTargetNames = ReadonlyMap<string, string>;

type BriefSection = 'mine' | 'next' | 'attention';

/**
 * The trailing text of one brief line and whether it describes a lost owner. `orphaned` entries are counted against the
 * brief's orphan total, so a shown orphan is not repeated in the "Orphaned:" line.
 */
function briefNote(section: BriefSection, entry: ScrumBriefEntryDto): { text: string | undefined; orphaned: boolean } {
  if (section === 'mine') {
    const via = entry.item.responsible?.via;
    return { text: via ? `${via.kind} ${via.id}` : undefined, orphaned: false };
  }

  if (section === 'next') {
    return entry.item.responsible === null
      ? { text: 'no owner', orphaned: false }
      : { text: orphanText(entry), orphaned: true };
  }

  switch (entry.reason) {
    case 'waiting-for-review':
      return { text: 'waiting for review', orphaned: false };
    case 'blocked':
      return { text: withDetail('blocked', entry.detail), orphaned: false };
    case 'blocked-longest':
      return { text: withDetail('blocked longest', entry.detail), orphaned: false };
    case 'orphaned':
      return { text: orphanText(entry), orphaned: true };
    default:
      return { text: entry.reason ?? undefined, orphaned: false };
  }
}

/** A blocked line carries the reason of the block after a colon, when the blocking event recorded one (goal.md section 15). */
function withDetail(label: string, detail: string | null): string {
  return detail ? `${label}: ${detail}` : label;
}

function orphanText(entry: ScrumBriefEntryDto): string {
  const via = entry.item.responsible?.via;
  const who = via ? `${via.kind} ${via.id}` : 'owner';
  return entry.viaState ? `orphaned (${who} ${entry.viaState})` : `orphaned (${who})`;
}

function briefSection(title: string, section: BriefSection, body: ScrumBriefSectionDto, shownOrphans: Set<string>): string[] {
  const lines = [`${title} (${body.entries.length + body.more})`];
  if (body.entries.length === 0 && body.more === 0) {
    lines.push('- none');
  }

  for (const entry of body.entries) {
    const note = briefNote(section, entry);
    if (note.orphaned) {
      shownOrphans.add(entry.item.id);
    }

    const parts = [entry.item.status, entry.item.title];
    if (note.text) {
      parts.push(note.text);
    }

    lines.push(`- ${parts.join(' | ')}`);
  }

  if (body.more > 0) {
    lines.push(`- ${body.more} more`);
  }

  return lines;
}

/** The brief as the compact text an agent reads before starting work (at most about 20 lines). */
export function formatScrumBriefHuman(brief: ScrumBriefDto): string {
  const lines: string[] = [];
  if (brief.sprint) {
    const sprint = brief.sprint;
    lines.push(`Sprint ${sprint.number} (${sprint.start} to ${sprint.end}): ${sprint.done}/${sprint.total} done`);
    lines.push(`Goal: ${sprint.goal || '(none)'}`);
  } else {
    lines.push('No active sprint.');
  }

  const shownOrphans = new Set<string>();
  lines.push(...briefSection('Mine', 'mine', brief.mine, shownOrphans));
  lines.push(...briefSection('Next', 'next', brief.next, shownOrphans));
  lines.push(...briefSection('Attention', 'attention', brief.attention, shownOrphans));

  if (brief.orphanCount > shownOrphans.size) {
    lines.push(`Orphaned: ${brief.orphanCount} in total`);
  }

  // The triage line is the last line, and only appears when there is something to triage (goal.md section 15).
  if (brief.triageCount > 0) {
    lines.push(`To triage: ${brief.triageCount}`);
  }

  return `${lines.join('\n')}\n`;
}

export function formatScrumItemsHuman(items: ScrumItemDto[], sprintNumbers: ReadonlyMap<string, number> = new Map()): string {
  if (items.length === 0) {
    return 'No items.\n';
  }

  return `${renderTable(
    [
      { header: 'ID', value: item => item.id },
      { header: 'Type', value: item => item.type },
      { header: 'Status', value: item => statusText(item) },
      { header: 'Responsible', value: item => responsibleText(item.responsible) },
      { header: 'Sprint', value: item => (item.sprintId ? sprintLabel(item.sprintId, sprintNumbers) : '-') },
      // The derived "上轮未完成" marker (goal.md section 4) shows after the title; --json carries it as carriedOver.
      { header: 'Title', value: item => (item.carriedOver ? `${item.title} (carried over)` : item.title) },
    ],
    items,
  )}\n`;
}

export function formatScrumItemDetailHuman(detail: ScrumItemDetailDto): string {
  const item = detail.item;
  const head = `Item ${item.id}: ${item.title}`;
  const orphan = detail.orphaned ? 'orphaned (no one is working on it)' : undefined;
  const table = renderKeyValueTable([
    ['Type', item.type],
    ['Status', item.status],
    ['Close reason', item.closeReason ?? undefined],
    ['Close note', item.closeNote ?? undefined],
    ['Resolution', item.resolution ?? undefined],
    ['Severity', item.severity ?? undefined],
    ['Initiative', item.initiativeId ?? undefined],
    ['Sprint', item.sprintId ?? undefined],
    ['Off-plan', item.planned ? 'yes (joined after the sprint started)' : undefined],
    ['Responsible', responsibleText(item.responsible)],
    ['Owner state', detail.viaState ?? undefined],
    ['Attention', orphan],
    ['Blocked since', item.blockedSince ?? undefined],
    ['Source', item.source ? (item.source.reference ? `${item.source.kind} ${item.source.reference}` : item.source.kind) : undefined],
    ['Found in', item.foundIn ? `${item.foundIn.kind} ${item.foundIn.id}` : undefined],
    ['Repos', listText(item.repos)],
    ['Acceptance', listText(item.acceptance)],
    ['Links', listText(item.links.map(link => `${link.kind} ${link.id} (${link.role})`))],
    ['Sprint history', listText(item.sprintHistory.map(entry => `Sprint ${entry.number} ${entry.outcome}`))],
    ['Archived', item.archived ? 'yes' : undefined],
    ['Revision', String(item.revision)],
    ['Description', item.description || undefined],
  ]);

  return `${head}\n${table}`;
}

export function formatScrumSprintDetailHuman(detail: ScrumSprintDetailDto): string {
  const sprint = detail.sprint;
  const head = `Sprint ${sprint.number}: ${sprint.status}, ${detail.done}/${detail.total} done`;
  const overdue = detail.overdue ? 'yes (past the end date; close it when the round is over)' : undefined;
  const table = renderKeyValueTable([
    ['Goal', sprint.goal || undefined],
    ['Dates', `${sprint.start} to ${sprint.end}`],
    ['Days left', sprint.status === 'active' ? String(detail.daysLeft) : undefined],
    ['Overdue', overdue],
    ['In progress', String(detail.inProgress)],
    ['Off-plan', String(detail.offPlan)],
    ['WIP limit', sprint.wipLimit === null ? undefined : String(sprint.wipLimit)],
    ['WIP exceeded', detail.wipExceeded ? 'yes' : undefined],
    // The close result of a closed sprint, from the items its close settled (K1 fix 2, D-A2 and item 3 of fix 2).
    ['Closed other', detail.closeSummary ? String(detail.closeSummary.closedOther) : undefined],
    ['Not done', detail.closeSummary ? String(detail.closeSummary.notDone) : undefined],
    ['Carried over', detail.closeSummary ? String(detail.closeSummary.carried) : undefined],
    ['Report', sprint.reportPath ?? undefined],
    ['Revision', String(sprint.revision)],
  ]);

  const items = detail.items.length === 0 ? 'No items in this sprint.\n' : `${renderTable(
    [
      { header: 'ID', value: item => item.id },
      { header: 'Status', value: item => statusText(item) },
      { header: 'Responsible', value: item => responsibleText(item.responsible) },
      { header: 'Title', value: item => item.title },
    ],
    detail.items,
  )}\n`;

  return `${head}\n${table}${items}`;
}

function actorText(event: ScrumEventDto): string {
  return event.actor ? `${event.actor.kind}:${event.actor.id}` : '-';
}

/** The close outcome an event recorded, for an `item.close`: `done`, `wont-do`, `fixed`. Null for any other event. */
function closeOutcomeText(event: ScrumEventDto): string | null {
  if (event.action !== 'item.close' || !event.after) {
    return null;
  }

  const outcome = event.after['closeReason'] ?? event.after['resolution'];
  return typeof outcome === 'string' ? outcome : null;
}

/**
 * The reason cell. A close with no --reason stores its note as the event reason (the B3 rule), so that case is marked as the
 * note; a free-text reason is shown as written.
 */
function feedReasonText(event: ScrumEventDto): string {
  if (!event.reason) {
    return '-';
  }

  const note = event.action === 'item.close' && event.after ? event.after['closeNote'] : undefined;
  return note === event.reason ? `(close note) ${event.reason}` : event.reason;
}

function feedTargetText(event: ScrumEventDto, names: ScrumTargetNames): string {
  if (!event.target) {
    return '-';
  }

  const name = names.get(`${event.target.kind}:${event.target.id}`);
  return name ? `${name} (${event.target.kind} ${event.target.id})` : `${event.target.kind} ${event.target.id}`;
}

/** The event stream as a table. A close shows its outcome after the action, and the reason as written. */
export function formatScrumFeedHuman(events: ScrumEventDto[], names: ScrumTargetNames = new Map()): string {
  if (events.length === 0) {
    return 'No events.\n';
  }

  return `${renderTable(
    [
      { header: 'When', value: event => event.ts ?? '-' },
      { header: 'Actor', value: event => actorText(event) },
      {
        header: 'Action',
        value: event => {
          const outcome = closeOutcomeText(event);
          return outcome ? `${event.action} (${outcome})` : event.action;
        },
      },
      { header: 'Target', value: event => feedTargetText(event, names) },
      { header: 'Reason', value: event => feedReasonText(event) },
    ],
    events,
  )}\n`;
}

export function formatScrumCheckHuman(report: ScrumCheckReportDto): string {
  const lines: string[] = [
    report.ok
      ? 'Scrum check: no problems found.'
      : `Scrum check: ${report.findings.length} problem${report.findings.length === 1 ? '' : 's'} found. Nothing was changed.`,
  ];

  for (const finding of report.findings) {
    lines.push(`  ${finding.code}  ${finding.path}  ${finding.message}`);
  }

  if (report.hints.length > 0) {
    lines.push('Hints (not errors):');
    for (const hint of report.hints) {
      lines.push(`  ${hint.code}  ${hint.path}  ${hint.message}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Human text for the write verbs. A write prints one summary line, then the object as the backend stored it, so the
 * revision the next write needs is visible.
 */
export function formatScrumItemWriteHuman(summary: string, item: ScrumItemDto): string {
  return `${summary}\n${renderKeyValueTable([
    ['Item', `${item.id}: ${item.title}`],
    ['Status', statusText(item)],
    ['Responsible', responsibleText(item.responsible)],
    ['Initiative', item.initiativeId ?? undefined],
    ['Sprint', item.sprintId ?? undefined],
    ['Revision', String(item.revision)],
  ])}`;
}

export function formatScrumInitiativeWriteHuman(summary: string, initiative: ScrumInitiativeDto): string {
  return `${summary}\n${renderKeyValueTable([
    ['Initiative', `${initiative.id}: ${initiative.title}`],
    ['Status', initiative.status],
    ['Priority', initiative.priority],
    ['Archived', initiative.archived ? 'yes' : undefined],
    ['Revision', String(initiative.revision)],
  ])}`;
}

/** The Scrum settings as the backend stores them. A default definition of done that is empty is shown as `none`. */
export function formatScrumSettingsHuman(settings: ScrumSettingsDto): string {
  return renderKeyValueTable([
    ['Sprint length', `${settings.sprintLengthDays} ${settings.sprintLengthDays === 1 ? 'day' : 'days'}`],
    ['Definition of done', settings.defaultDefinitionOfDone || 'none'],
    ['Revision', String(settings.revision)],
    ['Updated', settings.updatedAt ?? undefined],
  ]);
}

export function formatScrumSettingsWriteHuman(summary: string, settings: ScrumSettingsDto): string {
  return `${summary}\n${formatScrumSettingsHuman(settings)}`;
}

export function formatScrumSprintWriteHuman(summary: string, sprint: ScrumSprintDto): string {
  return `${summary}\n${renderKeyValueTable([
    ['Sprint', `${sprint.number} (${sprint.id})`],
    ['Status', sprint.status],
    ['Goal', sprint.goal || undefined],
    ['Dates', `${sprint.start} to ${sprint.end}`],
    ['WIP limit', sprint.wipLimit === null ? undefined : String(sprint.wipLimit)],
    ['Report', sprint.reportPath ?? undefined],
    ['Archived', sprint.archived ? 'yes' : undefined],
    ['Revision', String(sprint.revision)],
  ])}`;
}

export function formatScrumSprintCloseHuman(sprint: ScrumSprintDto, summary: ScrumCloseSummaryDto | null): string {
  const head = formatScrumSprintWriteHuman(`Closed Sprint ${sprint.number}.`, sprint);
  if (!summary) {
    return head;
  }

  return `${head}${renderKeyValueTable([
    ['Items', String(summary.total)],
    ['Done', String(summary.done)],
    ['Closed other', String(summary.closedOther)],
    ['Not done', String(summary.notDone)],
    ['Carried over', String(summary.carried)],
    ['Off-plan', String(summary.offPlan)],
    ['Carried into', summary.carriedIntoSprintNumber === null ? undefined : `Sprint ${summary.carriedIntoSprintNumber}`],
  ])}`;
}

export function formatScrumClaimHuman(claim: ScrumClaimDto, actorText: string): string {
  const item = claim.item;
  if (!item) {
    return `Claim of item for ${actorText} was not applied.\n`;
  }

  const took = claim.tookOverOrphan ? ' (took over from a lost owner)' : '';
  return formatScrumItemWriteHuman(`Claimed item ${item.id} for ${actorText}${took}.`, item);
}
