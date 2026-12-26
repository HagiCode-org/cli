import { afterEach, describe, expect, it, vi } from "vitest"
import { sleepForMilliseconds } from "../../../src/runtime/commandContext"
import { sleepUnlessAborted, timerSleep } from "../../../src/runtime/lockWait"

afterEach(() => {
  vi.useRealTimers()
})

describe("an aborted sleep", () => {
  it.each([
    ["the run's clock", timerSleep],
    ["the default dependency", sleepForMilliseconds],
  ])("leaves no timer behind with %s, so the CLI can exit as soon as the work ends", async (_name, sleep) => {
    vi.useFakeTimers()
    const stopper = new AbortController()
    const sleeping = sleepUnlessAborted({ now: () => Date.now(), sleep }, 30_000, stopper.signal)
    expect(vi.getTimerCount()).toBe(1)

    stopper.abort()
    await sleeping

    expect(vi.getTimerCount()).toBe(0)
  })
})
