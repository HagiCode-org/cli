import { create } from "@bufbuild/protobuf"
import { createRouterTransport, type Transport } from "@connectrpc/connect"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { AgentCliMetadataService, GetAgentCliMetadataResponseSchema } from "../../src/generated/grpc/hagicode/agentcli/v1/agent_cli_metadata_pb"
import {
  SkillInstallStreamService,
  StreamInstallSkillResponseSchema,
} from "../../src/generated/grpc/hagicode/community/v1/skill_install_stream_pb"
import {
  AppManagementService,
  CleanArchivedSessionsResponseSchema,
  ResetSystemResponseSchema,
} from "../../src/generated/grpc/hagicode/config/v1/app_management_pb"
import { CreateFavoriteResponseSchema, DeleteFavoriteResponseSchema, FavoritesService } from "../../src/generated/grpc/hagicode/config/v1/favorites_pb"
import {
  GetMagpieConfigurationResponseSchema,
  MagpieService,
  SaveMagpieConfigurationResponseSchema,
} from "../../src/generated/grpc/hagicode/config/v1/magpie_pb"
import {
  GetPlanningDirectionDefaultsResponseSchema,
  PlanningDirectionDefaultsService,
  UpdatePlanningDirectionDefaultsResponseSchema,
} from "../../src/generated/grpc/hagicode/config/v1/planning_direction_defaults_pb"
import {
  DeleteHeroModelResponseSchema,
  HeroSettingsService,
  SetDefaultHeroResponseSchema,
  UpdateAgentCliEnablementResponseSchema,
} from "../../src/generated/grpc/hagicode/hero/v1/hero_settings_pb"
import {
  DiagnosticsService,
  GetGlobalCountersResponseSchema,
  UpdateDlcDebugStateResponseSchema,
} from "../../src/generated/grpc/hagicode/platform/v1/diagnostics_pb"
import {
  GetHistoricalTimelineResponseSchema,
  GetTokenMonitorHistoryResponseSchema,
  StatisticsService,
} from "../../src/generated/grpc/hagicode/platform/v1/statistics_pb"
import { GetServerTimeResponseSchema, TimeService } from "../../src/generated/grpc/hagicode/platform/v1/time_pb"
import { CommitGitResponseSchema, GetGitStatusResponseSchema, GitService, PushGitBatchResponseSchema } from "../../src/generated/grpc/hagicode/project/v1/git_pb"
import { ListSagasResponseSchema, SagaOverviewService } from "../../src/generated/grpc/hagicode/project/v1/saga_overview_pb"
import {
  GetSagaFileResponseSchema,
  GetSagaSummaryResponseSchema,
  SagaFileKind,
  SagaService,
} from "../../src/generated/grpc/hagicode/project/v1/saga_pb"
import { GetSystemInfoResponseSchema, SystemInfoService } from "../../src/generated/grpc/hagicode/system/v1/system_info_pb"
import { createGrpcHagiApi } from "../../src/runtime/hagiApi"

const transportHolder = vi.hoisted(() => ({ current: undefined as Transport | undefined }))
vi.mock("../../src/runtime/grpc/transport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/runtime/grpc/transport")>()),
  getGrpcTransport: () => transportHolder.current,
}))

const seen: Record<string, unknown> = {}

