import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it, vi } from "vite-plus/test"
import { formatJson } from "../../src/formatters/json"
import { formatScrumBriefHuman } from "../../src/formatters/scrum"
import { runCli } from "../../src/main"
import type { ScrumBriefDto, ScrumBriefEntryDto, ScrumItemDto } from "../../src/runtime/scrumMapping"
import { createDependencies, createSession } from "./testHelpers"
import { briefEntry, createScrumBrief, createScrumItem, createScrumResponsible, createScrumSprint } from "./scrumTestHelpers"

const fixtures = path.resolve(__dirname, "../fixtures/scrum")
const expectedText = readFileSync(path.join(fixtures, "brief-expected.txt"), "utf8")

type Scenario = {
  actor: { kind: "human" | "agent"; id: string; session: string | null }
  sessions: Record<string, string>
  sprint: { number: number; goal: string; start: string; end: string }
  items: Array<{
    id: string
    title: string
    status: string
    rank: string
    inSprint: boolean
    archived: boolean
    closeReason?: string
    blockedSince?: string
    responsible: { kind: "human" | "agent"; id: string; via?: { kind: string; id: string } } | null
  }>
  expected: {
    sprint: {
      number: number
      goal: string
      start: string
      end: string
      done: number
      total: number
    }
    mine: string[]
    next: string[]
    attention: Array<{ id: string; reason: string; detail?: string }>
    orphanCount: number
    triageCount: number
    more: { mine: number; next: number; attention: number }
  }
}

const scenario = JSON.parse(readFileSync(path.join(fixtures, "brief-scenario.json"), "utf8")) as Scenario

/**
 * The structured brief the backend returns for the golden scenario, built from the scenario's `expected` block. The text the
 * CLI prints for it must equal `brief-expected.txt`, which the backend's own golden test also reads.
 */
function briefFromScenario(): ScrumBriefDto {
  const byId = new Map<string, ScrumItemDto>()
  for (const entry of scenario.items) {
    byId.set(
      entry.id,
      createScrumItem(entry.id, {
        title: entry.title,
        status: entry.status,
        rank: entry.rank,
        archived: entry.archived,
        closeReason: entry.closeReason ?? null,
        blockedSince: entry.blockedSince ?? null,
        sprintId: entry.inSprint ? "01HSPRINT000000000000000003" : null,
        responsible: entry.responsible ? createScrumResponsible(entry.responsible.kind, entry.responsible.id, entry.responsible.via ?? null) : null,
      }),
    )
  }

  const viaStateOf = (item: ScrumItemDto): string | null => {
    const via = item.responsible?.via
    return via ? (scenario.sessions[via.id] ?? null) : null
  }
  const entryOf = (id: string, reason: string | null = null, detail: string | null = null): ScrumBriefEntryDto => {
    const item = byId.get(id)!
    return briefEntry(item, reason, viaStateOf(item), detail)
  }

  const { expected } = scenario
  return createScrumBrief({
    sprint: {
      id: "01HSPRINT000000000000000003",
      number: expected.sprint.number,
      goal: expected.sprint.goal,
      start: expected.sprint.start,
      end: expected.sprint.end,
      done: expected.sprint.done,
      total: expected.sprint.total,
    },
    mine: { entries: expected.mine.map((id) => entryOf(id)), more: expected.more.mine },
    next: { entries: expected.next.map((id) => entryOf(id)), more: expected.more.next },
    attention: {
      entries: expected.attention.map((entry) => entryOf(entry.id, entry.reason, entry.detail ?? null)),
      more: expected.more.attention,
    },
    orphanCount: expected.orphanCount,
    triageCount: expected.triageCount,
  })
}

function brief(...args: string[]) {
  return ["node", "hagi", "scrum", "brief", ...args]
}

describe("golden brief fixture", () => {
  it("pins the brief-scenario input that the backend test reads", () => {
    expect(scenario.actor).toEqual({ kind: "agent", id: "claude", session: "s-8f2c" })
    expect(scenario.expected.mine).toEqual(["i01", "i03"])
  })

  it("renders the scenario to exactly the fixture text", () => {
    expect(formatScrumBriefHuman(briefFromScenario())).toBe(expectedText)
  })

  it("is deterministic: the same brief prints the same text twice", () => {
    expect(formatScrumBriefHuman(briefFromScenario())).toBe(formatScrumBriefHuman(briefFromScenario()))
  })
})

