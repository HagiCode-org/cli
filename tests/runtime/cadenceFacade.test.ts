import { create, type Message } from "@bufbuild/protobuf"
import { createRouterTransport, type Transport } from "@connectrpc/connect"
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

const seen: { create?: Message; list?: Message; bind?: Message; task?: Message; fire?: Message } = {}

beforeEach(() => {
  for (const key of Object.keys(seen)) {
    delete seen[key as keyof typeof seen]
  }
  transportHolder.current = createRouterTransport(({ service }) => {
    service(TriggerService, {
      createTrigger: (request) => {
        seen.create = request
        return { result: create(TriggerSchema, { ...request.body, id: "night", schemaVersion: "1.0", projectId: request.projectId }) }
      },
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
})
