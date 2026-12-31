import type { CadenceTaskDefinition, CadenceTrigger } from "../../src/runtime/cadenceTypes"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { vi } from "vite-plus/test"
import { Code, ConnectError } from "@connectrpc/connect"
import { ErrorDetailSchema } from "../../src/generated/grpc/hagicode/common/v1/error_detail_pb"
import { PCode_Models_SessionStatus } from "../../src/generated/api/models/PCode_Models_SessionStatus"
import { PCode_Models_SessionType } from "../../src/generated/api/models/PCode_Models_SessionType"
import type { AppDependencies, CliIo } from "../../src/runtime/commandContext"
import type {
  HagiApi,
  HeroEquipmentCatalogDto,
  HeroRecordDto,
  LockStatusDto,
  SkillKitDto,
  SkillKitEvolutionSettingsDto,
  SkillKitSkillSectionDto,
  TokenMonitorUsageSnapshot,
} from "../../src/runtime/hagiApi"

import type { LoopDetail, LoopSummary } from "../../src/runtime/loopTypes"

/** Base URL injected through HAGI_API_BASE_URL so command tests never depend on a real config file. */
export const TEST_BASE_URL = "https://backend.test"

const CODE_BY_STATUS: Record<number, Code> = {
  400: Code.InvalidArgument,
  401: Code.Unauthenticated,
  403: Code.PermissionDenied,
  404: Code.NotFound,
  409: Code.FailedPrecondition,
  500: Code.Internal,
  503: Code.Unavailable,
}

/**
 * A gRPC failure shaped like the backend sends it: the REST error body's `error` text is the status message and the other
 * properties of the body travel as the structured data of the error detail. `status` picks the matching gRPC code.
 */
export function createApiError(status: number, body: unknown): ConnectError {
  const values: Record<string, unknown> = body && typeof body === "object" && !Array.isArray(body) ? { ...(body as Record<string, unknown>) } : {}
  const message = typeof values.error === "string" ? values.error : "Backend error"
  delete values.error
  // The business code travels beside the data in the status details, not inside it.
  const code = typeof values.code === "string" ? values.code : ""
  delete values.code

  return new ConnectError(message, CODE_BY_STATUS[status] ?? Code.Unknown, undefined, [{ desc: ErrorDetailSchema, value: { code, data: values as never } }])
}

export function createSession(sessionId: string, type: PCode_Models_SessionType = PCode_Models_SessionType.PROPOSAL) {
  return {
    sessionId: { value: sessionId },
    title: type === PCode_Models_SessionType.PROPOSAL ? "CLI proposal management" : "CLI chat session",
    description: "desc",
    chiefComplaint: type === PCode_Models_SessionType.PROPOSAL ? "complaint" : null,
    code: 12,
    type,
    status: PCode_Models_SessionStatus.DRAFTING,
    isActive: true,
    lastActiveAt: "2026-03-30T00:00:00Z",
    projectId: { value: "project-1" },
    projectName: "Project",
    projectPath: "/tmp/project",
    isMonoSpecs: false,
    subRepositories: null,
    proposalName: type === PCode_Models_SessionType.PROPOSAL ? null : undefined,
    openSpecFiles: undefined,
    pendingMessageCount: 0,
    queueMessages: null,
    enableIndependentWorkspace: type === PCode_Models_SessionType.PROPOSAL,
    workingDirectory: "/tmp/project/.worktrees/session-1",
    baseBranch: "main",
    workspaceBranchName: "proposal/session-1",
    metadata: null,
    chatExecutorType: undefined,
    chatHero: undefined,
    stageExecutorMap: null,
    stageHeroSelectionMap: null,
  }
}

/** A Token Monitor snapshot shaped like the protobuf JSON the backend returns: camelCase keys, RFC 3339 times. */
export function createTokenMonitorSnapshot(overrides: Partial<TokenMonitorUsageSnapshot> = {}): TokenMonitorUsageSnapshot {
  return {
    status: "ok",
    source: "hostHub",
    dateKey: "2026-11-08",
    totalTokens: "12345",
    costUsd: 1.5,
    readAtUtc: "2026-11-08T22:00:00Z",
    limits: {
      updatedAtUtc: "2026-11-08T22:00:00Z",
      providers: [
        {
          provider: "claude",
          status: "ok",
          planLabel: "Max",
          windows: [
            {
              kind: "session",
              label: "5h",
              remainingPercent: 43,
              resetsAtUtc: "2026-11-08T23:10:00Z",
              windowMinutes: 300,
            },
            {
              kind: "weekly",
              label: "7d",
              remainingPercent: 81,
              resetsAtUtc: "2026-11-14T00:00:00Z",
              windowMinutes: 10080,
            },
          ],
        },
        {
          provider: "codex",
          status: "ok",
          windows: [
            {
              kind: "session",
              usedPercent: 30,
              resetsAtUtc: "2026-11-08T22:40:00Z",
              windowMinutes: 300,
            },
          ],
        },
      ],
    },
    ...overrides,
  }
}

/** A Hero record in the shape `GetHero` returns: proto field names, `configuration.builtInSkills` for the Hero's own skill states. */
export function createHeroRecord(id: string, name: string, overrides: Record<string, unknown> = {}): HeroRecordDto {
  return {
    id,
    name,
    executorType: "ClaudeCodeCli",
    icon: null,
    description: "A test Hero",
    customAvatar: null,
    useCustomAvatar: false,
    soul: null,
    soulPath: null,
    soulCatalogId: null,
    soulDisplayName: null,
    soulStyleType: null,
    soulSummary: null,
    model: "sonnet",
    isEnabled: true,
    isBuiltIn: false,
    isReadOnly: false,
    sortOrder: 3,
    sourceHeroId: null,
    agentCliFamily: "claude",
    modelFamily: "sonnet",
    agentCliModelSummary: null,
    cliEquipmentId: "claude-code",
    modelEquipmentId: "sonnet",
    styleEquipmentId: null,
    configuration: {
      cli: undefined,
      model: undefined,
      traits: [{ name: "Careful", prompt: "Check twice.", sortOrder: 1 }],
      builtInSkills: { humanizer: "disabled", impeccable: "enabled" },
    },
    creationTime: "2026-11-01T00:00:00Z",
    lastModificationTime: null,
    ...overrides,
  } as HeroRecordDto
}

/** The Hero system settings of the equipment lookup: two AgentCLIs, one of them disabled, and their models. */
export function createHeroEquipmentCatalog(): HeroEquipmentCatalogDto {
  return {
    agentClis: [
      {
        id: "claude-code",
        name: "Claude Code",
        family: "claude",
        providerType: "ClaudeCodeCli",
        isEnabled: true,
        isCliAvailable: true,
      },
      {
        id: "codex",
        name: "Codex",
        family: "codex",
        providerType: "CodexCli",
        isEnabled: false,
        isCliAvailable: false,
      },
    ],
    models: [
      {
        id: "sonnet",
        name: "Sonnet",
        agentCliId: "claude-code",
        source: "system",
        isReadOnly: true,
        isEditable: false,
      },
      {
        id: "opus",
        name: "Opus",
        agentCliId: "claude-code",
        source: "system",
        isReadOnly: true,
        isEditable: false,
      },
      {
        id: "gpt-5",
        name: "GPT-5",
        agentCliId: "codex",
        source: "system",
        isReadOnly: true,
        isEditable: false,
      },
    ],
  }
}

export function createProject(id: string) {
  return {
    id,
    name: "Project",
    path: "/tmp/project",
    description: "desc",
    isMonoSpecs: false,
    monoSpecsVersion: null,
    monoSpecsRepoDirectory: null,
    monoSpecsCommitWhenArchive: null,
  }
}

export function createProjectWithRepositories(id: string) {
  return {
    ...createProject(id),
    isMonoSpecs: true,
    repositories: [
      {
        name: "cli",
        path: "repos/cli",
        relativePath: "repos/cli",
        displayName: "CLI",
        type: "library",
        branch: "main",
        isValidGitRepo: true,
      },
      {
        name: "web",
        path: "repos/web",
        relativePath: "repos/web",
        displayName: "Web",
        type: "frontend",
        branch: "feature/x",
        isValidGitRepo: true,
      },
    ],
  }
}

/**
 * MonoSpecs management document in the backend response shape. Repositories carry the local Git state,
 * the configured `code` and `metadata` fields; `overrides.repositories` replaces the default list.
 */
