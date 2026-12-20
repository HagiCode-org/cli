import { Code, ConnectError } from "@connectrpc/connect"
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

/** The acceptance configuration of a claude-window trigger, as `hagi cadence trigger create --input` receives it. */
const acceptanceTrigger = {
  name: "Claude window worker",
  enabled: true,
  wake: { type: "usageSnapshotUpdated", pollMinutes: 15 },
  gates: [
    { type: "quota", window: "five_hour", minRemainingPercent: 30, maxMinutesBeforeReset: 60 },
    { type: "manualConfirmation", timeoutMinutes: 60, skipDuringUnattendedHours: true },
  ],
  decider: { mode: "none" },
}

describe("hagi cadence trigger with a manualConfirmation gate", () => {
  it("sends the acceptance configuration unchanged on create", async () => {
    const { dependencies, api, stdout } = createDependencies({
      createCadenceTrigger: vi.fn().mockResolvedValue({ id: "claude-window-worker", ...acceptanceTrigger, schemaVersion: "1.0", projectId: "p", bindings: [] }),
    })

    expect(await runCli(cadence("trigger", "create", "--project-id", "p", "--input", JSON.stringify(acceptanceTrigger)), dependencies)).toBe(0)
    expect(api.createCadenceTrigger).toHaveBeenCalledExactlyOnceWith("p", acceptanceTrigger)
    expect(stdout.join("")).toContain("quota >=30% left, reset within 60 min; manual confirmation, timeout 60 min, skipped during unattended hours")
  })

  it("prints the gate with its default timeout and no unattended skip", async () => {
    const { dependencies, stdout } = createDependencies({
      getCadenceTrigger: vi.fn().mockResolvedValue({
        id: "t",
        schemaVersion: "1.0",
        name: "T",
        projectId: "p",
        enabled: true,
        gates: [{ type: "manualConfirmation" }],
        bindings: [],
      }),
    })

    expect(await runCli(cadence("trigger", "get", "--project-id", "p", "--id", "t"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("manual confirmation, timeout 60 min")
    expect(stdout.join("")).not.toContain("skipped during unattended hours")
  })

  it("prints the acceptance trigger as JSON on get, with both gate fields", async () => {
    const saved = { id: "claude-window-worker", schemaVersion: "1.0", projectId: "p", bindings: [], ...acceptanceTrigger }
    const { dependencies, stdout } = createDependencies({ getCadenceTrigger: vi.fn().mockResolvedValue(saved) })

    expect(await runCli(cadence("trigger", "get", "--project-id", "p", "--id", "claude-window-worker", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join("")).trigger.gates[1]).toEqual({ type: "manualConfirmation", timeoutMinutes: 60, skipDuringUnattendedHours: true })
  })
})

describe("hagi cadence firing confirmation", () => {
  const confirmedRecords = [
    {
      recordId: "c1",
      firingId: "fir-9",
      triggerId: "claude-window-worker",
      projectId: "p",
      triggerKind: "scheduled",
      outcome: "waiting",
      role: "confirmation",
      confirmationState: "confirmed",
      reasonCode: "manual_confirmation_confirmed",
      expiresAt: "2026-12-19T03:00:00Z",
      startedAt: "2026-12-19T02:00:00Z",
    },
    {
      recordId: "r1",
      firingId: "fir-9",
      triggerId: "claude-window-worker",
      projectId: "p",
      hagiTaskId: "report",
      triggerKind: "scheduled",
      outcome: "created",
      sessionId: "session-8",
      startedAt: "2026-12-19T02:30:00Z",
    },
  ]

  it("confirms a waiting firing and prints its records", async () => {
    const { dependencies, api, stdout } = createDependencies({
      confirmCadenceFiring: vi.fn().mockResolvedValue({ firingId: "fir-9", records: confirmedRecords }),
    })

    expect(await runCli(cadence("firing", "confirm", "--project-id", "p", "--firing-id", "fir-9"), dependencies)).toBe(0)
    expect(api.confirmCadenceFiring).toHaveBeenCalledExactlyOnceWith("p", "fir-9")
    expect(stdout.join("")).toContain("Firing fir-9 confirmed")
    expect(stdout.join("")).toContain("manual_confirmation_confirmed")
    expect(stdout.join("")).toContain("session-8")
  })

  it("prints the confirm result as JSON", async () => {
    const { dependencies, stdout } = createDependencies({
      confirmCadenceFiring: vi.fn().mockResolvedValue({ firingId: "fir-9", records: confirmedRecords }),
    })

    expect(await runCli(cadence("firing", "confirm", "--project-id", "p", "--firing-id", "fir-9", "--json"), dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual({ firingId: "fir-9", records: confirmedRecords })
  })

  it("cancels a waiting firing and starts nothing", async () => {
    const canceled = [{ ...confirmedRecords[0], confirmationState: "canceled", reasonCode: "manual_confirmation_canceled", outcome: "skipped" }]
    const { dependencies, api, stdout } = createDependencies({
      cancelCadenceFiring: vi.fn().mockResolvedValue({ firingId: "fir-9", records: canceled }),
    })

    expect(await runCli(cadence("firing", "cancel", "--project-id", "p", "--firing-id", "fir-9"), dependencies)).toBe(0)
    expect(api.cancelCadenceFiring).toHaveBeenCalledExactlyOnceWith("p", "fir-9")
    expect(stdout.join("")).toContain("Firing fir-9 canceled")
    expect(stdout.join("")).toContain("manual_confirmation_canceled")
    expect(api.confirmCadenceFiring).not.toHaveBeenCalled()
  })

  it("exits non-zero and prints the refusal when a confirm is refused, and does not print success", async () => {
    const { dependencies, stdout, stderr } = createDependencies({
      confirmCadenceFiring: vi.fn().mockRejectedValue(new ConnectError("Firing fir-9 has expired.", Code.FailedPrecondition)),
    })

    const exitCode = await runCli(cadence("firing", "confirm", "--project-id", "p", "--firing-id", "fir-9"), dependencies)

    expect(exitCode).not.toBe(0)
    expect(stdout.join("")).not.toContain("confirmed")
    expect(stderr.join("")).toContain("Firing fir-9 has expired.")
  })

  it("exits non-zero when a cancel is refused for a firing that is not waiting", async () => {
    const { dependencies, stderr } = createDependencies({
      cancelCadenceFiring: vi.fn().mockRejectedValue(new ConnectError("Firing fir-9 is not waiting.", Code.FailedPrecondition)),
    })

    expect(await runCli(cadence("firing", "cancel", "--project-id", "p", "--firing-id", "fir-9", "--json"), dependencies)).not.toBe(0)
    expect(stderr.join("")).toContain("Firing fir-9 is not waiting.")
  })

  it("requires --firing-id before any backend call", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(cadence("firing", "confirm", "--project-id", "p"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(cadence("firing", "cancel", "--project-id", "p"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.confirmCadenceFiring).not.toHaveBeenCalled()
    expect(api.cancelCadenceFiring).not.toHaveBeenCalled()
  })
})

describe("hagi cadence firing list with confirmation", () => {
  it("passes the confirmation state filter", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(cadence("firing", "list", "--project-id", "p", "--state", "waiting_for_confirmation"), dependencies)).toBe(0)
    expect(api.listCadenceFirings).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ projectId: "p", confirmationState: "waiting_for_confirmation" }))
  })

  it("refuses an unknown state before any backend call", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(cadence("firing", "list", "--project-id", "p", "--state", "pending"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.listCadenceFirings).not.toHaveBeenCalled()
  })

  it("shows the state, expiry and reason code of confirmation records", async () => {
    const { dependencies, stdout } = createDependencies({
      listCadenceFirings: vi.fn().mockResolvedValue({
        records: [
          {
            recordId: "c1",
            firingId: "fir-9",
            triggerId: "claude-window-worker",
            projectId: "p",
            triggerKind: "scheduled",
            outcome: "waiting",
            role: "confirmation",
            confirmationState: "waiting_for_confirmation",
            reasonCode: "manual_confirmation_required",
            expiresAt: "2026-12-19T03:00:00Z",
            startedAt: "2026-12-19T02:00:00Z",
          },
        ],
        problems: [],
      }),
    })

    expect(await runCli(cadence("firing", "list", "--project-id", "p"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("Confirmation")
    expect(stdout.join("")).toContain("waiting_for_confirmation")
    expect(stdout.join("")).toContain("2026-12-19T03:00:00Z")
    expect(stdout.join("")).toContain("manual_confirmation_required")
  })

  it("keeps the table unchanged when no record carries a confirmation field", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(cadence("firing", "list", "--project-id", "p"), dependencies)).toBe(0)
    expect(stdout.join("")).not.toContain("Confirmation")
    expect(stdout.join("")).not.toContain("Expires")
  })
})

