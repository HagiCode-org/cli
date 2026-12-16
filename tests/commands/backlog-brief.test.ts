import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it, vi } from "vite-plus/test"
import { formatJson } from "../../src/formatters/json"
import { formatBacklogBriefHuman } from "../../src/formatters/backlog"
import { runCli } from "../../src/main"
import type { BacklogBriefDto, BacklogBriefEntryDto, BacklogBriefMilestoneDto, BacklogItemDto } from "../../src/runtime/backlogMapping"
import { createDependencies, createSession } from "./testHelpers"
import { briefEntry, createBacklogBrief, createBacklogItem, createBacklogResponsible } from "./backlogTestHelpers"

const fixtures = path.resolve(__dirname, "../fixtures/backlog")
const expectedText = readFileSync(path.join(fixtures, "brief-expected.txt"), "utf8")

type Scenario = {
  actor: { kind: "human" | "agent"; id: string; session: string | null }
  sessions: Record<string, string>
  today: string
  milestones: Array<{ id: string; title: string; status: string; targetDate: string | null }>
  items: Array<{
    id: string
    title: string
    status: string
    rank: string
    milestone: string | null
    dueDate?: string
    overdue?: boolean
    archived: boolean
    closeReason?: string
    blockedSince?: string
    responsible: { kind: "human" | "agent"; id: string; via?: { kind: string; id: string } } | null
  }>
  expected: {
    milestones: BacklogBriefMilestoneDto[]
    mine: string[]
    next: string[]
    attention: Array<{ id: string; reason: string; detail?: string }>
    due: string[]
    orphanCount: number
    triageCount: number
    overdueCount: number
    more: { mine: number; next: number; attention: number; due: number }
  }
}

const scenario = JSON.parse(readFileSync(path.join(fixtures, "brief-scenario.json"), "utf8")) as Scenario

/**
 * The structured brief the backend returns for the golden scenario, built from the scenario's `expected` block. The text the
 * CLI prints for it must equal `brief-expected.txt`, which the backend's own golden test also reads.
 */
function briefFromScenario(): BacklogBriefDto {
  const byId = new Map<string, BacklogItemDto>()
  for (const entry of scenario.items) {
    byId.set(
      entry.id,
      createBacklogItem(entry.id, {
        title: entry.title,
        status: entry.status,
        rank: entry.rank,
        archived: entry.archived,
        closeReason: entry.closeReason ?? null,
        blockedSince: entry.blockedSince ?? null,
        milestoneId: entry.milestone,
        dueDate: entry.dueDate ?? null,
        // The server derives overdue from today; the scenario names today, so the test derives it the same way.
        overdue: entry.overdue ?? (entry.dueDate != null && entry.status !== "closed" && !entry.archived && entry.dueDate < scenario.today),
        responsible: entry.responsible ? createBacklogResponsible(entry.responsible.kind, entry.responsible.id, entry.responsible.via ?? null) : null,
      }),
    )
  }

  const viaStateOf = (item: BacklogItemDto): string | null => {
    const via = item.responsible?.via
    return via ? (scenario.sessions[via.id] ?? null) : null
  }
  const entryOf = (id: string, reason: string | null = null, detail: string | null = null): BacklogBriefEntryDto => {
    const item = byId.get(id)!
    return briefEntry(item, reason, viaStateOf(item), detail)
  }

  const { expected } = scenario
  return createBacklogBrief({
    milestones: expected.milestones,
    mine: { entries: expected.mine.map((id) => entryOf(id)), more: expected.more.mine },
    next: { entries: expected.next.map((id) => entryOf(id)), more: expected.more.next },
    attention: {
      entries: expected.attention.map((entry) => entryOf(entry.id, entry.reason, entry.detail ?? null)),
      more: expected.more.attention,
    },
    due: { entries: expected.due.map((id) => entryOf(id)), more: expected.more.due },
    orphanCount: expected.orphanCount,
    triageCount: expected.triageCount,
    overdueCount: expected.overdueCount,
  })
}

function brief(...args: string[]) {
  return ["node", "hagi", "backlog", "brief", ...args]
}