export function createMonoSpecsDocument(
  overrides: Partial<{
    version: string
    repoDirectory: string
    configPath: string
    commitWhenArchive: boolean
    yamlPreview: string
    metadata: Array<{ key: string; value: string; valueKind: string }>
    repositories: Array<Record<string, unknown>>
    openSpecNotices: Array<{ code: string; path: string }>
  }> = {},
) {
  return {
    openSpecNotices: overrides.openSpecNotices ?? [],
    version: overrides.version ?? "1.0",
    repoDirectory: overrides.repoDirectory ?? "repos",
    configPath: overrides.configPath ?? "/tmp/project/monospecs.yaml",
    commitWhenArchive: overrides.commitWhenArchive ?? false,
    yamlPreview: overrides.yamlPreview ?? 'version: "1.0"\n',
    metadata: overrides.metadata ?? [{ key: "owner", value: "hagi", valueKind: "string" }],
    repositories: overrides.repositories ?? [
      {
        name: "cli",
        code: "CLI",
        path: "repos/cli",
        url: "https://github.com/HagiCode-org/cli.git",
        displayName: "CLI",
        type: "library",
        icon: null,
        optional: false,
        tags: ["cli"],
        metadata: [{ key: "team", value: "tools", valueKind: "string" }],
        isValidGitRepo: true,
        branch: "main",
        hasUncommittedChanges: false,
        unpushedCommitCount: 0,
        hasTrackingBranch: true,
        trackingBranch: "origin/main",
        aheadCount: 0,
        behindCount: 0,
        syncState: "synced",
      },
      {
        name: "web",
        code: null,
        path: "repos/web",
        url: "https://github.com/HagiCode-org/web.git",
        displayName: "Web",
        type: "frontend",
        icon: null,
        optional: true,
        tags: [],
        metadata: [],
        isValidGitRepo: false,
        branch: null,
        hasUncommittedChanges: false,
        unpushedCommitCount: 0,
        hasTrackingBranch: false,
        trackingBranch: null,
        aheadCount: 0,
        behindCount: 0,
        syncState: null,
      },
    ],
  }
}

export function createVault(
  id: string,
  overrides: Partial<{
    name: string
    type: string
    physicalPath: string
    gitUrl: string | null
    createdAtUtc: string
    updatedAtUtc: string
    bootstrapDiagnostics: Array<{
      severity?: string | null
      code?: string | null
      message?: string | null
      relativePath?: string | null
    }> | null
  }> = {},
) {
  return {
    id,
    name: overrides.name ?? "Main Vault",
    type: overrides.type ?? "obsidian",
    physicalPath: overrides.physicalPath ?? "/vaults/main",
    gitUrl: overrides.gitUrl ?? null,
    createdAtUtc: overrides.createdAtUtc ?? "2026-04-01T00:00:00Z",
    updatedAtUtc: overrides.updatedAtUtc ?? "2026-04-02T00:00:00Z",
    bootstrapDiagnostics: overrides.bootstrapDiagnostics ?? [],
  }
}

export function createVaultFileEntry(
  relativePath: string,
  overrides: Partial<{
    fileName: string
    isDirectory: boolean
    extension: string
    sizeBytes: number
    lastModifiedUtc: string
    previewSupported: boolean
  }> = {},
) {
  const fileName = relativePath.split("/").filter(Boolean).at(-1) ?? relativePath

  return {
    relativePath,
    fileName: overrides.fileName ?? fileName,
    isDirectory: overrides.isDirectory ?? false,
    extension: overrides.extension ?? ".md",
    sizeBytes: overrides.sizeBytes ?? 128,
    lastModifiedUtc: overrides.lastModifiedUtc ?? "2026-04-03T00:00:00Z",
    previewSupported: overrides.previewSupported ?? true,
  }
}

export function createVaultFileListResponse(
  overrides: Partial<{
    vaultId: string
    vaultName: string
    physicalPath: string
    status: string
    errorCode: string | null
    message: string | null
    isTruncated: boolean
    totalFileCount: number
    items: Array<ReturnType<typeof createVaultFileEntry>> | null
  }> = {},
) {
  const items = overrides.items ?? [createVaultFileEntry("docs/readme.md")]

  return {
    vaultId: overrides.vaultId ?? "vault-1",
    vaultName: overrides.vaultName ?? "Main Vault",
    physicalPath: overrides.physicalPath ?? "/vaults/main",
    status: overrides.status ?? "ready",
    errorCode: overrides.errorCode ?? null,
    message: overrides.message ?? null,
    isTruncated: overrides.isTruncated ?? false,
    totalFileCount: overrides.totalFileCount ?? items.length,
    items,
  }
}

export function createVaultFilePreview(
  overrides: Partial<{
    vaultId: string
    vaultName: string
    physicalPath: string
    relativePath: string
    fileName: string
    extension: string
    sizeBytes: number
    lastModifiedUtc: string | null
    status: string
    errorCode: string | null
    message: string | null
    previewSupported: boolean
    contentTruncated: boolean
    content: string | null
  }> = {},
) {
  return {
    vaultId: overrides.vaultId ?? "vault-1",
    vaultName: overrides.vaultName ?? "Main Vault",
    physicalPath: overrides.physicalPath ?? "/vaults/main",
    relativePath: overrides.relativePath ?? "docs/readme.md",
    fileName: overrides.fileName ?? "readme.md",
    extension: overrides.extension ?? ".md",
    sizeBytes: overrides.sizeBytes ?? 128,
    lastModifiedUtc: overrides.lastModifiedUtc ?? "2026-04-03T00:00:00Z",
    status: overrides.status ?? "ready",
    errorCode: overrides.errorCode ?? null,
    message: overrides.message ?? null,
    previewSupported: overrides.previewSupported ?? true,
    contentTruncated: overrides.contentTruncated ?? false,
    content: overrides.content ?? "# Preview content",
  }
}

/** HagiTask schema summary row in the backend response shape. */
export function createHagiTaskSummary(id: string, overrides: Partial<{ title: string; description: string | null }> = {}) {
  return {
    id,
    groupId: "hagi-tasks",
    sourceKind: "bundled",
    version: "1.0.0",
    title: overrides.title ?? "Compose commit",
    description: overrides.description === undefined ? "Writes a commit message." : overrides.description,
    targetCount: 1,
    commandCount: 0,
    parameterCount: 2,
  }
}

/** Creation schema for one HagiTask in the backend response shape, with a required and an optional parameter. */
export function createHagiTaskSchema(id = "compose-commit") {
  return {
    id,
    version: "1.0.0",
    locale: "en-US",
    title: "Compose commit",
    description: "Writes a commit message.",
    scope: {
      defaultTargetType: "repository",
      targets: [
        {
          id: "repositories",
          kind: "repositories",
          selectionMode: "multi",
          required: true,
          allowedAccessTypes: ["write", "read"],
          scopeSource: "project",
          requestKey: "scope.repositories.repositories",
        },
      ],
    },
    commands: null,
    parameters: [
      {
        key: "commitScope",
        origin: "input",
        producer: null,
        valueType: "string",
        required: true,
        label: "Commit scope",
        hint: null,
        options: null,
        aliases: null,
      },
      {
        key: "language",
        origin: "input",
        producer: null,
        valueType: "string",
        required: false,
        label: "Language",
        hint: null,
        options: [{ value: "en", label: "English" }],
        aliases: [{ key: "lang", deprecated: true }],
      },
    ],
    requirements: [{ type: "agent", name: "claude", names: null }],
    scenes: {
      provider: "hero",
      defaultSceneKey: "default",
      registrations: [{ sceneKey: "default", title: "Default", summary: null, backgroundImageSlot: 0 }],
    },
    request: {
      method: "gRPC",
      path: "/hagicode.session.v1.SessionsService/StartHagiTaskSession",
      presetTaskIdField: "presetTaskId",
      localeField: "presetTaskLocale",
      requiredFields: ["title", "projectId"],
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["commitScope"],
      properties: { commitScope: { type: "string" } },
    },
    example: {
      title: "<title>",
      projectId: "<project-id>",
      presetTaskId: id,
      presetTaskInput: { inputs: { commitScope: "<commit-scope>" } },
    },
  }
}

export function createLocalSkillInventory() {
  return {
    generatedAtUtc: "2026-10-16T00:00:00Z",
    items: [
      {
        id: "demo-skill",
        name: "demo-skill",
        origin: "user",
        scope: "global",
        path: "/home/user/.agents/skills/demo-skill",
        agents: ["claude-code", "codex"],
        managedInstallMetadata: {
          schemaVersion: 1,
          skillId: "demo-skill",
          source: "vercel/skills",
          skillSlug: "demo-skill",
          version: "1.2.0",
          normalizedSkillKey: "vercel/skills/demo-skill",
          installReference: "vercel/skills@demo-skill",
          recordedAtUtc: "2026-10-01T00:00:00Z",
        },
      },
      {
        id: "builtin:hagi",
        name: "hagi",
        origin: "built-in",
        scope: "global",
        path: "/home/user/.hagi/skills/hagi",
        agents: [],
        managedInstallMetadata: null,
        builtIn: {
          enabled: true,
          version: "1.4.0",
          source: "built-in",
          repository: "hagicode",
          ref: null,
          path: null,
          contentHash: null,
        },
      },
    ],
  }
}

