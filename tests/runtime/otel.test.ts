import { afterEach, describe, expect, it, vi } from "vitest"
import { endCommandSpan, getTraceparent, parseOtlpHeaders, startCommandSpan } from "../../src/runtime/otel"

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("CLI telemetry", () => {
  it("stays off without an endpoint", async () => {
    const fetch = vi.fn()
    vi.stubGlobal("fetch", fetch)
    const span = startCommandSpan({})
    expect(span).toBeUndefined()
    expect(getTraceparent()).toBeUndefined()
    await endCommandSpan(span, 0)
    expect(fetch).not.toHaveBeenCalled()
  })

  it("sends one span and ignores a failing collector", async () => {
    const fetch = vi.fn().mockRejectedValue(new Error("down"))
    vi.stubGlobal("fetch", fetch)
    const span = startCommandSpan({ HAGI_OTLP_ENDPOINT: "http://collector/api/default/" })!
    span.command = "project list"
    expect(getTraceparent()).toBe(`00-${span.traceId}-${span.spanId}-01`)

    await expect(endCommandSpan(span, 3)).resolves.toBeUndefined()

    expect(fetch).toHaveBeenCalledOnce()
    expect(fetch.mock.calls[0]?.[0]).toBe("http://collector/api/default/v1/traces")
    expect(fetch.mock.calls[0]?.[1]?.body).toContain('"name":"hagi project list"')
  })

  it("keeps Base64 padding in header values", () => {
    expect(parseOtlpHeaders("Authorization=Basic YQ==,stream-name=cli")).toEqual({ Authorization: "Basic YQ==", "stream-name": "cli" })
  })
})
