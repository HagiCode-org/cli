import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { CliOperationFailedError, EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies, INSTANCE_PATHS_FIXTURE } from "./testHelpers"

describe("system paths", () => {
  it("prints the instance paths as a key/value table", async () => {
    const { dependencies, api, stdout } = createDependencies()

    expect(await runCli(["node", "hagi", "system", "paths"], dependencies)).toBe(0)
    expect(api.getInstancePaths).toHaveBeenCalledTimes(1)

    const output = stdout.join("")
    expect(output).toMatch(/^dataRoot\s+\/srv\/hagicode\/data$/m)
    expect(output).toMatch(/^logsDir\s+\/srv\/hagicode\/logs$/m)
    expect(output).toMatch(/^environmentName\s+Production$/m)
    expect(output).toMatch(/^listenUrls\s+\["http:\/\/0\.0\.0\.0:35167"\]$/m)
  })

  it("prints the full object with --json", async () => {
    const { dependencies, stdout } = createDependencies()

    expect(await runCli(["node", "hagi", "system", "paths", "--json"], dependencies)).toBe(0)
    expect(JSON.parse(stdout.join(""))).toEqual(INSTANCE_PATHS_FIXTURE)
  })

  it("reports the too-old backend message with the operation exit code", async () => {
    const message = "The backend is too old for instance paths: it does not provide GetInstancePaths. Upgrade the backend and try again."
    const { dependencies, stderr, stdout } = createDependencies({
      getInstancePaths: vi.fn().mockRejectedValue(new CliOperationFailedError(message)),
    })

    expect(await runCli(["node", "hagi", "system", "paths"], dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(stderr.join("")).toContain(message)
    expect(stdout.join("")).toBe("")
  })
})