beforeEach(() => {
  for (const key of Object.keys(seen)) {
    delete seen[key]
  }
  transportHolder.current = createRouterTransport(({ service }) => {
    service(GitService, {
      getGitStatus: (req) => {
        seen.gitStatus = req
        return create(GetGitStatusResponseSchema, { result: { branch: "main", hasChanges: true } })
      },
      commitGit: (req) => {
        seen.commitGit = req
        return create(CommitGitResponseSchema, { result: { success: true, commitHash: "abc123" } })
      },
      pushGitBatch: (req) => {
        seen.pushBatch = req
        return create(PushGitBatchResponseSchema, { result: { totalCount: 2, successCount: 2, failureCount: 0 } })
      },
    })

    service(MagpieService, {
      getMagpieConfiguration: () => create(GetMagpieConfigurationResponseSchema, { result: { baseUrl: "http://127.0.0.1:4100", hasApiKey: true } }),
      saveMagpieConfiguration: (req) => {
        seen.saveMagpie = req
        return create(SaveMagpieConfigurationResponseSchema, { result: { baseUrl: req.body?.baseUrl ?? "", hasApiKey: true } })
      },
    })

    service(PlanningDirectionDefaultsService, {
      getPlanningDirectionDefaults: () => create(GetPlanningDirectionDefaultsResponseSchema, { result: { schemaVersion: "1", agentClis: [] } }),
      updatePlanningDirectionDefaults: (req) => {
        seen.planningUpdate = req
        return create(UpdatePlanningDirectionDefaultsResponseSchema, { result: { schemaVersion: "1", agentClis: [] } })
      },
    })

    service(AgentCliMetadataService, {
      getAgentCliMetadata: () =>
        create(GetAgentCliMetadataResponseSchema, {
          schemaVersion: 2,
          clis: [],
          tools: [],
        }),
    })

    service(SystemInfoService, {
      getSystemInfo: () =>
        create(GetSystemInfoResponseSchema, {
          isContainer: true,
          discordLink: "https://discord.gg/hagicode",
        }),
    })

    service(SagaOverviewService, {
      listSagas: (req) => {
        seen.listSagas = req
        return create(ListSagasResponseSchema, { sagas: [], failedProjects: [], truncatedProjectIds: [] })
      },
    })

    service(SagaService, {
      getSagaSummary: (req) => {
        seen.sagaSummary = req
        return create(GetSagaSummaryResponseSchema, { result: { sagaId: req.sagaId, hasSnapshot: false } })
      },
      getSagaFile: (req) => {
        seen.sagaFile = req
        return create(GetSagaFileResponseSchema, { result: { sagaId: req.sagaId, kind: req.kind, exists: true, content: "# Goal\n" } })
      },
    })

    service(HeroSettingsService, {
      updateAgentCliEnablement: (req) => {
        seen.cliEnablement = req
        return create(UpdateAgentCliEnablementResponseSchema, {})
      },
      setDefaultHero: (req) => {
        seen.defaultHero = req
        return create(SetDefaultHeroResponseSchema, {})
      },
      deleteHeroModel: (req) => {
        seen.deleteHeroModel = req
        return create(DeleteHeroModelResponseSchema, { result: {} })
      },
    })

    service(SkillInstallStreamService, {
      async *streamInstallSkill(req) {
        seen.streamInstall = req
        yield create(StreamInstallSkillResponseSchema, {
          result: { eventType: "progress", skillId: req.id, source: req.source, skillSlug: req.skillSlug, status: "running", latestLine: "Cloning..." },
        })
        yield create(StreamInstallSkillResponseSchema, {
          result: { eventType: "completed", skillId: req.id, source: req.source, skillSlug: req.skillSlug, status: "succeeded", latestLine: "Done" },
        })
      },
    })

    service(StatisticsService, {
      getTokenMonitorHistory: (req) => {
        seen.historyReq = req
        return create(GetTokenMonitorHistoryResponseSchema, { result: { samples: [], nextPageToken: undefined } })
      },
      getHistoricalTimeline: (req) => {
        seen.timelineReq = req
        return create(GetHistoricalTimelineResponseSchema, { result: { items: [] } })
      },
    })

    service(TimeService, {
      getServerTime: () => create(GetServerTimeResponseSchema, { result: { timeZoneId: "UTC", utcOffsetMinutes: 0, localDate: "2026-12-13" } }),
    })

    service(DiagnosticsService, {
      getGlobalCounters: () => create(GetGlobalCountersResponseSchema, { result: { sessionCreatedCount: BigInt(42), tokenTotal: BigInt(9001) } }),
      updateDlcDebugState: (req) => {
        seen.dlcUpdate = req
        return create(UpdateDlcDebugStateResponseSchema, { result: {} })
      },
    })

    service(FavoritesService, {
      createFavorite: (req) => {
        seen.createFav = req
        return create(CreateFavoriteResponseSchema, { result: { id: "fav-1", name: "Preset", catalogId: "cat-1" } })
      },
      deleteFavorite: (req) => {
        seen.deleteFav = req
        return create(DeleteFavoriteResponseSchema, {})
      },
    })

    service(AppManagementService, {
      resetSystem: (req) => {
        seen.resetReq = req
        return create(ResetSystemResponseSchema, { result: { success: true } })
      },
      cleanArchivedSessions: () => create(CleanArchivedSessionsResponseSchema, { result: { success: true, deletedSessionCount: 3 } }),
    })
  })
})