export function createBuiltInAvailabilityResult(slug: string, enabled: boolean, succeeded = true) {
  return {
    slug,
    enabled,
    succeeded,
    userMessage: succeeded ? `Built-in skill ${slug} is now ${enabled ? "enabled" : "disabled"}.` : `Unknown built-in skill: ${slug}.`,
    diagnosticMessage: null,
  }
}

/** A `self-evolution` inventory row. The inventory carries no skill content, only the status and the recorded version. */
export function createSelfEvolutionInventoryItem(
  overrides: Partial<{
    name: string
    enabled: boolean
    status: string
    version: string | null
  }> = {},
) {
  const name = overrides.name ?? "evolved-skill"
  return {
    id: `self-evolution:${name}`,
    name,
    origin: "self-evolution",
    scope: "self-evolution",
    path: `/home/user/vault/self-evolution-skills/${name}`,
    agents: [],
    managedInstallMetadata: null,
    selfEvolution: {
      enabled: overrides.enabled ?? true,
      status: overrides.status ?? "ready",
      version: overrides.version === undefined ? "3" : overrides.version,
    },
  }
}

export function createSelfEvolutionAvailabilityResult(slug: string, enabled: boolean, succeeded = true) {
  return {
    slug,
    enabled,
    succeeded,
    userMessage: succeeded ? `Self Evolution Skill ${slug} is now ${enabled ? "enabled" : "disabled"}.` : `Unknown Self Evolution Skill: ${slug}.`,
    diagnosticMessage: null,
  }
}

export function createSkillKit(overrides: Partial<SkillKitDto> = {}): SkillKitDto {
  return {
    id: "kit-1",
    name: "Backend Team",
    baseSkills: [
      {
        source: "builtIn",
        key: "hagi",
        name: "Hagi",
        available: true,
        unavailableReason: null,
        origin: "manual",
        exclusive: false,
        rules: [],
      },
      {
        source: "installed",
        key: "base-1/lint-helper",
        name: "lint-helper",
        available: true,
        unavailableReason: null,
        origin: "rule",
        exclusive: true,
        rules: [{ baseId: "base-1", baseLabel: "Team Skills", folder: "backend" }],
      },
    ],
    skippedRuleMembers: [],
    ...overrides,
  }
}

export function createEvolutionSettings(overrides: Partial<SkillKitEvolutionSettingsDto> = {}): SkillKitEvolutionSettingsDto {
  return { windowDays: 7, maxSessions: 50, dryRun: false, ...overrides }
}

export function createSkillKitSkillSection(overrides: Partial<SkillKitSkillSectionDto> = {}): SkillKitSkillSectionDto {
  return {
    kitId: "default",
    rows: [
      { slug: "hagi", name: "Hagi", globalEnabled: true, source: "builtIn", sourceLabel: null, memberKey: "builtIn:hagi", icon: null },
      { slug: "lint", name: "Lint", globalEnabled: false, source: "installed", sourceLabel: "Team Skills", memberKey: "installed:base-1/lint", icon: null },
    ],
    ...overrides,
  }
}

export function createProposalOptimizationBundle(
  overrides: Partial<{
    isValid: boolean
    diagnostics: Array<{ code: string; message: string }>
  }> = {},
) {
  const isValid = overrides.isValid ?? true
  const diagnostics = overrides.diagnostics ?? []
  return {
    result: {
      optimizedTitle: "Login fix",
      optimizedProposalName: "cli-proposal-management",
      optimizedDescription: "Refined description",
      optimizedProposalMarkdown: "# Proposal",
      validation: { isValid, diagnostics },
    },
    summary: {
      appliedTitle: isValid ? "Login fix" : "",
      appliedProposalName: isValid ? "cli-proposal-management" : "",
      proposalDraftAvailable: isValid,
      isValid,
      diagnostics,
    },
    correlationId: "corr-1",
  }
}

export function createLoopSummary(): LoopSummary {
  return {
    loopId: "loop-1",
    projectId: "project-1",
    controllerSessionId: "session-1",
    name: "Translate docs",
    enabled: true,
    archived: false,
    status: "waiting",
    attention: "waiting",
    roundNumber: 2,
    activeWorkerCount: 0,
    pendingDecisionCount: 1,
    waitReason: "interval",
    intervalMinutes: 5,
    roundTimeoutMinutes: 120,
    maxParallelWorkers: 2,
    quotaFloorPercent: 10,
    quotaSupported: true,
    showInSessionList: false,
    allowPush: false,
    roundsToday: 2,
    costSupported: false,
    hasNextRoundNote: false,
    writableRepositories: ["repos/web"],
  }
}

export function createLoopDetail(): LoopDetail {
  return {
    loop: createLoopSummary(),
    ledger: {
      revision: 7,
      goal: "Translate the docs",
      acceptanceCriteria: "Every page has a Chinese version",
      nextStep: "Translate the configuration page",
      done: [{ id: "done-1", text: "Installation page", round: 1 }],
      decisions: [{ id: "decision-1", question: "Keep the screenshots?", round: 2, status: "open" }],
    },
  }
}

/** Instance paths shaped like the protobuf JSON `GetInstancePathsResponse` maps to: camelCase keys, optional fields absent when unset. */
export const INSTANCE_PATHS_FIXTURE = {
  dataRoot: "/srv/hagicode/data",
  savesRoot: "/srv/hagicode/data/saves",
  activeSaveId: "default",
  activeSaveRoot: "/srv/hagicode/data/saves/default",
  activeSaveConfigRoot: "/srv/hagicode/data/saves/default/config",
  activeSaveDataRoot: "/srv/hagicode/data/saves/default/data",
  personalDataRoot: "/srv/hagicode/data/saves/default/config/personal-data",
  configDir: "/srv/hagicode/config",
  logsDir: "/srv/hagicode/logs",
  listenUrls: ["http://0.0.0.0:35167"],
  localBaseUrl: "http://127.0.0.1:35167",
  environmentName: "Production",
}

