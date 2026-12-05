import { create } from "@bufbuild/protobuf"
import { describe, expect, it } from "vite-plus/test"
import { formatJson } from "../../src/formatters/json"
import { formatScrumSprintCloseHuman } from "../../src/formatters/scrum"
import { ScrumCloseSummarySchema, ScrumItemSchema, ScrumSprintCloseWriteResultSchema, ScrumSprintSchema } from "../../src/generated/grpc/hagicode/project/v1/scrum_pb"
import { mapScrumItem, mapScrumSprintCloseWrite } from "../../src/runtime/scrumMapping"

// K1 fix pass (D5): the derived carried-over flag is read from the wire and kept on the item DTO.
describe("mapScrumItem carriedOver (K1 D5)", () => {
  it("passes the wire flag through, and is false when the backend did not set it", () => {
    const carried = mapScrumItem(create(ScrumItemSchema, { id: "i1", carriedOver: true }))
    const plain = mapScrumItem(create(ScrumItemSchema, { id: "i2" }))

    expect(carried.carriedOver).toBe(true)
    expect(plain.carriedOver).toBe(false)
  })
})

// K1 fix pass (D2): the backend's close numbers are mapped to disjoint CLI buckets, and the text, the JSON and the sprint report
// all show the same numbers, which add up to the committed total.
describe("sprint close numbers add up (K1 D2)", () => {
  // The same committed scenario as ScrumTrialFixTests.D2_CloseReport_SummaryLines_AddUpToTheItemsAtClose (backend). Wire values:
  // total 6, done 1, closedOther 3 (includes the 1 won't-do item), notDone 1, carried 2.
  const write = mapScrumSprintCloseWrite(
    create(ScrumSprintCloseWriteResultSchema, {
      succeeded: true,
      sprint: create(ScrumSprintSchema, { id: "s-1", number: 1, status: "closed" }),
      summary: create(ScrumCloseSummarySchema, {
        total: 6,
        done: 1,
        closedOther: 3,
        notDone: 1,
        carried: 2,
        offPlan: 0,
      }),
    }),
  )
  const summary = write.summary!

  // The sprint report the backend writes for that scenario (its "## Summary" block, as ScrumTrialFixTests asserts it).
  const REPORT_SUMMARY = [
    "- Items in the sprint at close: 6",
    "- Done: 1",
    "- Not done (won't do / won't fix): 1",
    "- Closed for another reason: 2",
    "- Carried over: 2 (to the top of the backlog)",
  ].join("\n")

  const reported = (label: string): number => {
    const line = REPORT_SUMMARY.split("\n").find((text) => text.startsWith(`- ${label}: `))
    return Number(line!.slice(`- ${label}: `.length).split(" ")[0])
  }

  it("the CLI buckets add up to the committed total", () => {
    expect(summary.done + summary.closedOther + summary.notDone + summary.carried).toBe(summary.total)
    expect(summary).toEqual({
      total: 6,
      done: 1,
      closedOther: 2,
      notDone: 1,
      carried: 2,
      offPlan: 0,
      carriedIntoSprintNumber: null,
    })
  })

  it("the report prints the same numbers as the CLI, and its buckets add up to the same total", () => {
    const items = reported("Items in the sprint at close")
    const done = reported("Done")
    const notDone = reported("Not done (won't do / won't fix)")
    const closedOther = reported("Closed for another reason")
    const carried = reported("Carried over")

    expect({ items, done, notDone, closedOther, carried }).toEqual({
      items: summary.total,
      done: summary.done,
      notDone: summary.notDone,
      closedOther: summary.closedOther,
      carried: summary.carried,
    })
    expect(done + notDone + closedOther + carried).toBe(items)
  })

  it("the human text prints the same numbers", () => {
    const text = formatScrumSprintCloseHuman(write.sprint!, summary)

    expect(text).toMatch(/^Items\s+6$/m)
    expect(text).toMatch(/^Done\s+1$/m)
    expect(text).toMatch(/^Closed other\s+2$/m)
    expect(text).toMatch(/^Not done\s+1$/m)
    expect(text).toMatch(/^Carried over\s+2$/m)
  })

  it("the --json output carries the same numbers", () => {
    const json = JSON.parse(formatJson(write)).summary

    expect(json).toMatchObject({ total: 6, done: 1, closedOther: 2, notDone: 1, carried: 2 })
    expect(json.done + json.closedOther + json.notDone + json.carried).toBe(json.total)
  })
})
