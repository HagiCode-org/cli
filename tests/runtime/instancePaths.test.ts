import { create } from "@bufbuild/protobuf"
import { Code, ConnectError, createRouterTransport, type Transport } from "@connectrpc/connect"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { GetInstancePathsResponseSchema, InstancePathsService } from "../../src/generated/grpc/hagicode/system/v1/instance_paths_pb"
import { EXIT_CODES, normalizeCliError } from "../../src/runtime/errors"
import { createGrpcHagiApi } from "../../src/runtime/hagiApi"

const transportHolder = vi.hoisted(() => ({ current: undefined as Transport | undefined }))
vi.mock("../../src/runtime/grpc/transport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/runtime/grpc/transport")>()),
  getGrpcTransport: () => transportHolder.current,
}))

beforeEach(() => {
  transportHolder.current = undefined
})

describe("getInstancePaths facade", () => {
  it("maps GetInstancePaths to camelCase fields and keeps unset optional fields absent", async () => {
    transportHolder.current = createRouterTransport(({ service }) => {
      service(InstancePathsService, {
        getInstancePaths: () =>
          create(GetInstancePathsResponseSchema, {
            dataRoot: "/data",
            savesRoot: "/data/saves",
            activeSaveId: "default",
            activeSaveRoot: "/data/saves/default",
            activeSaveConfigRoot: "/data/saves/default/config",
            activeSaveDataRoot: "/data/saves/default/data",
            personalDataRoot: "/data/saves/default/config/personal-data",
            configDir: "/app/config",
            logsDir: "/data/logs",
            listenUrls: ["http://0.0.0.0:35167"],
            environmentName: "Development",
          }),
      })
    })

    const paths = await createGrpcHagiApi().getInstancePaths()

    expect(paths).toMatchObject({
      dataRoot: "/data",
      activeSaveId: "default",
      logsDir: "/data/logs",
      listenUrls: ["http://0.0.0.0:35167"],
      environmentName: "Development",
    })
    expect(paths).not.toHaveProperty("serverHome")
    expect(paths).not.toHaveProperty("instanceName")
  })

  it("turns UNIMPLEMENTED into a too-old backend message with the operation exit code", async () => {
    transportHolder.current = createRouterTransport(({ service }) => {
      service(InstancePathsService, {
        getInstancePaths: () => {
          throw new ConnectError("unknown method", Code.Unimplemented)
        },
      })
    })

    const failure = createGrpcHagiApi().getInstancePaths()

    await expect(failure).rejects.toThrow("The backend is too old for instance paths")
    await expect(failure).rejects.toThrow("GetInstancePaths. Upgrade the backend and try again.")
    try {
      await failure
    } catch (error) {
      expect(normalizeCliError(error).exitCode).toBe(EXIT_CODES.OPERATION_FAILED)
    }
  })

  it("passes other failures through as gRPC errors", async () => {
    transportHolder.current = createRouterTransport(({ service }) => {
      service(InstancePathsService, {
        getInstancePaths: () => {
          throw new ConnectError("internal", Code.Internal)
        },
      })
    })

    await expect(createGrpcHagiApi().getInstancePaths()).rejects.toMatchObject({ code: Code.Internal })
  })
})