describe("brief text: block reason and triage line (goal.md section 15)", () => {
  const blocked = (reason: string, detail: string | null) =>
    briefEntry(
      createScrumItem("i09", {
        title: "Voice input drops characters",
        status: "blocked",
        rank: "a6",
      }),
      reason,
      "alive",
      detail,
    )

  it("shows the block reason after the longest-blocked label, and the plain label when there is no reason", () => {
    const text = formatScrumBriefHuman(
      createScrumBrief({
        attention: {
          entries: [blocked("blocked-longest", "waiting on audio driver fix")],
          more: 0,
        },
      }),
    )
    expect(text).toContain("- blocked | Voice input drops characters | blocked longest: waiting on audio driver fix\n")

    const bare = formatScrumBriefHuman(createScrumBrief({ attention: { entries: [blocked("blocked", null)], more: 0 } }))
    expect(bare).toContain("- blocked | Voice input drops characters | blocked\n")
    expect(bare).not.toContain("blocked:")
  })

  it("labels a plainly blocked item with its reason, not as the longest", () => {
    const text = formatScrumBriefHuman(
      createScrumBrief({
        attention: { entries: [blocked("blocked", "waiting on audio driver fix")], more: 0 },
      }),
    )
    expect(text).toContain("| blocked: waiting on audio driver fix\n")
    expect(text).not.toContain("blocked longest")
  })

  it("ends with the triage line only when something is waiting for triage", () => {
    expect(formatScrumBriefHuman(createScrumBrief({ triageCount: 0 }))).not.toContain("To triage")
    const withTriage = formatScrumBriefHuman(createScrumBrief({ triageCount: 2 }))
    expect(withTriage.endsWith("To triage: 2\n")).toBe(true)
  })
})

describe("hagi scrum brief command", () => {
  it("prints the fixture text for the golden actor", async () => {
    // The session runs Claude Code, so the agent is named claude, as in the golden scenario.
    const { dependencies, api, stdout, stderr } = createDependencies({
      getScrumBrief: vi.fn().mockResolvedValue(briefFromScenario()),
      getSession: vi.fn().mockResolvedValue({ ...createSession("s-8f2c"), chatExecutorType: "ClaudeCodeCli" }),
    })

    expect(await runCli(brief("--actor", "agent", "--session", "s-8f2c"), dependencies)).toBe(0)
    expect(stderr.join("")).toBe("")
    expect(stdout.join("")).toBe(expectedText)
    expect(api.getScrumBrief).toHaveBeenCalledWith({
      kind: "agent",
      id: "claude",
      session: "s-8f2c",
    })
  })

  it("prints the structured brief as deterministic JSON with --json", async () => {
    const structured = briefFromScenario()
    const { dependencies, stdout } = createDependencies({
      getScrumBrief: vi.fn().mockResolvedValue(structured),
    })

    expect(await runCli(brief("--session", "s-8f2c", "--json"), dependencies)).toBe(0)
    expect(stdout.join("")).toBe(formatJson(structured))
    expect(JSON.parse(stdout.join(""))).toEqual(structured)
  })

  it("reads the agent session from HAGI_SESSION_ID when no flag is given", async () => {
    const { dependencies, api } = createDependencies({
      getScrumBrief: vi.fn().mockResolvedValue(createScrumBrief()),
    })
    dependencies.env = { ...dependencies.env, HAGI_SESSION_ID: "s-env" }

    expect(await runCli(brief(), dependencies)).toBe(0)
    // The default session mock reports no executor, so the agent keeps the fallback name.
    expect(api.getScrumBrief).toHaveBeenCalledWith({
      kind: "agent",
      id: "agent",
      session: "s-env",
    })
  })

  it("calls the backend as the human local when there is no session at all", async () => {
    const { dependencies, api } = createDependencies({
      getScrumBrief: vi.fn().mockResolvedValue(createScrumBrief()),
    })

    expect(await runCli(brief(), dependencies)).toBe(0)
    expect(api.getScrumBrief).toHaveBeenCalledWith({ kind: "human", id: "local", session: null })
  })

  it("stops before any call when --actor agent has no session", async () => {
    const { dependencies, api, stderr } = createDependencies({ getScrumBrief: vi.fn() })

    expect(await runCli(brief("--actor", "agent"), dependencies)).toBe(2)
    expect(stderr.join("")).toContain("--actor agent needs a session")
    expect(api.getScrumBrief).not.toHaveBeenCalled()
  })

  it("rejects an unknown actor kind before any call", async () => {
    const { dependencies, api, stderr } = createDependencies({ getScrumBrief: vi.fn() })

    expect(await runCli(brief("--actor", "robot"), dependencies)).toBe(2)
    expect(stderr.join("")).toContain("--actor must be human or agent")
    expect(api.getScrumBrief).not.toHaveBeenCalled()
  })

  it("says there is no active sprint when the backend has none", async () => {
    const { dependencies, stdout } = createDependencies({
      getScrumBrief: vi.fn().mockResolvedValue(createScrumBrief()),
    })

    expect(await runCli(brief(), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("No active sprint.")
    expect(stdout.join("")).not.toContain("Sprint ")
  })

  it("keeps the sprint number and dates as the backend sends them", () => {
    const sprint = createScrumSprint({ number: 9, start: "2026-12-01", end: "2026-12-07" })
    const text = formatScrumBriefHuman(
      createScrumBrief({
        sprint: {
          id: sprint.id,
          number: 9,
          goal: "g",
          start: "2026-12-01",
          end: "2026-12-07",
          done: 0,
          total: 0,
        },
      }),
    )
    expect(text.split("\n")[0]).toBe("Sprint 9 (2026-12-01 to 2026-12-07): 0/0 done")
  })
})