describe("golden brief fixture", () => {
  it("pins the brief-scenario input that the backend test reads", () => {
    expect(scenario.actor).toEqual({ kind: "agent", id: "claude", session: "s-8f2c" })
    expect(scenario.expected.mine).toEqual(["i01", "i03"])
  })

  it("renders the scenario to exactly the fixture text", () => {
    expect(formatBacklogBriefHuman(briefFromScenario())).toBe(expectedText)
  })

  it("is deterministic: the same brief prints the same text twice", () => {
    expect(formatBacklogBriefHuman(briefFromScenario())).toBe(formatBacklogBriefHuman(briefFromScenario()))
  })
})

describe("brief text: block reason and triage line ", () => {
  const blocked = (reason: string, detail: string | null) =>
    briefEntry(
      createBacklogItem("i09", {
        title: "Voice input drops characters",
        status: "blocked",
        rank: "a6",
      }),
      reason,
      "alive",
      detail,
    )

  it("shows the block reason after the longest-blocked label, and the plain label when there is no reason", () => {
    const text = formatBacklogBriefHuman(
      createBacklogBrief({
        attention: {
          entries: [blocked("blocked-longest", "waiting on audio driver fix")],
          more: 0,
        },
      }),
    )
    expect(text).toContain("- blocked | Voice input drops characters | blocked longest: waiting on audio driver fix\n")

    const bare = formatBacklogBriefHuman(createBacklogBrief({ attention: { entries: [blocked("blocked", null)], more: 0 } }))
    expect(bare).toContain("- blocked | Voice input drops characters | blocked\n")
    expect(bare).not.toContain("blocked:")
  })

  it("labels a plainly blocked item with its reason, not as the longest", () => {
    const text = formatBacklogBriefHuman(
      createBacklogBrief({
        attention: { entries: [blocked("blocked", "waiting on audio driver fix")], more: 0 },
      }),
    )
    expect(text).toContain("| blocked: waiting on audio driver fix\n")
    expect(text).not.toContain("blocked longest")
  })

  it("ends with the triage line only when something is waiting for triage", () => {
    expect(formatBacklogBriefHuman(createBacklogBrief({ triageCount: 0 }))).not.toContain("To triage")
    const withTriage = formatBacklogBriefHuman(createBacklogBrief({ triageCount: 2 }))
    expect(withTriage.endsWith("To triage: 2\n")).toBe(true)
  })
})

