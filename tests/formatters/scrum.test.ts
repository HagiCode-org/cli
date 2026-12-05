import { describe, expect, it } from "vite-plus/test"
import { formatScrumBriefHuman, formatScrumCheckHuman, formatScrumFeedHuman, formatScrumItemDetailHuman, formatScrumItemsHuman, formatScrumSprintDetailHuman } from "../../src/formatters/scrum"
import {
  briefEntry,
  createScrumBrief,
  createScrumCheckReport,
  createScrumEvent,
  createScrumItem,
  createScrumItemDetail,
  createScrumResponsible,
  createScrumSprintDetail,
} from "../commands/scrumTestHelpers"

const sprintHeader = {
  id: "sprint-3",
  number: 3,
  goal: "voice input",
  start: "2026-11-24",
  end: "2026-11-30",
  done: 1,
  total: 6,
}

describe("scrum brief text", () => {
  it("prints the sprint header, the goal and the three sections in order", () => {
    const text = formatScrumBriefHuman(
      createScrumBrief({
        sprint: sprintHeader,
        mine: {
          entries: [
            briefEntry(
              createScrumItem("i1", {
                title: "Mine",
                status: "in-progress",
                responsible: createScrumResponsible("agent", "claude", {
                  kind: "session",
                  id: "s-1",
                }),
              }),
            ),
          ],
          more: 0,
        },
      }),
    )

    expect(text.split("\n")).toEqual([
      "Sprint 3 (2026-11-24 to 2026-11-30): 1/6 done",
      "Goal: voice input",
      "Mine (1)",
      "- in-progress | Mine | session s-1",
      "Next (0)",
      "- none",
      "Attention (0)",
      "- none",
      "",
    ])
  })

  it("writes the no-sprint line and no sprint header when there is no active sprint", () => {
    const text = formatScrumBriefHuman(createScrumBrief())

    expect(text).toContain("No active sprint.\n")
    expect(text).not.toMatch(/^Sprint /m)
    expect(text).not.toMatch(/^Goal:/m)
  })

  it("counts the items beyond a section limit and says how many more there are", () => {
    const many = Array.from({ length: 3 }, (_, index) =>
      briefEntry(
        createScrumItem(`n${index}`, {
          title: `Next ${index}`,
          status: "todo",
        }),
      ),
    )
    const text = formatScrumBriefHuman(createScrumBrief({ next: { entries: many, more: 4 } }))

    expect(text).toContain("Next (7)\n")
    expect(text).toContain("- 4 more\n")
  })

  it('describes a next item with no owner as "no owner" and a lost owner as orphaned', () => {
    const text = formatScrumBriefHuman(
      createScrumBrief({
        next: {
          entries: [
            briefEntry(createScrumItem("a", { title: "Free", status: "ready" })),
            briefEntry(
              createScrumItem("b", {
                title: "Lost",
                status: "in-progress",
                responsible: createScrumResponsible("agent", "codex", {
                  kind: "session",
                  id: "s-dead",
                }),
              }),
              null,
              "ended",
            ),
          ],
          more: 0,
        },
        orphanCount: 1,
      }),
    )

    expect(text).toContain("- ready | Free | no owner\n")
    expect(text).toContain("- in-progress | Lost | orphaned (session s-dead ended)\n")
    // The shown orphan is already on the page, so the total line is not repeated.
    expect(text).not.toContain("Orphaned:")
  })

  it("writes the orphan total only when more orphans exist than are shown", () => {
    const text = formatScrumBriefHuman(createScrumBrief({ orphanCount: 3 }))
    expect(text).toContain("Orphaned: 3 in total\n")
  })

  it("gives each attention reason its own words", () => {
    const text = formatScrumBriefHuman(
      createScrumBrief({
        attention: {
          entries: [
            briefEntry(createScrumItem("r", { title: "R", status: "in-review" }), "waiting-for-review"),
            briefEntry(createScrumItem("k", { title: "K", status: "blocked" }), "blocked"),
            briefEntry(createScrumItem("l", { title: "L", status: "blocked" }), "blocked-longest"),
          ],
          more: 0,
        },
      }),
    )

    expect(text).toContain("- in-review | R | waiting for review\n")
    expect(text).toContain("- blocked | K | blocked\n")
    expect(text).toContain("- blocked | L | blocked longest\n")
  })
})

