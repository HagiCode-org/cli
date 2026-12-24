import { toJson } from "@bufbuild/protobuf"
import { describe, expect, it } from "vite-plus/test"
import { TriggerSchema } from "../../src/generated/grpc/hagicode/cadence/v1/trigger_pb"
import { UpdateLoopLedgerRequestDtoSchema, UpdateLoopSettingsRequestDtoSchema } from "../../src/generated/grpc/hagicode/loop/v1/loop_pb"
import { CreateHagiTaskSessionRequestSchema, CreateSessionRequestSchema } from "../../src/generated/grpc/hagicode/session/v1/sessions_pb"
import { dtoToProto } from "../../src/runtime/grpc/mappers"

describe("request bodies of the Loop and quota features", () => {
  it("keeps the revision, the settings and the new session fields on the wire", () => {
    expect(toJson(UpdateLoopLedgerRequestDtoSchema, dtoToProto(UpdateLoopLedgerRequestDtoSchema, { expectedRevision: 7, nextStep: "" }))).toEqual({
      expectedRevision: "7",
      nextStep: "",
    })
    expect(
      toJson(UpdateLoopSettingsRequestDtoSchema, dtoToProto(UpdateLoopSettingsRequestDtoSchema, { intervalMinutes: 0, allowPush: false, pauseUntilUtc: "2026-12-25T00:00:00.000Z" })),
    ).toEqual({ intervalMinutes: 0, allowPush: false, pauseUntilUtc: "2026-12-25T00:00:00Z" })
    expect(toJson(CreateSessionRequestSchema, dtoToProto(CreateSessionRequestSchema, { quotaProfileId: "yield" }))).toMatchObject({ quotaProfileId: "yield" })
    expect(toJson(CreateHagiTaskSessionRequestSchema, dtoToProto(CreateHagiTaskSessionRequestSchema, { quotaParentSessionId: "parent" }))).toMatchObject({
      quotaParentSessionId: "parent",
    })
    expect(toJson(TriggerSchema, dtoToProto(TriggerSchema, { fire: { dispatch: { maxParallel: 2, order: "shuffle" } } }))).toMatchObject({
      fire: { dispatch: { maxParallel: 2, order: "shuffle" } },
    })
  })
})