describe("createGrpcHagiApi Batch 2-4 wire roundtrips", () => {
  it("maps wrapped and unwrapped responses, enums, int64 counters, timestamps, and streams", async () => {
    const api = createGrpcHagiApi()

    const gitStatus = await api.getGitStatus({ projectId: "p1", forceRefresh: true })
    expect(gitStatus.branch).toBe("main")
    await api.commitGit({ repositoryPath: "/repo", message: "feat: ok", skipCi: true })
    expect((seen.commitGit as { body?: { message?: string; skipCi?: boolean } }).body?.skipCi).toBe(true)
    await api.pushGitBatch({ projectId: "p1", repositoryPaths: ["/r1", "/r2"] })
    expect((seen.pushBatch as { body?: { repositoryPaths?: string[] } }).body?.repositoryPaths).toEqual(["/r1", "/r2"])

    await api.saveMagpieConfiguration({ baseUrl: "http://127.0.0.1:4100", clearApiKey: false })
    expect((seen.saveMagpie as { body?: { baseUrl?: string } }).body?.baseUrl).toBe("http://127.0.0.1:4100")

    await api.updatePlanningDirectionDefaults({ schemaVersion: "1", agentClis: [] })
    expect((seen.planningUpdate as { body?: { schemaVersion?: string } }).body?.schemaVersion).toBe("1")

    const cliMeta = await api.getAgentCliMetadata()
    expect(cliMeta.schemaVersion).toBe(2)

    const sysInfo = await api.getSystemInfo()
    expect(sysInfo.isContainer).toBe(true)
    expect(sysInfo.discordLink).toBe("https://discord.gg/hagicode")

    const sagas = await api.listRemoteSagas("p1")
    expect(Array.isArray(sagas.sagas)).toBe(true)
    await api.getRemoteSagaFile("p1", "saga-1", "acceptance")
    expect((seen.sagaFile as { kind?: SagaFileKind }).kind).toBe(SagaFileKind.ACCEPTANCE)

    const enableRes = await api.updateHeroAgentCliEnablement("claude", false)
    expect(enableRes).toEqual({ id: "claude", isEnabled: false })
    const defRes = await api.setDefaultHero("hero-1")
    expect(defRes).toEqual({ heroId: "hero-1" })
    await api.deleteHeroModel("m1", "claude")
    expect((seen.deleteHeroModel as { modelId?: string; agentCliId?: string }).modelId).toBe("m1")

    const events: Array<Record<string, unknown>> = []
    for await (const ev of api.streamInstallSkill({ id: "sk-1", source: "github", skillSlug: "demo" })) {
      events.push(ev)
    }
    expect(events.map((e) => e.status)).toEqual(["running", "succeeded"])

    await api.getTokenMonitorHistory({ from: "2026-12-01T00:00:00.000Z", to: "2026-12-13T00:00:00.000Z", pageSize: 25 })
    expect((seen.historyReq as { pageSize?: number }).pageSize).toBe(25)
    await api.getHistoricalTimeline({ projectId: "p1", rangeStartUtc: "2026-12-01T00:00:00.000Z", pageSize: 10 })
    expect((seen.timelineReq as { projectId?: string; pageSize?: number }).pageSize).toBe(10)

    const counters = await api.getGlobalCounters()
    expect(counters.sessionCreatedCount).toBe(42)
    expect(counters.tokenTotal).toBe(9001)
    await api.updateDlcDebugState({ dlcId: "dlc-a", isDisabled: true })
    expect((seen.dlcUpdate as { body?: { dlcId?: string; isDisabled?: boolean } }).body?.isDisabled).toBe(true)

    const fav = await api.createFavorite({ catalogId: "cat-1", name: "Preset", payload: { foo: "bar" } })
    expect(fav.id).toBe("fav-1")
    const delFav = await api.deleteFavorite("fav-1", "cat-1")
    expect(delFav).toEqual({ deleted: true, id: "fav-1" })

    const resetRes = await api.resetSystem("RESET")
    expect(resetRes.success).toBe(true)
    const cleanRes = await api.cleanArchivedSessions()
    expect(cleanRes.deletedSessionCount).toBe(3)
  })
})