describe("scrum item and sprint text", () => {
  it("lists items as a table with the responsible party and the sprint", () => {
    const text = formatScrumItemsHuman([
      createScrumItem("01A", {
        title: "First",
        status: "ready",
        sprintId: "sprint-3",
        responsible: createScrumResponsible("agent", "claude", { kind: "session", id: "s-8f2c" }),
      }),
    ])

    const [header, rule, row] = text.trimEnd().split("\n")
    expect(header).toMatch(/^ID\s+Type\s+Status\s+Responsible\s+Sprint\s+Title$/)
    expect(rule).toMatch(/^-+/)
    expect(row).toContain("agent:claude via session s-8f2c")
    expect(row.trim().endsWith("First")).toBe(true)
  })

  it("says there are no items when the list is empty", () => {
    expect(formatScrumItemsHuman([])).toBe("No items.\n")
  })

  it("shows an item with its links, history and whether it is lost", () => {
    const item = createScrumItem("01B", {
      title: "Detail",
      status: "in-progress",
      acceptance: ["tests pass", "docs updated"],
      responsible: createScrumResponsible("agent", "claude", { kind: "session", id: "s-gone" }),
      links: [{ kind: "proposal", id: "p-1", role: "related", linkedAt: null, linkedBy: null }],
      sprintHistory: [{ sprintId: "s", number: 2, outcome: "carried" }],
    })
    const text = formatScrumItemDetailHuman(createScrumItemDetail(item, { viaState: "missing", orphaned: true }))

    expect(text.split("\n")[0]).toBe("Item 01B: Detail")
    expect(text).toMatch(/Acceptance\s+tests pass; docs updated/)
    expect(text).toMatch(/Links\s+proposal p-1 \(related\)/)
    expect(text).toMatch(/Sprint history\s+Sprint 2 carried/)
    expect(text).toMatch(/Owner state\s+missing/)
    expect(text).toMatch(/Attention\s+orphaned/)
  })

  it("shows the sprint header, the counts and its items", () => {
    const detail = createScrumSprintDetail({
      items: [createScrumItem("01C", { title: "In sprint", status: "in-progress" })],
    })
    const text = formatScrumSprintDetailHuman(detail)

    expect(text.split("\n")[0]).toBe("Sprint 3: active, 1/6 done")
    expect(text).toMatch(/Days left\s+4/)
    expect(text).toMatch(/Dates\s+2026-11-24 to 2026-11-30/)
    expect(text).toContain("In sprint")
  })

  it("says a sprint has no items when it has none", () => {
    expect(formatScrumSprintDetailHuman(createScrumSprintDetail())).toContain("No items in this sprint.")
  })
})

describe("scrum feed and check text", () => {
  it("prints events as a table and says so when there are none", () => {
    expect(formatScrumFeedHuman([])).toBe("No events.\n")

    const text = formatScrumFeedHuman([createScrumEvent({ reason: "picked up" })])
    expect(text).toMatch(/^When\s+Actor\s+Action\s+Target\s+Reason/m)
    expect(text).toContain("agent:claude")
    expect(text).toContain("item.claim")
    expect(text).toContain("picked up")
  })

  it("reports a clean check in one line", () => {
    expect(formatScrumCheckHuman(createScrumCheckReport())).toBe("Scrum check: no problems found.\n")
  })

  it("lists every finding and each hint on its own line", () => {
    const text = formatScrumCheckHuman(
      createScrumCheckReport({
        ok: false,
        findings: [
          { code: "SCRUM_ID_DUPLICATE", path: "items/a.yaml", message: "ID is used twice." },
          { code: "SCRUM_EVENT_ACTION", path: "events/2026-11.jsonl", message: "Unknown action." },
        ],
        hints: [
          {
            code: "SCRUM_LINK_MISSING",
            path: "items/b.yaml",
            message: "Linked session not found.",
          },
        ],
      }),
    )

    expect(text).toContain("Scrum check: 2 problems found. Nothing was changed.")
    expect(text).toContain("  SCRUM_ID_DUPLICATE  items/a.yaml  ID is used twice.")
    expect(text).toContain("  SCRUM_EVENT_ACTION  events/2026-11.jsonl  Unknown action.")
    expect(text).toContain("Hints (not errors):")
    expect(text).toContain("  SCRUM_LINK_MISSING  items/b.yaml  Linked session not found.")
  })
})
