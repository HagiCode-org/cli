import { Code, ConnectError } from "@connectrpc/connect"
import { describe, expect, it, vi } from "vite-plus/test"
import { formatJson } from "../../src/formatters/json"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"
import { createScrumSprint, createScrumSprintDetail } from "./scrumTestHelpers"

const scrum = (...args: string[]) => ["node", "hagi", "scrum", ...args]

const REPORT = "# Sprint 3 report\n\n1 of 6 done. Voice input works.\n"
const SPRINT_ID = "01HSPRINT000000000000000003"

const closedWithReport = () =>
  createScrumSprintDetail({
    sprint: createScrumSprint({ id: SPRINT_ID, number: 3, status: "closed" }),
    reportMarkdown: REPORT,
  })

describe("hagi scrum sprint report", () => {
  it("prints the report text of a closed sprint, given its ID", async () => {
    const { dependencies, api, stdout, stderr } = createDependencies({
      getScrumSprint: vi.fn().mockResolvedValue(closedWithReport()),
    })

    expect(await runCli(scrum("sprint", "report", SPRINT_ID), dependencies)).toBe(0)
    expect(api.getScrumSprint).toHaveBeenCalledWith(SPRINT_ID)
    expect(stdout.join("")).toBe(REPORT)
    expect(stderr.join("")).toBe("")
  })

  it("accepts the sprint number as well as the ID, and looks it up among all sprints", async () => {
    const { dependencies, api, stdout } = createDependencies({
      listScrumSprints: vi
        .fn()
        .mockResolvedValue([createScrumSprint({ id: "01HSPRINT000000000000000002", number: 2, status: "closed" }), createScrumSprint({ id: SPRINT_ID, number: 3, status: "closed" })]),
      getScrumSprint: vi.fn().mockResolvedValue(closedWithReport()),
    })

    expect(await runCli(scrum("sprint", "report", "3"), dependencies)).toBe(0)
    expect(api.listScrumSprints).toHaveBeenCalledWith(true)
    expect(api.getScrumSprint).toHaveBeenCalledWith(SPRINT_ID)
    expect(stdout.join("")).toBe(REPORT)
  })

  it("prints the sprint and the report as deterministic JSON with --json", async () => {
    const detail = closedWithReport()
    const { dependencies, stdout } = createDependencies({
      getScrumSprint: vi.fn().mockResolvedValue(detail),
    })

    expect(await runCli(scrum("sprint", "report", SPRINT_ID, "--json"), dependencies)).toBe(0)
    expect(stdout.join("")).toBe(formatJson({ sprint: detail.sprint, reportMarkdown: REPORT }))
  })

  it("fails with a clear message when the sprint is open, and prints no report", async () => {
    const { dependencies, stdout, stderr } = createDependencies({
      getScrumSprint: vi.fn().mockResolvedValue(
        createScrumSprintDetail({
          sprint: createScrumSprint({ id: SPRINT_ID, number: 3, status: "active" }),
          reportMarkdown: null,
        }),
      ),
    })

    expect(await runCli(scrum("sprint", "report", SPRINT_ID), dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)
    expect(stdout.join("")).toBe("")
    expect(stderr.join("")).toContain("Sprint 3 is active, so it has no report.")
  })

  it("fails with a clear message when a closed sprint has no report on file", async () => {
    const { dependencies, stderr } = createDependencies({
      getScrumSprint: vi.fn().mockResolvedValue(
        createScrumSprintDetail({
          sprint: createScrumSprint({ id: SPRINT_ID, number: 3, status: "closed" }),
          reportMarkdown: null,
        }),
      ),
    })

    expect(await runCli(scrum("sprint", "report", SPRINT_ID), dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)
    expect(stderr.join("")).toContain("Sprint 3 is closed but has no report on file.")
  })

  it("fails as not found for a sprint number that does not exist", async () => {
    const { dependencies, api, stderr } = createDependencies({
      listScrumSprints: vi.fn().mockResolvedValue([createScrumSprint({ id: SPRINT_ID, number: 3, status: "closed" })]),
      getScrumSprint: vi.fn(),
    })

    expect(await runCli(scrum("sprint", "report", "9"), dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)
    expect(stderr.join("")).toContain("No sprint numbered 9.")
    expect(api.getScrumSprint).not.toHaveBeenCalled()
  })

  it("fails as not found for an unknown ID, without an HTTP status in the message", async () => {
    const { dependencies, stderr } = createDependencies({
      getScrumSprint: vi.fn().mockRejectedValue(new ConnectError("No sprint.", Code.NotFound)),
    })

    expect(await runCli(scrum("sprint", "report", "nope"), dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)
    expect(stderr.join("")).toContain("No sprint with ID 'nope'.")
    expect(stderr.join("")).not.toMatch(/HTTP|404/)
  })

  it("is registered under sprint with a report verb and no delete verb", async () => {
    const { dependencies, stdout } = createDependencies()
    expect(await runCli(scrum("sprint", "--help"), dependencies)).toBe(0)
    expect(stdout.join("")).toMatch(/\breport\b/)
    expect(stdout.join("")).not.toMatch(/\bdelete\b/)
  })
})
