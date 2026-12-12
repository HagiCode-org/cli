import { tmpdir } from "node:os"
import { join } from "node:path"
import { vi } from "vite-plus/test"
import { Code, ConnectError } from "@connectrpc/connect"
import { ErrorDetailSchema } from "../../src/generated/grpc/hagicode/common/v1/error_detail_pb"
import { PCode_Models_SessionStatus } from "../../src/generated/api/models/PCode_Models_SessionStatus"
import { PCode_Models_SessionType } from "../../src/generated/api/models/PCode_Models_SessionType"
import type { AppDependencies, CliIo } from "../../src/runtime/commandContext"
import type { HagiApi, HeroEquipmentCatalogDto, HeroRecordDto, LockStatusDto, TokenMonitorUsageSnapshot } from "../../src/runtime/hagiApi"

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

  return new ConnectError(message, CODE_BY_STATUS[status] ?? Code.Unknown, undefined, [{ desc: ErrorDetailSchema, value: { data: values as never } }])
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
  }> = {},
) {
  return {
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

/** Recurring HagiTask plan in the backend response shape, enabled and scheduled unless overridden. */
export function createPlan(
  id: string,
  overrides: Partial<{
    type: string
    name: string
    enabled: boolean
    state: string | null
    nextRunAt: string | null
    schedule: unknown
    agentPool: unknown
    payload: unknown
    lastTriggeredResetAt: string | null
    pendingQuotaTrigger: unknown
  }> = {},
) {
  return {
    id,
    type: overrides.type ?? "hagitask",
    name: overrides.name ?? "Nightly review",
    enabled: overrides.enabled ?? true,
    createdAt: "2026-04-01T00:00:00Z",
    updatedAt: "2026-04-02T00:00:00Z",
    schedule: overrides.schedule ?? {
      mode: "recurring",
      runAt: null,
      timeZone: "Asia/Shanghai",
      startDate: "2026-04-01",
      endDate: null,
      timeOfDay: "02:00",
      repeat: { rule: "daily", weekdays: null },
    },
    agentPool: overrides.agentPool ?? { strategy: "random", agents: [{ heroId: "hero-1" }] },
    payload: overrides.payload ?? {
      title: "Nightly review",
      message: "Review the day",
      projectId: "project-1",
    },
    state: overrides.state === undefined ? "scheduled" : overrides.state,
    nextRunAt: overrides.nextRunAt === undefined ? "2026-05-01T18:00:00Z" : overrides.nextRunAt,
    // Quota-reset trigger state is sent only when a test sets it, so plans without it keep their shape.
    ...(overrides.lastTriggeredResetAt !== undefined ? { lastTriggeredResetAt: overrides.lastTriggeredResetAt } : {}),
    ...(overrides.pendingQuotaTrigger !== undefined ? { pendingQuotaTrigger: overrides.pendingQuotaTrigger } : {}),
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
      method: "POST",
      path: "/api/Sessions/hagitask",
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
    listSessions: vi.fn().mockResolvedValue({ sessions: [createSession("session-1")] }),
    getSession: vi.fn().mockResolvedValue(createSession("session-1")),
    getSessionMessages: vi.fn().mockResolvedValue(createMessageList()),
    createProposalSession: vi.fn().mockResolvedValue(createSession("session-2")),
    createChatSession: vi.fn().mockResolvedValue(createSession("chat-1", PCode_Models_SessionType.CHAT)),
    createHagiTaskSession: vi.fn().mockResolvedValue(createSession("hagitask-1", PCode_Models_SessionType.CHAT)),
    listHagiTaskSchemas: vi.fn().mockResolvedValue([createHagiTaskSummary("compose-commit")]),
    getHagiTaskSchema: vi.fn().mockResolvedValue(createHagiTaskSchema()),
    listHeroes: vi.fn().mockResolvedValue([]),
    getHero: vi.fn().mockResolvedValue(createHeroRecord("hero-1", "Coder")),
    createHero: vi.fn().mockResolvedValue(createHeroRecord("hero-2", "Scout")),
    batchCreateHeroes: vi.fn().mockResolvedValue([createHeroRecord("hero-3", "Hero One"), createHeroRecord("hero-4", "Hero Two")]),
    updateHero: vi.fn().mockResolvedValue(createHeroRecord("hero-1", "Coder")),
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
    optimizeProposal: vi.fn().mockResolvedValue(createProposalOptimizationBundle()),
    generateProposal: vi.fn().mockResolvedValue({ message: "Proposal generation started" }),
    executeProposal: vi.fn().mockResolvedValue({ message: "Proposal execution started" }),
    archiveProposal: vi.fn().mockResolvedValue(createSession("session-1")),
    completeProposal: vi.fn().mockResolvedValue({
      ...createSession("session-1"),
      status: PCode_Models_SessionStatus.COMPLETED,
    }),
    submitAnnotations: vi.fn().mockResolvedValue({ message: "Annotations submitted", annotationCount: 1, fileCount: 1 }),
    listProjects: vi.fn().mockResolvedValue({ projects: [createProject("project-1")] }),
    getTokenMonitorUsage: vi.fn().mockResolvedValue(createTokenMonitorSnapshot()),
    createProject: vi.fn().mockResolvedValue(createProject("project-2")),
    updateProject: vi.fn().mockResolvedValue({ ...createProject("project-1"), description: "updated" }),
    deleteProject: vi.fn().mockResolvedValue(undefined),
    listPlans: vi.fn().mockResolvedValue([createPlan("plan-1")]),
    getPlan: vi.fn().mockResolvedValue(createPlan("plan-1")),
    createPlan: vi.fn().mockResolvedValue(createPlan("plan-2")),
    updatePlan: vi.fn().mockResolvedValue({ ...createPlan("plan-1"), name: "Updated plan" }),
    deletePlan: vi.fn().mockResolvedValue(undefined),
    runPlan: vi.fn().mockResolvedValue(createSession("session-3", PCode_Models_SessionType.CHAT)),
    startPlan: vi.fn().mockResolvedValue({ planId: "plan-1" }),
    confirmPlanQuotaTrigger: vi.fn().mockResolvedValue({ planId: "plan-1" }),
    cancelPlanQuotaTrigger: vi.fn().mockResolvedValue(createPlan("plan-1")),
    listVaults: vi.fn().mockResolvedValue({
      generatedAtUtc: "2026-04-05T00:00:00Z",
      items: [createVault("vault-1")],
    }),
    createVault: vi.fn().mockResolvedValue(createVault("vault-2")),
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
    setBuiltInSkillAvailability: vi.fn().mockResolvedValue(createBuiltInAvailabilityResult("hagi", true)),
    setSelfEvolutionSkillAvailability: vi.fn().mockResolvedValue(createSelfEvolutionAvailabilityResult("evolved-skill", true)),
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