export function createDependencies(apiOverrides: Partial<HagiApi> = {}) {
  const stdout: string[] = []
  const stderr: string[] = []
  const io: CliIo = {
    stdout: (value) => {
      stdout.push(value)
    },
    stderr: (value) => {
      stderr.push(value)
    },
  }

  const api: HagiApi = {
    listDataSets: vi.fn(),
    appendDataRecord: vi.fn(),
    hasDataRecord: vi.fn(),
    countDataRecords: vi.fn(),
    queryDataRecords: vi.fn(),
    getDataState: vi.fn(),
    setDataState: vi.fn(),
    listDataStateHistory: vi.fn(),
    upsertDataRow: vi.fn(),
    getDataRow: vi.fn(),
    deleteDataRow: vi.fn(),
    queryDataRows: vi.fn(),
    listDataRowHistory: vi.fn(),
    listLoops: vi.fn().mockResolvedValue([createLoopSummary()]),
    getLoop: vi.fn().mockResolvedValue(createLoopDetail()),
    createLoop: vi.fn().mockResolvedValue(createLoopDetail()),
    convertSessionToLoop: vi.fn().mockResolvedValue(createLoopDetail()),
    updateLoopLedger: vi.fn().mockResolvedValue(createLoopDetail()),
    updateLoopSettings: vi.fn().mockResolvedValue(createLoopDetail()),
    setLoopEnabled: vi.fn().mockResolvedValue(createLoopSummary()),
    stopLoopNow: vi.fn().mockResolvedValue(createLoopSummary()),
    runLoopNow: vi.fn().mockResolvedValue(createLoopSummary()),
    wakeLoop: vi.fn().mockResolvedValue(createLoopSummary()),
    sleepLoop: vi.fn().mockResolvedValue(createLoopSummary()),
    pauseAllLoops: vi.fn().mockResolvedValue([createLoopSummary()]),
    archiveLoop: vi.fn().mockResolvedValue(createLoopSummary()),
    resolveLoopDecision: vi.fn().mockResolvedValue(createLoopDetail()),
    setLoopNextRoundNote: vi.fn().mockResolvedValue(createLoopDetail()),
    listLoopRounds: vi.fn().mockResolvedValue({ rounds: [], totalCount: 0, page: 1, pageSize: 20 }),
    getReleaseNotes: vi.fn().mockResolvedValue({
      schemaVersion: 1,
      version: "0.2.15",
      drafterVersion: "1.0.0",
      repositories: [
        { name: "HagiCode-org/cli", baseTag: "", endTag: "", commitCount: 1, truncated: false, features: [{ scope: "loop", description: "add Loop commands", sha: "abc1234", url: "" }], fixes: [] },
      ],
    }),
    getRepositorySelectionHistory: vi.fn().mockResolvedValue([]),
    recordRepositorySelections: vi.fn().mockResolvedValue([{ projectKey: "p", path: "repos/web", count: 1 }]),
    importRepositorySelections: vi.fn().mockResolvedValue([]),
    listSessions: vi.fn().mockResolvedValue({ sessions: [createSession("session-1")] }),
    getSession: vi.fn().mockResolvedValue(createSession("session-1")),
    getSessionMessages: vi.fn().mockResolvedValue(createMessageList()),
    getSessionContinuation: vi.fn().mockResolvedValue({
      outcome: "ready",
      text: "Continue the telemetry work.",
      sourceSessionId: "session-1",
      projectId: "project-1",
      editScope: { repositories: [], vaults: [] },
      referenceScope: { repositories: [], vaults: [] },
    }),
    getSessionTelemetry: vi.fn().mockResolvedValue({ collectionStatus: "SESSION_TELEMETRY_COLLECTION_STATUS_ENABLED", record: null }),
    listSessionTelemetry: vi.fn().mockResolvedValue({ collectionStatus: "SESSION_TELEMETRY_COLLECTION_STATUS_ENABLED", items: [], continuationToken: "" }),
    exportSessionTelemetry: vi.fn().mockResolvedValue({ collectionStatus: "SESSION_TELEMETRY_COLLECTION_STATUS_ENABLED", records: [] }),
    createProposalSession: vi.fn().mockResolvedValue(createSession("session-2")),
    createChatSession: vi.fn().mockResolvedValue(createSession("chat-1", PCode_Models_SessionType.CHAT)),
    createHagiTaskSession: vi.fn().mockResolvedValue(createSession("hagitask-1", PCode_Models_SessionType.CHAT)),
    listHagiTaskSchemas: vi.fn().mockResolvedValue([createHagiTaskSummary("compose-commit")]),
    getHagiTaskCatalog: vi.fn().mockResolvedValue({ items: [], disabledItems: [] }),
    checkHagiTaskRequirements: vi.fn().mockResolvedValue({ presetTaskId: "compose-commit", allPassed: true, requirements: [] }),
    getHagiTaskSchema: vi.fn().mockResolvedValue(createHagiTaskSchema()),
    listHeroes: vi.fn().mockResolvedValue([]),
    getHero: vi.fn().mockResolvedValue(createHeroRecord("hero-1", "Coder")),
    createHero: vi.fn().mockResolvedValue(createHeroRecord("hero-2", "Scout")),
    batchCreateHeroes: vi.fn().mockResolvedValue([createHeroRecord("hero-3", "Hero One"), createHeroRecord("hero-4", "Hero Two")]),
    patchHero: vi.fn().mockResolvedValue(createHeroRecord("hero-1", "Coder")),
    cloneHero: vi.fn().mockResolvedValue(createHeroRecord("hero-5", "Coder (copy)")),
    deleteHero: vi.fn().mockResolvedValue(undefined),
    listHeroEquipment: vi.fn().mockResolvedValue(createHeroEquipmentCatalog()),
    listHeroSkills: vi.fn().mockResolvedValue([]),
    trainHeroSkills: vi.fn().mockResolvedValue([]),
    updateSession: vi.fn().mockResolvedValue(undefined),
    addSessionUserMetadata: vi.fn().mockResolvedValue(createSession("session-1", PCode_Models_SessionType.CHAT)),
    deleteSession: vi.fn().mockResolvedValue({ message: "Deleted" }),
    sendMessage: vi.fn().mockResolvedValue({ message: "Queued" }),
    steerSession: vi.fn().mockResolvedValue({ outcome: "steered" }),
    cancelSession: vi.fn().mockResolvedValue({ sessionId: "session-1", status: "Cancelled", cancelledAt: "2026-12-13T00:00:00Z" }),
    pauseSession: vi.fn().mockResolvedValue({ sessionId: "session-1", status: "Paused", pausedAt: "2026-12-29T00:00:00Z" }),
    getSessionProcessingStatus: vi.fn().mockResolvedValue({
      sessionId: "session-1",
      isProcessing: false,
      queuedMessageCount: 0,
      queueMessages: [],
      scheduledMessages: [],
      scheduledMessageCount: 0,
    }),
    cancelPendingMessage: vi.fn().mockResolvedValue({
      sessionId: "session-1",
      success: true,
      queueIndex: 0,
      remainingCount: 0,
      message: "Cancelled queued message",
    }),
    cancelScheduledMessage: vi.fn().mockResolvedValue({
      sessionId: "session-1",
      success: true,
      scheduledMessageId: "sched-1",
      remainingScheduledCount: 0,
      message: "Cancelled scheduled message",
    }),
    steerQueuedMessage: vi.fn().mockResolvedValue({ outcome: "steered" }),
    getSessionProcessTree: vi.fn().mockResolvedValue({
      type: "snapshot",
      id: "tree-1",
      sessionId: "session-1",
      revision: 1,
      sampledAt: "2026-12-13T00:00:00Z",
      sampleDurationMs: 12,
      platform: "linux",
      rootState: "running",
      slowSampling: false,
      nodes: [],
    }),
    terminateSessionProcess: vi.fn().mockResolvedValue({
      resultCode: "Terminated",
      pid: 1234,
      startedAtUtc: "2026-12-13T00:00:00Z",
      scope: "process",
      terminated: [{ pid: 1234, startedAtUtc: "2026-12-13T00:00:00Z" }],
      failed: [],
    }),
    getSessionChangedFiles: vi.fn().mockResolvedValue({
      sessionId: "session-1",
      revision: 1,
      items: [],
    }),
    getSessionFileDiff: vi.fn().mockResolvedValue({
      path: "src/app.ts",
      status: "modified",
      diff: "@@ -1 +1 @@\n-old\n+new\n",
      addedLines: 1,
      removedLines: 1,
      sizeBytes: 24,
    }),
    openSessionLocalPath: vi.fn().mockResolvedValue(undefined),
    getSessionOpenSpecFile: vi.fn().mockResolvedValue({
      content: "# Proposal\n",
      isArchived: false,
    }),
    optimizeProposal: vi.fn().mockResolvedValue(createProposalOptimizationBundle()),
    generateProposal: vi.fn().mockResolvedValue({ message: "Proposal generation started" }),
    executeProposal: vi.fn().mockResolvedValue({ message: "Proposal execution started" }),
    archiveProposal: vi.fn().mockResolvedValue(createSession("session-1")),
    completeProposal: vi.fn().mockResolvedValue({
      ...createSession("session-1"),
      status: PCode_Models_SessionStatus.COMPLETED,
    }),
    validateProposalStart: vi.fn().mockResolvedValue({ isValid: true, warnings: [], errors: [], conflicts: [] }),
    validateProposalExecute: vi.fn().mockResolvedValue({ isValid: true, warnings: [], errors: [], conflicts: [] }),
    validateProposalArchive: vi.fn().mockResolvedValue({ isValid: true, warnings: [], errors: [], conflicts: [] }),
    listUnlinkedOpenSpecChanges: vi.fn().mockResolvedValue({ changes: [] }),
    getUnlinkedOpenSpecChangeFile: vi.fn().mockResolvedValue({ filePath: "proposal.md", content: "# Change\n" }),
    importOpenSpecChanges: vi.fn().mockResolvedValue({ results: [] }),
    submitAnnotations: vi.fn().mockResolvedValue({ message: "Annotations submitted", annotationCount: 1 }),
    listProjects: vi.fn().mockResolvedValue({ projects: [createProject("project-1")] }),
    listActivities: vi.fn().mockResolvedValue({ user: [], agent: [] }),
    getTokenMonitorUsage: vi.fn().mockResolvedValue(createTokenMonitorSnapshot()),
    createProject: vi.fn().mockResolvedValue(createProject("project-2")),
    updateProject: vi.fn().mockResolvedValue({ ...createProject("project-1"), description: "updated" }),
    deleteProject: vi.fn().mockResolvedValue(undefined),
    listCadenceTriggers: vi.fn().mockResolvedValue({ triggers: [createCadenceTrigger("night")], problems: [] }),
    getCadenceTrigger: vi.fn().mockResolvedValue(createCadenceTrigger("night")),
    createCadenceTrigger: vi.fn().mockResolvedValue(createCadenceTrigger("night")),
    updateCadenceTrigger: vi.fn().mockResolvedValue(createCadenceTrigger("night")),
    deleteCadenceTrigger: vi.fn().mockResolvedValue(undefined),
    setCadenceTriggerEnabled: vi.fn().mockResolvedValue(createCadenceTrigger("night")),
    bindCadenceTask: vi.fn().mockResolvedValue(createCadenceTrigger("night")),
    unbindCadenceTask: vi.fn().mockResolvedValue(createCadenceTrigger("night")),
    listCadenceBindings: vi.fn().mockResolvedValue([{ hagiTaskId: "report", enabled: true, missing: false }]),
    createCadenceTriggers: vi.fn().mockResolvedValue([]),
    updateCadenceTriggers: vi.fn().mockResolvedValue([]),
    deleteCadenceTriggers: vi.fn().mockResolvedValue([]),
    setCadenceTriggersEnabled: vi.fn().mockResolvedValue([]),
    bindCadenceTasks: vi.fn().mockResolvedValue([]),
    unbindCadenceTasks: vi.fn().mockResolvedValue([]),
    createCadenceTasks: vi.fn().mockResolvedValue([]),
    updateCadenceTasks: vi.fn().mockResolvedValue([]),
    deleteCadenceTasks: vi.fn().mockResolvedValue([]),
    fireCadenceTrigger: vi.fn().mockResolvedValue({ firingId: "fir-1", records: [] }),
    listCadenceFirings: vi.fn().mockResolvedValue({ records: [], problems: [] }),
    confirmCadenceFiring: vi.fn().mockResolvedValue({ firingId: "fir-1", records: [] }),
    cancelCadenceFiring: vi.fn().mockResolvedValue({ firingId: "fir-1", records: [] }),
    listCadenceTasks: vi.fn().mockResolvedValue({ definitions: [createCadenceTask("report")], problems: [] }),
    getCadenceTask: vi.fn().mockResolvedValue(createCadenceTask("report")),
    createCadenceTask: vi.fn().mockResolvedValue({ definition: createCadenceTask("report"), warnings: [] }),
    updateCadenceTask: vi.fn().mockResolvedValue({ definition: createCadenceTask("report"), warnings: [] }),
    deleteCadenceTask: vi.fn().mockResolvedValue(undefined),
    runCadenceTask: vi.fn().mockResolvedValue({ sessionId: "session-9", dispatched: true }),
    cadenceDeciderFire: vi.fn().mockResolvedValue({ accepted: true, sessionId: "session-9", dispatched: true }),
    listVaults: vi.fn().mockResolvedValue({
      generatedAtUtc: "2026-04-05T00:00:00Z",
      items: [createVault("vault-1")],
    }),
    createVault: vi.fn().mockResolvedValue(createVault("vault-2")),
    patchProject: vi.fn().mockResolvedValue({ id: "project-1", name: "Updated Project", path: "/p" }),
    patchVault: vi.fn().mockResolvedValue({ ...createVault("vault-1"), name: "Updated Vault" }),
    updateVault: vi.fn().mockResolvedValue({ ...createVault("vault-1"), name: "Updated Vault" }),
    deleteVault: vi.fn().mockResolvedValue({
      id: "vault-1",
      deleted: true,
      deleteLocalFilesRequested: false,
      localFilesDeletionStatus: "not-requested",
      localFilesDeleted: false,
    }),
    listVaultFiles: vi.fn().mockResolvedValue(createVaultFileListResponse()),
    previewVaultFile: vi.fn().mockResolvedValue(createVaultFilePreview()),
    archiveChat: vi.fn().mockResolvedValue({ message: "Archived" }),
    listLocalSkills: vi.fn().mockResolvedValue(createLocalSkillInventory()),
    getBuiltInSkillDetail: vi.fn().mockResolvedValue({
      slug: "hagi",
      name: "hagi",
      description: "HagiCode CLI skill",
      version: "1.4.0",
      enabled: true,
      metadata: [],
      files: [],
      fileCount: 0,
      totalSizeBytes: 0,
      filesTruncated: false,
      licenseFiles: [],
      body: "# hagi\n",
      bodyTruncated: false,
      bodySizeBytes: 7,
    }),
    listUserSkillBases: vi.fn().mockResolvedValue({ succeeded: true, bases: [] }),
    addUserSkillBase: vi.fn().mockResolvedValue({ succeeded: true }),
    removeUserSkillBase: vi.fn().mockResolvedValue({ succeeded: true, baseId: "base-1" }),
    rescanUserSkillBase: vi.fn().mockResolvedValue({ succeeded: true }),
    setUserSkillBaseExcludedFolders: vi.fn().mockResolvedValue({ succeeded: true }),
    setUserSkillBaseRoutingRules: vi.fn().mockResolvedValue({ succeeded: true }),
    setUserSkillEnabled: vi.fn().mockResolvedValue({ succeeded: true, baseId: "base-1", skillSlug: "demo", enabled: true }),
    setBuiltInSkillAvailability: vi.fn().mockResolvedValue(createBuiltInAvailabilityResult("hagi", true)),
    setSelfEvolutionSkillAvailability: vi.fn().mockResolvedValue(createSelfEvolutionAvailabilityResult("evolved-skill", true)),
    listSkillKits: vi.fn().mockResolvedValue([
      createSkillKit({ id: "default", name: "Global Skill Kit", baseSkills: [], skippedRuleMembers: [] }),
      createSkillKit(),
    ]),
    createSkillKit: vi.fn().mockImplementation(async (name: string) => createSkillKit({ id: "kit-created", name, baseSkills: [] })),
    renameSkillKit: vi.fn().mockImplementation(async (kitId: string, name: string) => createSkillKit({ id: kitId, name })),
    deleteSkillKit: vi.fn().mockResolvedValue(undefined),
    putSkillKitFile: vi.fn().mockImplementation(async (kitId: string, name: string, content: Uint8Array) =>
      createSkillKit({ id: kitId, name: "Team Skills", kind: "scan", files: [{ name, sizeBytes: String(content.length) }] }),
    ),
    getSkillKitFile: vi.fn().mockImplementation(async (_kitId: string, name: string) => ({ name, content: new TextEncoder().encode("# Team Skills\n") })),
    deleteSkillKitFile: vi.fn().mockImplementation(async (kitId: string) => createSkillKit({ id: kitId, name: "Team Skills", kind: "scan", files: [] })),
    setSkillKitLoadsForEveryHero: vi.fn().mockImplementation(async (kitId: string, loadsForEveryHero: boolean) =>
      createSkillKit({ id: kitId, name: "Team Skills", kind: "custom", loadsForEveryHero }),
    ),
    changeSkillKitBaseSkills: vi.fn().mockResolvedValue(createSkillKit()),
    setSkillKitBaseSkills: vi.fn().mockImplementation(async (kitId: string, baseSkills) =>
      createSkillKit({
        id: kitId,
        baseSkills: baseSkills.map((item) => ({
          source: item.source,
          key: item.key,
          name: item.name,
          available: true,
          unavailableReason: null,
          origin: "manual",
          exclusive: item.exclusive === true,
          rules: [],
        })),
      }),
    ),
    listSkillKitSkills: vi.fn().mockImplementation(async (kitIds: string[] = []) =>
      (kitIds.length === 0 ? ["default"] : kitIds).map((kitId) => createSkillKitSkillSection({ kitId })),
    ),
    getEvolutionSettings: vi.fn().mockResolvedValue(createEvolutionSettings()),
    setEvolutionSettings: vi.fn().mockImplementation(async (settings) => settings),
    getMonoSpecsManagement: vi.fn().mockResolvedValue(createMonoSpecsDocument()),
    saveMonoSpecsManagement: vi.fn().mockResolvedValue(createMonoSpecsDocument()),
    initializeMonoSpecsManagement: vi.fn().mockResolvedValue(createMonoSpecsDocument({ repositories: [] })),
    reloadMonoSpecsManagement: vi.fn().mockResolvedValue(createMonoSpecsDocument()),
    validateMonoSpecs: vi.fn().mockResolvedValue({ isValid: true, config: null, warnings: [], errors: [] }),
    cloneMonoSpecsRepositories: vi.fn().mockResolvedValue({
      results: [{ path: "repos/web", status: "cloned", message: "Cloned." }],
    }),
    removeMonoSpecsRepositoryCheckout: vi.fn().mockResolvedValue({
      path: "repos/web",
      removed: true,
      message: "Removed.",
    }),
    resolveCommitIdentity: vi.fn().mockResolvedValue({
      hasProfile: true,
      profileId: "profile-1",
      name: "Alice Dev",
      email: "alice@example.com",
      signedOffByEnabled: true,
      coAuthoredByMode: "default",
      trailerBlock: "Co-Authored-By: Hagicode <noreply@hagicode.com>\nSigned-off-by: Alice Dev <alice@example.com>",
    }),
    generateCommitPlan: vi.fn().mockResolvedValue({ commitsJson: '{"commits":[]}', inputTokens: 0, outputTokens: 0 }),
    acquireLock: vi.fn().mockResolvedValue(createLockStatus()),
    getLockStatus: vi.fn().mockResolvedValue(createLockStatus()),
    renewLock: vi.fn().mockResolvedValue(createLockStatus()),
    releaseLock: vi.fn().mockResolvedValue({
      lockId: "eu-1/duckov",
      ownerId: "sess-a",
      released: true,
      previousStatus: "Holding",
      holderOwnerId: null,
    }),
    requisitionLock: vi.fn().mockResolvedValue(createLockStatus()),
    listLocks: vi.fn().mockResolvedValue([]),
    validateProjectBranch: vi.fn().mockResolvedValue({ valid: true, branchName: "main", existsLocally: true, existsOnRemote: true }),
    validateProjectPath: vi.fn().mockResolvedValue({ valid: true, path: "/workspace/repo", isGitRepository: true }),
    scanGitRepositories: vi.fn().mockResolvedValue([]),
    getProjectVaults: vi.fn().mockResolvedValue([]),
    getProjectGitWatchStatus: vi.fn().mockResolvedValue({ monitoredRepositories: ["/repos/web"], repositoryCount: 1, gitAutoRefreshEnabled: true }),
    listOpenSpecChanges: vi.fn().mockResolvedValue({ changes: [] }),
    countUnlinkedOpenSpecChanges: vi.fn().mockResolvedValue(0),
    switchStoppedSessionAgent: vi.fn().mockResolvedValue(createSession("session-1")),
    getTokenMonitorHistory: vi.fn().mockResolvedValue({ samples: [], nextPageToken: null }),
    getTokenMonitorHourlyUsage: vi.fn().mockResolvedValue([]),
    getTokenMonitorTimeOfDayRates: vi.fn().mockResolvedValue({ currentPeriod: "Day", lookbackDays: 7, periods: [], windows: [] }),
    getHeroBattleReport: vi.fn().mockResolvedValue({ reportDate: "2026-12-13", timeZoneId: "UTC" }),
    getGitConfig: vi.fn().mockResolvedValue({ monitoring: { autoRefreshEnabled: true }, profiles: {}, aiCommit: {} }),
    updateGitConfig: vi.fn().mockResolvedValue({ monitoring: { autoRefreshEnabled: true }, profiles: {}, aiCommit: {} }),
    getGitStatus: vi.fn().mockResolvedValue({ branch: "main", isClean: true, files: [] }),
    getGitBranch: vi.fn().mockResolvedValue({ branch: "main", trackingBranch: "origin/main" }),
    getGitChangedFiles: vi.fn().mockResolvedValue({
      outcome: "GIT_CHANGED_FILES_OUTCOME_OK",
      entries: [
        { path: "src/a.ts", originalPath: null, stagedReason: "GIT_CHANGE_REASON_MODIFIED", unstagedReason: "GIT_CHANGE_REASON_NONE" },
        { path: "src/new.ts", originalPath: "src/old.ts", stagedReason: "GIT_CHANGE_REASON_RENAMED", unstagedReason: "GIT_CHANGE_REASON_MODIFIED" },
      ],
      totalCount: 2,
      truncated: false,
      limit: 500,
      errorMessage: null,
    }),
    getProjectRepository: vi.fn().mockResolvedValue({
      projectId: "project-1",
      projectName: "Mono",
      isMonoSpecs: true,
      isMainRepository: false,
      relativePath: "repos/web",
      hasAgents: true,
      repository: null,
      manifest: {
        present: true,
        rawYaml: "name: web\n",
        name: "web",
        icon: "web.avif",
        skillKits: [{ id: "hagicode-extend", settings: { workflow: "local-hub-source" } }],
      },
    }),
    updateProjectRepositoryManifest: vi.fn().mockImplementation(async (projectId: string, _repository: string | undefined, manifest) => ({
      projectId,
      projectName: "Mono",
      isMonoSpecs: true,
      isMainRepository: false,
      relativePath: "repos/web",
      hasAgents: true,
      repository: null,
      manifest: { present: true, rawYaml: "", name: manifest.name ?? null, icon: manifest.icon ?? null, skillKits: manifest.skillKits },
    })),
    getOpenSpecOverview: vi.fn().mockResolvedValue([
      { sourceId: "src-root", displayName: "Mono", kind: "OPEN_SPEC_SOURCE_KIND_PROJECT_ROOT", activeChangeCount: 2, archivedChangeCount: 5, specCount: 3 },
    ]),
    listOpenSpecChangeHistory: vi.fn().mockResolvedValue({
      entries: [
        {
          name: "add-thing",
          folderName: "add-thing",
          isArchived: false,
          archiveDate: null,
          title: "Add thing",
          summary: "Adds a thing",
          hasProposal: true,
          hasDesign: false,
          hasTasks: true,
          hasDeltaSpecs: true,
          completedTaskCount: 1,
          totalTaskCount: 4,
        },
      ],
      nextPageToken: "next-1",
      totalCount: 7,
    }),
    getOpenSpecChangeFiles: vi.fn().mockResolvedValue({
      files: [{ relativePath: "proposal.md", sizeBytes: 120 }],
      artifacts: [{ id: "tasks", outputPath: "tasks.md", status: "blocked", requires: ["design"], missingDeps: ["design"], existingPaths: [] }],
      artifactSource: "FILES",
      taskProgress: { completed: 1, total: 3, remaining: 2, source: "FILES", warnings: ["zero-tasks"] },
    }),
    listOpenSpecSpecs: vi.fn().mockResolvedValue([{ name: "cli", purpose: "The hagi command", requirementCount: 4 }]),
    getOpenSpecDocument: vi.fn().mockResolvedValue({ relativePath: "design.md", exists: true, sizeBytes: 9, text: "# Design" }),
    listCadenceSchedule: vi.fn().mockResolvedValue({
      occurrences: [
        { triggerId: "night", at: "2026-12-21T02:00:00Z", enabled: true, forecast: "runtime", blockedBy: null, runtimeGates: ["quota"] },
        { triggerId: "day", at: "2026-12-21T09:00:00Z", enabled: false, forecast: "blocked", blockedBy: "timeWindow", runtimeGates: [] },
      ],
      bands: [{ triggerId: "poll", enabled: true, from: "2026-12-21T00:00:00Z", to: "2026-12-27T23:45:00Z", everyMinutes: 15, count: 672 }],
      truncatedTriggerIds: ["night"],
      asOf: "2026-12-20T10:00:00Z",
    }),
    getRecentChangedRemotes: vi.fn().mockResolvedValue([]),
    stageGitFile: vi.fn().mockResolvedValue({ success: true, filePath: "README.md" }),
    unstageGitFile: vi.fn().mockResolvedValue({ success: true, filePath: "README.md" }),
    stageAllGitFiles: vi.fn().mockResolvedValue({ success: true }),
    unstageAllGitFiles: vi.fn().mockResolvedValue({ success: true }),
    commitGit: vi.fn().mockResolvedValue({ success: true, commitHash: "abc1234" }),
    pushGit: vi.fn().mockResolvedValue({ success: true }),
    pullGit: vi.fn().mockResolvedValue({ success: true }),
    rebaseGit: vi.fn().mockResolvedValue({ success: true }),
    pushGitBatch: vi.fn().mockResolvedValue({ total: 1, succeeded: 1, results: [] }),
    pullGitBatch: vi.fn().mockResolvedValue({ total: 1, succeeded: 1, results: [] }),
    rebaseGitBatch: vi.fn().mockResolvedValue({ total: 1, succeeded: 1, results: [] }),
    getMagpieConfiguration: vi.fn().mockResolvedValue({ enabled: false, baseUrl: "" }),
    saveMagpieConfiguration: vi.fn().mockResolvedValue({ enabled: true, baseUrl: "http://127.0.0.1:4100" }),
    testMagpieConnection: vi.fn().mockResolvedValue({ success: true, message: "OK" }),
    getMagpieStatus: vi.fn().mockResolvedValue({ status: "Healthy", connected: true }),
    getMagpieCatalog: vi.fn().mockResolvedValue({ models: [] }),
    refreshMagpieCatalog: vi.fn().mockResolvedValue({ executorId: "claude-code", refreshedCount: 3 }),
    getPlanningDirectionDefaults: vi.fn().mockResolvedValue({ schemaVersion: "1", agentClis: [] }),
    updatePlanningDirectionDefaults: vi.fn().mockResolvedValue({ schemaVersion: "1", agentClis: [] }),
    getAgentCliMetadata: vi.fn().mockResolvedValue({ schemaVersion: 1, clis: [], tools: [] }),
    getHeroRealtimeDashboard: vi.fn().mockResolvedValue({ items: [] }),
    updateHeroAgentCliEnablement: vi.fn().mockResolvedValue({ id: "claude-code", isEnabled: true }),
    createHeroModel: vi.fn().mockResolvedValue({ agentClis: [] }),
    updateHeroModel: vi.fn().mockResolvedValue({ agentClis: [] }),
    syncHeroModel: vi.fn().mockResolvedValue({ agentClis: [] }),
    deleteHeroModel: vi.fn().mockResolvedValue({ agentClis: [] }),
    getSpecialEmergencyTeam: vi.fn().mockResolvedValue({ version: 1, heroIds: [] }),
    updateSpecialEmergencyTeam: vi.fn().mockResolvedValue({ version: 2, heroIds: ["hero-1"] }),
    getDefaultHero: vi.fn().mockResolvedValue({ heroId: "hero-1", effectiveHeroId: "hero-1" }),
    setDefaultHero: vi.fn().mockResolvedValue({ heroId: "hero-1" }),
    listHeroScenarios: vi.fn().mockResolvedValue([]),
    listScenarioSelectableHeroes: vi.fn().mockResolvedValue([]),
    saveHeroScenarioRoster: vi.fn().mockResolvedValue({ scriptKey: "code_review", heroIds: ["hero-1"] }),
    listHeroScenarioFavorites: vi.fn().mockResolvedValue([]),
    getHeroScenarioFavorite: vi.fn().mockResolvedValue({ id: "fav-1", name: "Default", version: 1 }),
    createHeroScenarioFavorite: vi.fn().mockResolvedValue({ id: "fav-2", name: "Custom", version: 1 }),
    renameHeroScenarioFavorite: vi.fn().mockResolvedValue({ id: "fav-1", name: "Renamed", version: 2 }),
    updateHeroScenarioFavorite: vi.fn().mockResolvedValue({ id: "fav-1", name: "Default", version: 2 }),
    deleteHeroScenarioFavorite: vi.fn().mockResolvedValue(true),
    applyHeroScenarioFavorite: vi.fn().mockResolvedValue({ favoriteId: "fav-1", favoriteVersion: 1, scenarios: [] }),
    getSystemInfo: vi.fn().mockResolvedValue({ isContainer: false, discordLink: "https://discord.gg/hagicode" }),
    getInstancePaths: vi.fn().mockResolvedValue(INSTANCE_PATHS_FIXTURE),
    getVersionInfo: vi.fn().mockResolvedValue({ currentVersion: "1.4.0", runtimeMode: "SelfHosted" }),
    getLatestVersion: vi.fn().mockResolvedValue({ channel: "stable", version: "1.4.0" }),
    getAvailableChannels: vi.fn().mockResolvedValue([]),
    getVersionsForChannel: vi.fn().mockResolvedValue([]),
    getContainerSettings: vi.fn().mockResolvedValue({ isContainer: false }),
    getDeploymentInfo: vi.fn().mockResolvedValue({ mode: "Desktop" }),
    getPathReferenceCandidates: vi.fn().mockResolvedValue({ groups: [] }),
    getProjectStandardWords: vi.fn().mockResolvedValue({ groups: [] }),
    getProjectStandardWordsManagement: vi.fn().mockResolvedValue({ schemaVersion: "1", groups: [] }),
    saveProjectStandardWordsManagement: vi.fn().mockResolvedValue({ schemaVersion: "1", groups: [] }),
    getProjectTextFiles: vi.fn().mockResolvedValue({ path: "", entries: [] }),
    getPromptLibrary: vi.fn().mockResolvedValue({ folder: ".hagicode/prompts", exists: true, prompts: [], collections: [] }),
    saveProjectPrompt: vi.fn().mockResolvedValue({ folder: ".hagicode/prompts", exists: true, prompts: [], collections: [] }),
    deleteProjectPrompt: vi.fn().mockResolvedValue({ folder: ".hagicode/prompts", exists: true, prompts: [], collections: [] }),
    saveProjectPromptCollections: vi.fn().mockResolvedValue({ folder: ".hagicode/prompts", exists: true, prompts: [], collections: [] }),
    syncProjectPromptLibrary: vi.fn().mockResolvedValue({ folder: ".hagicode/prompts", exists: true, prompts: [], collections: [] }),
    listGlobalPrompts: vi.fn().mockResolvedValue([]),
    refreshPromptImages: vi.fn().mockResolvedValue({ refreshed: 0 }),
    listRemoteSagas: vi.fn().mockResolvedValue({ sagas: [], failedProjects: [], truncatedProjectIds: [] }),
    getRemoteSagaSummary: vi.fn().mockResolvedValue({ sagaId: "saga-1", hasSnapshot: true }),
    getRemoteSagaFile: vi.fn().mockResolvedValue({ sagaId: "saga-1", exists: true, content: "# Goal\n" }),
    listHagiTaskSources: vi.fn().mockResolvedValue({ items: [], diagnostics: [] }),
    addHagiTaskSource: vi.fn().mockResolvedValue({ succeeded: true, sourceId: "src-1" }),
    setHagiTaskSourceEnabled: vi.fn().mockResolvedValue({ succeeded: true, sourceId: "src-1" }),
    removeHagiTaskSource: vi.fn().mockResolvedValue({ succeeded: true, sourceId: "src-1" }),
    refreshHagiTaskSources: vi.fn().mockResolvedValue({ refreshedCount: 1 }),
    updateHagiTaskSourceOrder: vi.fn().mockResolvedValue({ succeeded: true }),
    getCommunityGalleryIndex: vi.fn().mockResolvedValue({ succeeded: true, tasks: [] }),
    getCommunityGalleryDetail: vi.fn().mockResolvedValue({ task: { taskId: "task-1" } }),
    installCommunityGalleryTask: vi.fn().mockResolvedValue({ succeeded: true }),
    upgradeCommunityGalleryTask: vi.fn().mockResolvedValue({ succeeded: true }),
    listCommunityPresets: vi.fn().mockResolvedValue({ items: [], diagnostics: [] }),
    installCommunityPreset: vi.fn().mockResolvedValue({ succeeded: true }),
    setCommunityPresetEnabled: vi.fn().mockResolvedValue({ succeeded: true }),
    uninstallCommunityPreset: vi.fn().mockResolvedValue({ succeeded: true }),
    refreshCommunityPresets: vi.fn().mockResolvedValue({ refreshed: true }),
    correctProposalName: vi.fn().mockResolvedValue({ sessionId: "session-1", newProposalName: "renamed-prop" }),
    updateSessionCessionId: vi.fn().mockResolvedValue({ cessionId: "cession-1" }),
    getDailyAchievements: vi.fn().mockResolvedValue({ items: [] }),
    ingestAchievementEvent: vi.fn().mockResolvedValue({ unlocked: [] }),
    getGlobalAchievements: vi.fn().mockResolvedValue({ items: [] }),
    getUserPoints: vi.fn().mockResolvedValue({ totalPoints: 100 }),
    getAgentTemplateManifest: vi.fn().mockResolvedValue({ version: "1", types: [] }),
    getAgentTemplateTypeIndex: vi.fn().mockResolvedValue({ templates: [] }),
    getAgentTemplateDetail: vi.fn().mockResolvedValue({ content: "# Template" }),
    getCharacterTemplateManifest: vi.fn().mockResolvedValue({ templates: [] }),
    getCharacterTemplateDetail: vi.fn().mockResolvedValue({ content: "# Character" }),
    getHistoricalTimeline: vi.fn().mockResolvedValue({ items: [], pagination: { hasMore: false } }),
    getHistoricalTimelineSamples: vi.fn().mockResolvedValue({ items: [] }),
    getServerTime: vi.fn().mockResolvedValue({ serverNowUtc: "2026-12-13T00:00:00Z", timeZoneId: "UTC", localDate: "2026-12-13" }),
    getGlobalCounters: vi.fn().mockResolvedValue({ sessionCreatedCount: 10, tokenTotal: 5000 }),
    getConcurrencyStatus: vi.fn().mockResolvedValue({ activeCount: 1, limit: 4 }),
    getConcurrencyLimit: vi.fn().mockResolvedValue(4),
    activateConcurrencyOverclock: vi.fn().mockResolvedValue({ activated: true }),
    getDlcDebugState: vi.fn().mockResolvedValue({ entries: [] }),
    updateDlcDebugState: vi.fn().mockResolvedValue({ entries: [] }),
    getDatabaseInfo: vi.fn().mockResolvedValue({ provider: "sqlite", path: "/data/hagi.db" }),
    getSaveCatalog: vi.fn().mockResolvedValue({ activeSaveId: "save0", saves: [] }),
    activateSave: vi.fn().mockResolvedValue({ succeeded: true, activeSaveId: "save1" }),
    resetSystem: vi.fn().mockResolvedValue({ success: true }),
    cleanArchivedSessions: vi.fn().mockResolvedValue({ success: true, deletedSessionCount: 2 }),
    getImageStorageOverview: vi.fn().mockResolvedValue({ fileCount: 0, totalSizeBytes: 0 }),
    getMessageDatabaseOverview: vi.fn().mockResolvedValue({ fileCount: 1, totalSizeBytes: 1024 }),
    getFrontendConfig: vi.fn().mockResolvedValue({ theme: "dark" }),
    updateFrontendConfig: vi.fn().mockResolvedValue({ theme: "light" }),
    resetNotificationSettings: vi.fn().mockResolvedValue({ reset: true }),
    getStandardPhrases: vi.fn().mockResolvedValue({ schemaVersion: "1", categories: [], customGroups: [] }),
    updateStandardPhrases: vi.fn().mockResolvedValue({ schemaVersion: "1", categories: [], customGroups: [] }),
    listFavorites: vi.fn().mockResolvedValue({ items: [] }),
    getFavorite: vi.fn().mockResolvedValue({ id: "fav-1", name: "My Fav", catalogId: "default" }),
    createFavorite: vi.fn().mockResolvedValue({ id: "fav-2", name: "Created", catalogId: "default" }),
    updateFavorite: vi.fn().mockResolvedValue({ id: "fav-1", name: "Updated", catalogId: "default" }),
    deleteFavorite: vi.fn().mockResolvedValue({ deleted: true, id: "fav-1" }),
    getQuickActionConfigs: vi.fn().mockResolvedValue({ commands: [], defaultTimeoutSeconds: 30 }),
    executeQuickAction: vi.fn().mockResolvedValue({ success: true, exitCode: 0, output: "done" }),
    getDocsPresetIndex: vi.fn().mockResolvedValue({ version: "1", types: {} }),
    getDocsProviderPreset: vi.fn().mockResolvedValue({ providerId: "openai", name: "OpenAI" }),
    streamInstallSkill: vi.fn().mockImplementation(async function* () {
      yield { eventType: "completed", skillId: "skill-1", status: "succeeded" }
    }),
    getVersionIndex: vi.fn().mockResolvedValue({ entries: [] }),
    validateChannelOrdering: vi.fn().mockResolvedValue({ valid: true, channel: "stable" }),
    createDemoProject: vi.fn().mockResolvedValue({ id: "demo-proj", name: "Demo Project" }),
    persistHagiInput: vi.fn().mockResolvedValue({ id: "input-1" }),
    listSharedCustomAvatars: vi.fn().mockResolvedValue([]),
    deleteSharedCustomAvatar: vi.fn().mockResolvedValue([]),
    reorderSharedCustomAvatars: vi.fn().mockResolvedValue([]),
    getHeroAvatarRotationSettings: vi.fn().mockResolvedValue({ groupKeys: [], allowRepeat: false }),
    applyHeroAvatarRotation: vi.fn().mockResolvedValue([]),
    getHeroAvatarCatalog: vi.fn().mockResolvedValue({ packages: [] }),
    setAvatarPluginEnablement: vi.fn().mockResolvedValue({ packages: [] }),
    clearAgentCliIcon: vi.fn().mockResolvedValue({ id: "claude-code", cleared: true }),
    getSystemPromotes: vi.fn().mockResolvedValue({ items: [] }),
    getVoiceReminderCatalog: vi.fn().mockResolvedValue({ catalogVersion: "1", plugins: [], voices: [] }),
    getChatProfile: vi.fn().mockResolvedValue({ nickname: "Dev", hasCustomNickname: false, hasCustomAvatar: false }),
    getSessionImages: vi.fn().mockResolvedValue([]),
    getImageInfo: vi.fn().mockResolvedValue({ imageId: "img-1", sessionId: "sess-1", fileName: "shot.png" }),
    deleteImage: vi.fn().mockResolvedValue(true),
    getImageStorageFiles: vi.fn().mockResolvedValue({ totalCount: 0, items: [] }),
    getImageStorageFileDetail: vi.fn().mockResolvedValue({ ownerId: "sess-1", imageId: "img-1", fileName: "shot.png" }),
    deleteImageStorageFile: vi.fn().mockResolvedValue({ success: true, ownerId: "sess-1", imageId: "img-1" }),
    deleteImageStorageFiles: vi.fn().mockResolvedValue({ requestedCount: 1, deletedCount: 1, failedCount: 0 }),
    getMessageDatabaseFiles: vi.fn().mockResolvedValue({ totalCount: 0, items: [] }),
    getMessageDatabaseFileDetail: vi.fn().mockResolvedValue({ shardKey: "default" }),
    validateMessageDatabaseFile: vi.fn().mockResolvedValue({ shardKey: "default", isValid: true }),
    deleteMessageDatabaseFile: vi.fn().mockResolvedValue({ shardKey: "default", success: true }),
    ...apiOverrides,
  }

  const dependencies: AppDependencies = {
    api,
    // XDG_CONFIG_HOME points at a directory that does not exist, so no test reads the developer's own config file.
    env: {
      HAGI_API_BASE_URL: TEST_BASE_URL,
      XDG_CONFIG_HOME: join(tmpdir(), `hagi-test-no-config-${process.pid}`),
    },
    io,
  }

  return {
    dependencies,
    api,
    stdout,
    stderr,
  }
}

