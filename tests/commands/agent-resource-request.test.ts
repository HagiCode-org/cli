import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { currentWorkingDirectory } from "../../src/commands/agent/resource/shared"
import { createDependencies } from "./testHelpers"

const run = (...args: string[]) => ["node", "hagi", "agent", "resource", "run", ...args]

/**
 * The CLI side of design D6: the request vector a `run` builds. The acquire call is refused right after it is recorded, so no
 * command starts and nothing is measured; only what the CLI sends is under test. The server orders the amounts.
 */
async function requestFor(args: string[]) {
  const refused = new Error("stop after the request vector")
  const made = createDependencies({
    acquireResourceLease: vi.fn().mockRejectedValue(refused),
  })
  const code = await runCli(run(...args), made.dependencies)
  const acquire = made.api.acquireResourceLease as unknown as ReturnType<typeof vi.fn>
  return { code, request: acquire.mock.calls[0]?.[0] as Record<string, unknown> | undefined, stderr: made.stderr.join("") }
}

describe("resource run request vector (task 5.3, design D6)", () => {
  it("sends only the claim and the working directory when nothing else is typed", async () => {
    const { request } = await requestFor(["domain-test", "--", "true"])
    const top = currentWorkingDirectory()
    expect(request).toMatchObject({
      claims: [{ name: "domain-test", workingDirectory: top }],
      kind: "run",
      variant: "default",
      amounts: {},
    })
    // A scope is sent only when the user passed --scope: the definition's own scope applies otherwise.
    expect(request?.claims).toEqual([{ name: "domain-test", workingDirectory: top }])
    expect(Object.prototype.hasOwnProperty.call((request!.claims as object[])[0], "scope")).toBe(false)
  })

  it("sends --memory and --cpu as pool amounts, the scope as typed, and the extra resources in the same request", async () => {
    const { request } = await requestFor(["domain-test", "--memory", "8GiB", "--cpu", "4", "--scope", "host", "--with", "openai-api", "--with", "build", "--variant", "nightly", "--", "true"])
    const top = currentWorkingDirectory()
    expect(request).toMatchObject({
      claims: [
        { name: "domain-test", scope: "host", workingDirectory: top },
        { name: "openai-api", workingDirectory: top },
        { name: "build", workingDirectory: top },
      ],
      amounts: { memory: 8 * 1024 ** 3, cpu: 4 },
      variant: "nightly",
      label: "resource run domain-test+openai-api+build",
    })
  })

  it("sends a memory amount typed in bytes or MiB as bytes, and no amount for a pool that was not typed", async () => {
    const bytes = await requestFor(["domain-test", "--memory", "512MiB", "--", "true"])
    expect(bytes.request?.amounts).toEqual({ memory: 512 * 1024 ** 2 })
    const plain = await requestFor(["domain-test", "--cpu", "2", "--", "true"])
    expect(plain.request?.amounts).toEqual({ cpu: 2 })
  })

  it("refuses a malformed amount or scope before any call, with the usage exit code", async () => {
    for (const args of [
      ["domain-test", "--memory", "banana", "--", "true"],
      ["domain-test", "--cpu", "0", "--", "true"],
      ["domain-test", "--scope", "galaxy", "--", "true"],
    ]) {
      const { code, request } = await requestFor(args)
      expect(code, args.join(" ")).toBe(EXIT_CODES.USAGE)
      expect(request, args.join(" ")).toBeUndefined()
    }
  })
})
