import { describe, expect, it } from "vite-plus/test"
import { formatScrumBriefHuman, formatScrumCheckHuman, formatScrumFeedHuman, formatScrumItemDetailHuman, formatScrumItemsHuman, formatScrumMilestonesHuman, formatScrumMilestoneWriteHuman } from "../../src/formatters/scrum"
import {
  briefEntry,
  createScrumBrief,
  createScrumCheckReport,
  createScrumEvent,
  createScrumItem,
  createScrumItemDetail,
  createScrumMilestone,
  createScrumResponsible,
} from "../commands/scrumTestHelpers"

describe("scrum brief text", () => {
  it("prints the milestones and the sections in order", () => {
    const text = formatScrumBriefHuman(
      createScrumBrief({
        milestones: [{ id: "m1", title: "Beta", targetDate: "2026-12-31", done: 1, total: 6, daysLeft: 16, overdue: false }],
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
      "Milestones (1)",
      "- Beta | 1/6 done | 2026-12-31, 16 days left",
      "Mine (1)",
      "- in-progress | Mine | session s-1",
      "Next (0)",
      "- none",
      "Attention (0)",
      "- none",
      "Due (0)",
      "- none",
      "",
    ])
  })

  it("writes the no-milestone line when there is no active milestone", () => {
    const text = formatScrumBriefHuman(createScrumBrief())

    expect(text).toContain("No active milestones.\n")
    expect(text).not.toMatch(/^Milestones /m)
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

describe("scrum item and milestone text", () => {
  it("lists items as a table with the responsible party, milestone and due date", () => {
    const text = formatScrumItemsHuman([
      createScrumItem("01A", {
        title: "First",
        status: "ready",
        milestoneId: "ms-3",
        dueDate: "2026-12-20",
        responsible: createScrumResponsible("agent", "claude", { kind: "session", id: "s-8f2c" }),
      }),
    ])

    const [header, rule, row] = text.trimEnd().split("\n")
    expect(header).toMatch(/^ID\s+Type\s+Status\s+Responsible\s+Milestone\s+Due\s+Title$/)
    expect(rule).toMatch(/^-+/)
    expect(row).toContain("agent:claude via session s-8f2c")
    expect(row).toContain("ms-3")
    expect(row).toContain("2026-12-20")
    expect(row.trim().endsWith("First")).toBe(true)
  })

  it("says there are no items when the list is empty", () => {
    expect(formatScrumItemsHuman([])).toBe("No items.\n")
  })

  it("shows an item with its milestone, due date, links and whether it is lost", () => {
    const item = createScrumItem("01B", {
      title: "Detail",
      status: "in-progress",
      acceptance: ["tests pass", "docs updated"],
      responsible: createScrumResponsible("agent", "claude", { kind: "session", id: "s-gone" }),
      links: [{ kind: "proposal", id: "p-1", role: "related", linkedAt: null, linkedBy: null }],
      milestoneId: "ms-3",
      dueDate: "2026-12-10",
      overdue: true,
    })
    const text = formatScrumItemDetailHuman(createScrumItemDetail(item, { viaState: "missing", orphaned: true }))

    expect(text.split("\n")[0]).toBe("Item 01B: Detail")
    expect(text).toMatch(/Acceptance\s+tests pass; docs updated/)
    expect(text).toMatch(/Links\s+proposal p-1 \(related\)/)
    expect(text).toMatch(/Milestone\s+ms-3/)
    expect(text).toMatch(/Due\s+2026-12-10 \(overdue\)/)
    expect(text).toMatch(/Owner state\s+missing/)
    expect(text).toMatch(/Attention\s+orphaned/)
  })

  it("lists milestones with target date, days left and progress", () => {
    const text = formatScrumMilestonesHuman([
      createScrumMilestone({ id: "m1", title: "Beta", done: 2, total: 8 }),
      createScrumMilestone({ id: "m2", title: "Archived", archived: true, status: "done", targetDate: null, daysLeft: null }),
    ])

    const [header, , first, second] = text.trimEnd().split("\n")
    expect(header).toMatch(/^ID\s+Status\s+Priority\s+Target\s+Progress\s+Title$/)
    expect(first).toContain("2026-12-31, 16 days left")
    expect(first).toContain("2/8")
    expect(second).toContain("done (archived)")
    expect(second).toContain("no target date")
  })

  it("says there are no milestones when the list is empty", () => {
    expect(formatScrumMilestonesHuman([])).toBe("No milestones.\n")
  })

  it("shows a written milestone with its target date and progress", () => {
    const text = formatScrumMilestoneWriteHuman("Updated the milestone.", createScrumMilestone({ daysLeft: 0, targetDate: "2026-12-15" }))

    expect(text.split("\n")[0]).toBe("Updated the milestone.")
    expect(text).toMatch(/Target date\s+2026-12-15, due today/)
    expect(text).toMatch(/Progress\s+1\/6 done/)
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
