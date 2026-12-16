import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"
import { createScrumItem } from "./scrumTestHelpers"

// Regression tests for the CLI side of D3: a stale write shows the stored version.

const scrum = (...args: string[]) => ["node", "hagi", "scrum", ...args]

describe("D3: a refused item write returns the stored version", () => {
  const latest = createScrumItem("item-1", {
    revision: 2,
    title: "Latest title",
    status: "in-progress",
    responsible: null,
  })

  it("text: names the stored revision and shows the key fields, and changes nothing", async () => {
    const { dependencies, stderr } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue({ succeeded: false, conflict: "stale", item: latest }),
    })

    expect(await runCli(scrum("item", "update", "item-1", "--title", "Mine", "--revision", "1"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    const message = stderr.join("")
    expect(message).toContain("stored revision is 2")
    expect(message).toContain("Latest stored version (revision 2):")
    expect(message).toContain("Title: Latest title")
    expect(message).toContain("Status: in-progress")
    expect(message).toContain("Nothing was changed")
  })

  it("--json: puts the stored item under error.details.latest", async () => {
    const { dependencies, stderr } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue({ succeeded: false, conflict: "stale", item: latest }),
    })

    expect(await runCli(scrum("item", "update", "item-1", "--title", "Mine", "--revision", "1", "--json"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    const error = JSON.parse(stderr.join("")).error
    expect(error.exitCode).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(error.details.latest).toMatchObject({
      id: "item-1",
      title: "Latest title",
      status: "in-progress",
      revision: 2,
    })
  })

  it("a conflict without a stored object still fails cleanly, with no details", async () => {
    const { dependencies, stderr } = createDependencies({
      updateScrumItem: vi.fn().mockResolvedValue({ succeeded: false, conflict: "stale", item: null }),
    })

    expect(await runCli(scrum("item", "update", "item-1", "--title", "Mine", "--revision", "1"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stderr.join("")).toContain("Nothing was changed")
  })
})