/** One message in the backend response shape; each block is a `{ type, text }` pair or any other block type. */
export function createMessage(id: string, blocks: Array<Record<string, unknown>>, type = "Assistant") {
  return {
    id,
    sessionId: { value: "session-1" },
    type,
    mode: "Plan",
    timestamp: "2026-11-02T10:00:00Z",
    creationTime: "2026-11-02T10:00:00Z",
    contentBlocks: blocks,
    model: null,
    provider: null,
  }
}

/** A page of messages in the backend response shape, newest first, as the RPC returns it by default. */
export function createMessageList(
  overrides: Partial<{
    page: number
    pageSize: number
    totalCount: number
    messages: Array<ReturnType<typeof createMessage>>
  }> = {},
) {
  const messages = overrides.messages ?? [createMessage("message-1", [{ type: "Text", text: "## Commits Created" }])]
  return {
    sessionId: { value: "session-1" },
    page: overrides.page ?? 1,
    pageSize: overrides.pageSize ?? 50,
    totalCount: overrides.totalCount ?? messages.length,
    totalPages: 1,
    messages,
  }
}

/** A fake clock for `--wait` tests: sleeping moves the clock forward, so a wait runs without real delays. */
export function fakeWaitClock() {
  let current = 0
  return {
    now: () => current,
    sleep: vi.fn(async (ms: number) => {
      current += ms
    }),
  }
}