describe("hagi backlog brief command", () => {
  it("prints the fixture text for the golden actor", async () => {
    // The session runs Claude Code, so the agent is named claude, as in the golden scenario.
    const { dependencies, api, stdout, stderr } = createDependencies({
      getBacklogBrief: vi.fn().mockResolvedValue(briefFromScenario()),
      getSession: vi.fn().mockResolvedValue({ ...createSession("s-8f2c"), chatExecutorType: "ClaudeCodeCli" }),
    })

    expect(await runCli(brief("--actor", "agent", "--session", "s-8f2c"), dependencies)).toBe(0)
    expect(stderr.join("")).toBe("")
    expect(stdout.join("")).toBe(expectedText)
    expect(api.getBacklogBrief).toHaveBeenCalledWith({
      kind: "agent",
      id: "claude",
      session: "s-8f2c",
    })
  })

  it("prints the structured brief as deterministic JSON with --json", async () => {
    const structured = briefFromScenario()
    const { dependencies, stdout } = createDependencies({
      getBacklogBrief: vi.fn().mockResolvedValue(structured),
    })

    expect(await runCli(brief("--session", "s-8f2c", "--json"), dependencies)).toBe(0)
    expect(stdout.join("")).toBe(formatJson(structured))
    expect(JSON.parse(stdout.join(""))).toEqual(structured)
  })

  it("reads the agent session from HAGI_SESSION_ID when no flag is given", async () => {
    const { dependencies, api } = createDependencies({
      getBacklogBrief: vi.fn().mockResolvedValue(createBacklogBrief()),
    })
    dependencies.env = { ...dependencies.env, HAGI_SESSION_ID: "s-env" }

    expect(await runCli(brief(), dependencies)).toBe(0)
    // The default session mock reports no executor, so the agent keeps the fallback name.
    expect(api.getBacklogBrief).toHaveBeenCalledWith({
      kind: "agent",
      id: "agent",
      session: "s-env",
    })
  })

  it("calls the backend as the human local when there is no session at all", async () => {
    const { dependencies, api } = createDependencies({
      getBacklogBrief: vi.fn().mockResolvedValue(createBacklogBrief()),
    })

    expect(await runCli(brief(), dependencies)).toBe(0)
    expect(api.getBacklogBrief).toHaveBeenCalledWith({ kind: "human", id: "local", session: null })
  })

  it("stops before any call when --actor agent has no session", async () => {
    const { dependencies, api, stderr } = createDependencies({ getBacklogBrief: vi.fn() })

    expect(await runCli(brief("--actor", "agent"), dependencies)).toBe(2)
    expect(stderr.join("")).toContain("--actor agent needs a session")
    expect(api.getBacklogBrief).not.toHaveBeenCalled()
  })

  it("rejects an unknown actor kind before any call", async () => {
    const { dependencies, api, stderr } = createDependencies({ getBacklogBrief: vi.fn() })

    expect(await runCli(brief("--actor", "robot"), dependencies)).toBe(2)
    expect(stderr.join("")).toContain("--actor must be human or agent")
    expect(api.getBacklogBrief).not.toHaveBeenCalled()
  })

  it("says there are no active milestones when the backend has none", async () => {
    const { dependencies, stdout } = createDependencies({
      getBacklogBrief: vi.fn().mockResolvedValue(createBacklogBrief()),
    })

    expect(await runCli(brief(), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("No active milestones.")
    expect(stdout.join("")).not.toContain("Milestones (")
  })

  it("shows a milestone's progress and how far its target date is", () => {
    const text = (milestone: Partial<BacklogBriefMilestoneDto>) =>
      formatBacklogBriefHuman(
        createBacklogBrief({
          milestones: [{ id: "m", title: "Beta", targetDate: "2026-12-31", done: 2, total: 5, daysLeft: 16, overdue: false, ...milestone }],
        }),
      ).split("\n")[1]

    expect(text({})).toBe("- Beta | 2/5 done | 2026-12-31, 16 days left")
    expect(text({ daysLeft: 1 })).toBe("- Beta | 2/5 done | 2026-12-31, 1 day left")
    expect(text({ daysLeft: 0 })).toBe("- Beta | 2/5 done | 2026-12-31, due today")
    expect(text({ daysLeft: -1, overdue: true })).toBe("- Beta | 2/5 done | 2026-12-31, overdue by 1 day")
    expect(text({ targetDate: null, daysLeft: null })).toBe("- Beta | 2/5 done | no target date")
  })

  it("lists the due items with their date, and flags the overdue ones", () => {
    const text = formatBacklogBriefHuman(
      createBacklogBrief({
        due: {
          entries: [
            briefEntry(createBacklogItem("a", { title: "Late", status: "todo", dueDate: "2026-12-10", overdue: true })),
            briefEntry(createBacklogItem("b", { title: "Soon", status: "ready", dueDate: "2026-12-18" })),
          ],
          more: 1,
        },
        overdueCount: 1,
      }),
    )
    expect(text).toContain("Due (3)\n- todo | Late | due 2026-12-10 (overdue)\n- ready | Soon | due 2026-12-18\n- 1 more\n")
    // The one overdue item is already listed, so the total line stays out.
    expect(text).not.toContain("Overdue:")
  })

  it("adds an Overdue line only when more items are overdue than the Due section lists", () => {
    const listed = briefEntry(createBacklogItem("a", { title: "Late", dueDate: "2026-12-10", overdue: true }))
    const text = formatBacklogBriefHuman(createBacklogBrief({ due: { entries: [listed], more: 0 }, overdueCount: 4 }))
    expect(text).toContain("Overdue: 4 in total\n")
  })
})
