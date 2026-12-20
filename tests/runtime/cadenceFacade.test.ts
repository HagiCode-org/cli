import { create, type Message } from "@bufbuild/protobuf"
import { Code, ConnectError, createRouterTransport, type Transport } from "@connectrpc/connect"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { DeciderService } from "../../src/generated/grpc/hagicode/cadence/v1/decider_pb"
import { FiringRecordSchema, FiringService } from "../../src/generated/grpc/hagicode/cadence/v1/firing_pb"
import { HagiTaskDefinitionSchema, HagiTaskDefinitionService } from "../../src/generated/grpc/hagicode/cadence/v1/hagitask_definition_pb"
import { TriggerSchema, TriggerService } from "../../src/generated/grpc/hagicode/cadence/v1/trigger_pb"
import { createGrpcHagiApi } from "../../src/runtime/hagiApi"

// Replace only getGrpcTransport with an in-process router, so the real Connect clients and the real proto mappers run.
const transportHolder = vi.hoisted(() => ({ current: undefined as Transport | undefined }))
vi.mock("../../src/runtime/grpc/transport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/runtime/grpc/transport")>()),
  getGrpcTransport: () => transportHolder.current,
}))

const seen: { create?: Message; saved?: Message; list?: Message; bind?: Message; task?: Message; fire?: Message; confirm?: Message; cancel?: Message } = {}

/** A confirmation record as the backend writes it, for the wire tests. */
function confirmationRecord(projectId: string, firingId: string, state: string, reasonCode: string) {
  return create(FiringRecordSchema, {
    recordId: `${firingId}-c`,
    firingId,
    triggerId: "night",
    projectId,
    triggerKind: "scheduled",
    outcome: state === "confirmed" ? "confirmed" : "skipped",
    role: "confirmation",
    confirmationState: state,
    reasonCode,
    expiresAt: { seconds: 1766113200n },
    startedAt: { seconds: 1766109600n },
  })
}

beforeEach(() => {
  for (const key of Object.keys(seen)) {
    delete seen[key as keyof typeof seen]
  }
  transportHolder.current = createRouterTransport(({ service }) => {
    service(TriggerService, {
      createTrigger: (request) => {
        seen.create = request
        seen.saved = create(TriggerSchema, { ...request.body, id: "night", schemaVersion: "1.0", projectId: request.projectId })
        return { result: seen.saved }
      },
      getTrigger: () => ({ result: seen.saved }),
      bindHagiTask: (request) => {
        seen.bind = request
        return { result: create(TriggerSchema, { id: request.id, bindings: [{ hagiTaskId: request.hagiTaskId, enabled: request.enabled ?? true }] }) }
      },
    })
    service(FiringService, {
      listFirings: (request) => {
        seen.list = request
        return {
          result: {
            records: [
              create(FiringRecordSchema, {
                recordId: "r1",
                firingId: "f1",
                triggerId: "night",
                projectId: request.projectId,
                triggerKind: "scheduled",
                outcome: "skipped",
                gate: "quota",
                detail: { remaining: "10" },
                startedAt: { seconds: 1766109600n },
              }),
            ],
            nextToken: "tok",
          },
        }
      },
      confirmFiring: (request) => {
        seen.confirm = request
        if (request.firingId === "expired") {
          throw new ConnectError("Firing expired has expired.", Code.FailedPrecondition)
        }
        return { records: [confirmationRecord(request.projectId, request.firingId, "confirmed", "manual_confirmation_confirmed")] }
      },
      cancelFiring: (request) => {
        seen.cancel = request
        return { records: [confirmationRecord(request.projectId, request.firingId, "canceled", "manual_confirmation_canceled")] }
      },
    })
    service(HagiTaskDefinitionService, {
      createHagiTaskDefinition: (request) => {
        seen.task = request
        return { result: { definition: create(HagiTaskDefinitionSchema, { ...request.body, id: "report" }), warnings: [{ field: "x", message: "y" }] } }
      },
    })
    service(DeciderService, {
      fire: (request) => {
        seen.fire = request
        return { result: { accepted: false, reason: "not-bound", message: "no", dispatched: false } }
      },
    })
  })
})