/** A session in the given status, for scripting a sequence of `getSession` reads. */
export function sessionWithStatus(sessionId: string, status: string, type?: PCode_Models_SessionType) {
  return { ...createSession(sessionId, type), status: status as PCode_Models_SessionStatus }
}

/** A lock status in the CLI view: a holder `sess-a` at epoch 3 with a 10-minute lease, unless overridden. */
export function createLockStatus(overrides: Partial<LockStatusDto> = {}): LockStatusDto {
  const status = overrides.status ?? "Holding"
  return {
    lockId: "eu-1/duckov",
    ownerId: "sess-a",
    status,
    myTurn: status === "Holding",
    position: 0,
    epoch: 3,
    leaseExpiresAt: "2026-11-07T10:10:00.000Z",
    maxHoldExpiresAt: "2026-11-08T10:00:00.000Z",
    holder: { ownerId: "sess-a", label: null },
    queueLength: 0,
    suggestedPollIntervalMs: 5000,
    suggestedHeartbeatIntervalMs: 120000,
    serverTime: "2026-11-07T10:00:00.000Z",
    requisition: null,
    checkInWindow: { earliestAt: "2026-11-07T10:02:00.000Z", latestAt: "2026-11-07T10:10:00.000Z" },
    turnWindow: null,
    ...overrides,
  }
}

export function createCadenceTrigger(id: string): CadenceTrigger {
  return {
    id,
    schemaVersion: "1.0",
    name: `Trigger ${id}`,
    projectId: "project-1",
    enabled: true,
    wake: { type: "daily", time: "02:00", timeZone: "Asia/Shanghai" },
    gates: [],
    decider: { mode: "none" },
    bindings: [{ hagiTaskId: "report", enabled: true }],
  }
}

export function createCadenceTask(id: string): CadenceTaskDefinition {
  return {
    id,
    schemaVersion: "1.0",
    name: `Task ${id}`,
    projectId: "project-1",
    presetTaskId: "preset-1",
    presetTaskInput: {},
    agent: { heroId: "hero-1" },
  }
}
