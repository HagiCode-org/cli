import { describe, expect, it, vi } from "vite-plus/test"
import { describeWake, formatCadenceTaskHuman, formatCadenceTaskListHuman } from "../../src/formatters/cadence"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createCadenceTask, createDependencies } from "./testHelpers"

const cadence = (...args: string[]) => ["node", "hagi", "cadence", ...args]

describe("hagi cadence trigger", () => {
  it("lists triggers of the project and prints a table with the wake", async () => {
    const { dependencies, api, stdout } = createDependencies()

    expect(await runCli(cadence("trigger", "list", "--project-id", " project-1 "), dependencies)).toBe(0)
    expect(api.listCadenceTriggers).toHaveBeenCalledExactlyOnceWith("project-1")
    expect(stdout.join("")).toContain("daily 02:00 Asia/Shanghai")
  })

  it("prints trigger problems in the list", async () => {
    const { dependencies, stdout } = createDependencies({
      listCadenceTriggers: vi.fn().mockResolvedValue({ triggers: [], problems: [{ filePath: "/p/bad.yaml", message: "broken" }] }),
    })

    expect(await runCli(cadence("trigger", "list", "--project-id", "p"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("No Cadence triggers found.")
    expect(stdout.join("")).toContain("/p/bad.yaml")
  })

  it("prints the list as JSON", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(cadence("trigger", "list", "--project-id", "p", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join("")).triggers[0].id).toBe("night")
  })

  it("exits with usage code 2 and no backend call when --project-id is missing", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(cadence("trigger", "list"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.listCadenceTriggers).not.toHaveBeenCalled()
  })

  it("creates a trigger from an inline JSON document", async () => {
    const { dependencies, api, stdout } = createDependencies()
    const document = { name: "Night", enabled: true, wake: { type: "daily", time: "02:00", timeZone: "Asia/Shanghai" } }

    expect(await runCli(cadence("trigger", "create", "--project-id", "p", "--input", JSON.stringify(document)), dependencies)).toBe(0)
    expect(api.createCadenceTrigger).toHaveBeenCalledExactlyOnceWith("p", document)
    expect(stdout.join("")).toMatch(/^Trigger created\n/)
  })

  it("refuses a non-object --input before any backend call", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(cadence("trigger", "create", "--project-id", "p", "--input", "[1]"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.createCadenceTrigger).not.toHaveBeenCalled()
  })

  it("replaces a trigger with update", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(cadence("trigger", "update", "--project-id", "p", "--id", "night", "--input", '{"name":"N"}'), dependencies)).toBe(0)
    expect(api.updateCadenceTrigger).toHaveBeenCalledExactlyOnceWith("p", "night", { name: "N" })
  })

  it("enables and disables through SetTriggerEnabled", async () => {
    const { dependencies, api, stdout } = createDependencies()

    expect(await runCli(cadence("trigger", "enable", "--project-id", "p", "--id", "night"), dependencies)).toBe(0)
    expect(await runCli(cadence("trigger", "disable", "--project-id", "p", "--id", "night"), dependencies)).toBe(0)
    expect(api.setCadenceTriggerEnabled).toHaveBeenNthCalledWith(1, "p", "night", true)
    expect(api.setCadenceTriggerEnabled).toHaveBeenNthCalledWith(2, "p", "night", false)
    expect(stdout.join("")).toContain("Trigger enabled")
    expect(stdout.join("")).toContain("Trigger disabled")
  })

  it("binds with enabled left unset, and disabled with --disabled", async () => {
    const { dependencies, api } = createDependencies()

    await runCli(cadence("trigger", "bind", "--project-id", "p", "--id", "night", "--task-id", "report"), dependencies)
    await runCli(cadence("trigger", "bind", "--project-id", "p", "--id", "night", "--task-id", "report", "--disabled"), dependencies)
    expect(api.bindCadenceTask).toHaveBeenNthCalledWith(1, "p", "night", "report", undefined)
    expect(api.bindCadenceTask).toHaveBeenNthCalledWith(2, "p", "night", "report", false)
  })

  it("unbinds and lists bindings", async () => {
    const { dependencies, api, stdout } = createDependencies({
      listCadenceBindings: vi.fn().mockResolvedValue([{ hagiTaskId: "gone", enabled: true, missing: true }]),
    })

    expect(await runCli(cadence("trigger", "unbind", "--project-id", "p", "--id", "night", "--task-id", "report"), dependencies)).toBe(0)
    expect(api.unbindCadenceTask).toHaveBeenCalledExactlyOnceWith("p", "night", "report")
    expect(await runCli(cadence("trigger", "bindings", "--project-id", "p", "--id", "night"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("missing")
  })

  it("deletes a trigger and reports it as JSON", async () => {
    const { dependencies, api, stdout } = createDependencies()

    expect(await runCli(cadence("trigger", "delete", "--project-id", "p", "--id", "night", "--json"), dependencies)).toBe(0)
    expect(api.deleteCadenceTrigger).toHaveBeenCalledExactlyOnceWith("p", "night")
    expect(JSON.parse(stdout.join(""))).toEqual({ triggerId: "night", deleted: true })
  })

  it("fires a trigger by hand and prints the firing id", async () => {
    const { dependencies, api, stdout } = createDependencies({
      fireCadenceTrigger: vi.fn().mockResolvedValue({
        firingId: "fir-7",
        records: [
          {
            recordId: "r1",
            firingId: "fir-7",
            triggerId: "night",
            projectId: "p",
            hagiTaskId: "report",
            triggerKind: "manual",
            outcome: "created",
            startedAt: "2026-12-19T02:00:00Z",
            sessionId: "session-3",
          },
        ],
      }),
    })

    expect(await runCli(cadence("trigger", "run", "--project-id", "p", "--id", "night"), dependencies)).toBe(0)
    expect(api.fireCadenceTrigger).toHaveBeenCalledExactlyOnceWith("p", "night")
    expect(stdout.join("")).toContain("fir-7")
    expect(stdout.join("")).toContain("session-3")
  })
})

describe("hagi cadence task", () => {
  it("lists, gets and runs definitions", async () => {
    const { dependencies, api, stdout } = createDependencies({
      runCadenceTask: vi.fn().mockResolvedValue({ sessionId: "session-4", dispatched: false, skipReason: "preflight" }),
    })

    expect(await runCli(cadence("task", "list", "--project-id", "p"), dependencies)).toBe(0)
    expect(await runCli(cadence("task", "get", "--project-id", "p", "--id", "report"), dependencies)).toBe(0)
    expect(await runCli(cadence("task", "run", "--project-id", "p", "--id", "report"), dependencies)).toBe(0)
    expect(api.listCadenceTasks).toHaveBeenCalledExactlyOnceWith("p")
    expect(api.getCadenceTask).toHaveBeenCalledExactlyOnceWith("p", "report")
    expect(api.runCadenceTask).toHaveBeenCalledExactlyOnceWith("p", "report")
    expect(stdout.join("")).toContain("preflight")
  })

  it("creates a definition and prints the warnings", async () => {
    const { dependencies, api, stdout } = createDependencies({
      createCadenceTask: vi.fn().mockResolvedValue({ definition: createCadenceTask("report"), warnings: [{ field: "preflight.timeoutSeconds", message: "defaulted" }] }),
    })

    expect(await runCli(cadence("task", "create", "--project-id", "p", "--input", '{"name":"Report"}'), dependencies)).toBe(0)
    expect(api.createCadenceTask).toHaveBeenCalledExactlyOnceWith("p", { name: "Report" })
    expect(stdout.join("")).toContain("preflight.timeoutSeconds: defaulted")
  })

  it("updates and deletes a definition", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(cadence("task", "update", "--project-id", "p", "--id", "report", "--input", '{"name":"R"}'), dependencies)).toBe(0)
    expect(await runCli(cadence("task", "delete", "--project-id", "p", "--id", "report"), dependencies)).toBe(0)
    expect(api.updateCadenceTask).toHaveBeenCalledExactlyOnceWith("p", "report", { name: "R" })
    expect(api.deleteCadenceTask).toHaveBeenCalledExactlyOnceWith("p", "report")
  })
})

describe("hagi cadence firing list", () => {
  it("passes the filters and the page size", async () => {
    const { dependencies, api } = createDependencies()

    expect(
      await runCli(
        cadence("firing", "list", "--project-id", "p", "--trigger-id", "night", "--task-id", "report", "--outcome", "skipped", "--from", "2026-12-01T00:00:00Z", "--page-size", "20"),
        dependencies,
      ),
    ).toBe(0)
    expect(api.listCadenceFirings).toHaveBeenCalledExactlyOnceWith({
      projectId: "p",
      triggerId: "night",
      hagiTaskId: "report",
      outcome: "skipped",
      from: "2026-12-01T00:00:00Z",
      to: undefined,
      pageSize: 20,
      continuationToken: undefined,
    })
  })

  it("prints a gate skip reason and the continuation token", async () => {
    const { dependencies, stdout } = createDependencies({
      listCadenceFirings: vi.fn().mockResolvedValue({
        records: [
          {
            recordId: "r1",
            firingId: "f1",
            triggerId: "night",
            projectId: "p",
            triggerKind: "scheduled",
            outcome: "skipped",
            gate: "quota",
            gateReason: "below-min-remaining",
            occurrences: 3,
            startedAt: "2026-12-19T02:00:00Z",
          },
        ],
        nextToken: "tok-2",
        problems: [],
      }),
    })

    expect(await runCli(cadence("firing", "list", "--project-id", "p"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("quota:below-min-remaining x3")
    expect(stdout.join("")).toContain("--continuation-token tok-2")
  })

  it.each([["--page-size", "0"], ["--page-size", "501"], ["--page-size", "x"], ["--from", "yesterday"]])("refuses %s %s before any backend call", async (flag, value) => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(cadence("firing", "list", "--project-id", "p", flag, value), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.listCadenceFirings).not.toHaveBeenCalled()
  })
})

describe("hagi cadence fire (decider call)", () => {
  it("uses --session over HAGI_SESSION_ID and prints the new session", async () => {
    const { dependencies, api, stdout } = createDependencies()
    dependencies.env.HAGI_SESSION_ID = "from-env"

    expect(await runCli(cadence("fire", "--trigger-id", "night", "--task-id", "report", "--session", "mine"), dependencies)).toBe(0)
    expect(api.cadenceDeciderFire).toHaveBeenCalledExactlyOnceWith({ triggerId: "night", hagiTaskId: "report", sessionId: "mine" })
    expect(stdout.join("")).toContain("session-9")
  })

  it("falls back to HAGI_SESSION_ID", async () => {
    const { dependencies, api } = createDependencies()
    dependencies.env.HAGI_SESSION_ID = " from-env "

    expect(await runCli(cadence("fire", "--trigger-id", "night", "--task-id", "report"), dependencies)).toBe(0)
    expect(api.cadenceDeciderFire).toHaveBeenCalledWith({ triggerId: "night", hagiTaskId: "report", sessionId: "from-env" })
  })

  it("exits with usage code 2 and no call when no session is known", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(cadence("fire", "--trigger-id", "night", "--task-id", "report"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.cadenceDeciderFire).not.toHaveBeenCalled()
  })

  it("prints a refusal and exits 30", async () => {
    const { dependencies, stdout, stderr } = createDependencies({
      cadenceDeciderFire: vi.fn().mockResolvedValue({ accepted: false, reason: "already-fired", message: "Fired once.", dispatched: false }),
    })

    expect(await runCli(cadence("fire", "--trigger-id", "night", "--task-id", "report", "--session", "mine"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stdout.join("")).toContain("Fire refused: already-fired")
    expect(stderr.join("")).toContain("already-fired")
  })
})

describe("cadence formatters for interval windows and scenario prompts", () => {
  it("formats interval wake with anchorAt and window bounds", () => {
    expect(
      describeWake({
        type: "interval",
        everyMinutes: 4320,
        anchorAt: "2026-11-28T07:00:00Z",
        windowStart: "2026-11-28T07:00:00Z",
        windowEnd: "2027-11-28T07:59:00Z",
      }),
    ).toBe("every 4320 min from 2026-11-28T07:00:00Z (window 2026-11-28T07:00:00Z..2027-11-28T07:59:00Z)")
  })

  it("formats Evolution promptId and scriptKey definitions in detail and list views", () => {
    const task = {
      ...createCadenceTask(),
      id: "ht-evo",
      name: "Self Evolution review",
      presetTaskId: "",
      promptId: "evolution.en-US",
      scriptKey: "hagitask.evolution",
    }
    const detail = formatCadenceTaskHuman(task)
    expect(detail).toContain("evolution.en-US")
    expect(detail).toContain("hagitask.evolution")
    expect(detail).not.toContain("Preset task")

    const list = formatCadenceTaskListHuman({ definitions: [task], problems: [] })
    expect(list).toContain("evolution.en-US")
  })
})