describe("Cadence facade over the wire", () => {
  const api = createGrpcHagiApi()

  it("sends a camelCase trigger document and reads the saved trigger back", async () => {
    const trigger = await api.createCadenceTrigger("p-1", {
      name: "Night",
      enabled: true,
      wake: { type: "weekly", time: "02:00", timeZone: "Asia/Shanghai", daysOfWeek: ["mon", "fri"] },
      gates: [{ type: "quota", minRemainingPercent: 30 }],
      decider: { mode: "none" },
    })

    expect(seen.create).toMatchObject({ projectId: "p-1", body: { name: "Night", wake: { type: "weekly", daysOfWeek: ["mon", "fri"] } } })
    expect(trigger).toMatchObject({ id: "night", projectId: "p-1", wake: { type: "weekly", daysOfWeek: ["mon", "fri"] }, gates: [{ type: "quota", minRemainingPercent: 30 }] })
  })

  it("leaves enabled absent on bind unless it is given", async () => {
    await api.bindCadenceTask("p-1", "night", "report")
    expect((seen.bind as { enabled?: boolean }).enabled).toBeUndefined()
    await api.bindCadenceTask("p-1", "night", "report", false)
    expect((seen.bind as { enabled?: boolean }).enabled).toBe(false)
  })

  it("sends the firing filters and reads timestamps as RFC 3339 text", async () => {
    const page = await api.listCadenceFirings({ projectId: "p-1", triggerId: "night", outcome: "skipped", from: "2026-12-01T00:00:00Z", pageSize: 5 })

    expect(seen.list).toMatchObject({ projectId: "p-1", triggerId: "night", outcome: "skipped", pageSize: 5 })
    expect((seen.list as { from?: { seconds: bigint } }).from?.seconds).toBe(BigInt(Date.parse("2026-12-01T00:00:00Z") / 1000))
    expect(page.nextToken).toBe("tok")
    expect(page.records[0]).toMatchObject({ outcome: "skipped", gate: "quota", detail: { remaining: "10" }, startedAt: "2025-12-19T02:00:00Z" })
  })

  it("sends a definition with a free-form presetTaskInput", async () => {
    const saved = await api.createCadenceTask("p-1", { name: "Report", presetTaskId: "preset-1", presetTaskInput: { topic: "weekly", count: 3 }, agent: { heroId: "hero-1" } })

    expect(saved.definition).toMatchObject({ id: "report", presetTaskInput: { topic: "weekly", count: 3 }, agent: { heroId: "hero-1" } })
    expect(saved.warnings).toEqual([{ field: "x", message: "y" }])
  })

  it("returns a refused decider call as a normal result", async () => {
    const result = await api.cadenceDeciderFire({ triggerId: "night", hagiTaskId: "report", sessionId: "s-1" })

    expect(seen.fire).toMatchObject({ triggerId: "night", hagiTaskId: "report", sessionId: "s-1" })
    expect(result).toMatchObject({ accepted: false, reason: "not-bound", dispatched: false })
  })

  it("round-trips a manualConfirmation gate through create and get, with its defaults absent", async () => {
    const document = {
      name: "Claude window worker",
      enabled: true,
      wake: { type: "usageSnapshotUpdated", pollMinutes: 15 },
      gates: [
        { type: "quota", window: "five_hour", minRemainingPercent: 30, maxMinutesBeforeReset: 60 },
        { type: "manualConfirmation", timeoutMinutes: 60, skipDuringUnattendedHours: true },
      ],
      decider: { mode: "none" },
    }

    const created = await api.createCadenceTrigger("p-1", document)
    const read = await api.getCadenceTrigger("p-1", "night")

    expect((seen.create as { body?: { gates?: unknown } }).body?.gates).toMatchObject([
      { type: "quota", minRemainingPercent: 30, maxMinutesBeforeReset: 60 },
      { type: "manualConfirmation", timeoutMinutes: 60, skipDuringUnattendedHours: true },
    ])
    expect(created.gates).toMatchObject([
      { type: "quota", window: "five_hour", minRemainingPercent: 30, maxMinutesBeforeReset: 60 },
      { type: "manualConfirmation", timeoutMinutes: 60, skipDuringUnattendedHours: true },
    ])
    expect(read.gates).toEqual(created.gates)

    const bare = await api.createCadenceTrigger("p-1", { name: "Bare", enabled: true, wake: { type: "usageSnapshotUpdated" }, gates: [{ type: "manualConfirmation" }] })
    expect(bare.gates[0]).toMatchObject({ type: "manualConfirmation" })
    expect(bare.gates[0].timeoutMinutes).toBeUndefined()
    expect(bare.gates[0].skipDuringUnattendedHours).toBeUndefined()
  })

  it("sends the confirmation state filter and reads the confirmation fields of records", async () => {
    const page = await api.listCadenceFirings({ projectId: "p-1", confirmationState: "waiting_for_confirmation" })

    expect(seen.list).toMatchObject({ projectId: "p-1", confirmationState: "waiting_for_confirmation" })
    expect(page.records[0]).toMatchObject({ outcome: "skipped", gate: "quota" })
  })

  it("confirms a firing over the wire and reads back its records", async () => {
    const action = await api.confirmCadenceFiring("p-1", "fir-9")

    expect(seen.confirm).toMatchObject({ projectId: "p-1", firingId: "fir-9" })
    expect(action).toEqual({
      firingId: "fir-9",
      records: [
        {
          recordId: "fir-9-c",
          firingId: "fir-9",
          triggerId: "night",
          projectId: "p-1",
          triggerKind: "scheduled",
          outcome: "confirmed",
          role: "confirmation",
          confirmationState: "confirmed",
          reasonCode: "manual_confirmation_confirmed",
          expiresAt: "2025-12-19T03:00:00Z",
          startedAt: "2025-12-19T02:00:00Z",
          detail: {},
        },
      ],
    })
  })

  it("cancels a firing over the wire", async () => {
    const action = await api.cancelCadenceFiring("p-1", "fir-9")

    expect(seen.cancel).toMatchObject({ projectId: "p-1", firingId: "fir-9" })
    expect(action.records[0]).toMatchObject({ confirmationState: "canceled", reasonCode: "manual_confirmation_canceled" })
  })

  it("surfaces a refused confirm as a FailedPrecondition error", async () => {
    await expect(api.confirmCadenceFiring("p-1", "expired")).rejects.toMatchObject({ code: Code.FailedPrecondition })
  })
})
