import { Code, ConnectError, createClient } from "@connectrpc/connect"
import type { Message } from "@bufbuild/protobuf"
import { timestampDate, type Timestamp } from "@bufbuild/protobuf/wkt"
import type { GenMessage } from "@bufbuild/protobuf/codegenv2"
import {
  CreateProjectDtoSchema,
  CreateProjectResponseSchema,
  CloneMonoSpecsRepositoriesResponseSchema,
  GetMonoSpecsManagementResponseSchema,
  InitializeMonoSpecsResponseSchema,
  MonoSpecsCloneRepositoriesRequestDtoSchema,
  ProjectService,
  ReloadMonoSpecsResponseSchema,
  RemoveMonoSpecsRepositoryCheckoutResponseSchema,
  UpdateMonoSpecsManagementRequestDtoSchema,
  UpdateMonoSpecsManagementResponseSchema,
  UpdateProjectDtoSchema,
  UpdateProjectResponseSchema,
  ValidateMonoSpecsConfigResponseSchema,
  ValidateMonoSpecsRequestDtoSchema,
} from "../generated/grpc/hagicode/project/v1/project_pb"
import {
  CreateVaultRequestDtoSchema,
  CreateVaultResponseSchema,
  DeleteVaultResponseSchema,
  GetVaultFilePreviewResponseSchema,
  GetVaultFilesResponseSchema,
  ListVaultsResponseSchema,
  UpdateVaultRequestDtoSchema,
  UpdateVaultResponseSchema,
  VaultService,
} from "../generated/grpc/hagicode/project/v1/vault_pb"
import {
  CancelScheduledPlanQuotaTriggerResponseSchema,
  ConfirmScheduledPlanQuotaTriggerResponseSchema,
  CreateScheduledPlanResponseSchema,
  DeleteScheduledPlanResponseSchema,
  GetScheduledPlanResponseSchema,
  ListScheduledPlansResponseSchema,
  RunScheduledPlanResponseSchema,
  ScheduledPlanSaveRequestSchema,
  ScheduledPlansService,
  StartScheduledPlanResponseSchema,
  UpdateScheduledPlanResponseSchema,
} from "../generated/grpc/hagicode/community/v1/scheduled_plans_pb"
import { GetPresetTaskSchemaResponseSchema, ListPresetTaskSchemasResponseSchema, PresetTasksService } from "../generated/grpc/hagicode/community/v1/preset_tasks_pb"
import {
  GetLocalSkillsResponseSchema,
  SetBuiltInSkillAvailabilityRequestDtoSchema,
  SetBuiltInSkillAvailabilityResponseSchema,
  SetSelfEvolutionSkillAvailabilityRequestDtoSchema,
  SetSelfEvolutionSkillAvailabilityResponseSchema,
  SkillGalleryService,
} from "../generated/grpc/hagicode/community/v1/skill_gallery_pb"
import { GetAggregatedDataResponseSchema, GetTokenMonitorUsageResponseSchema, StatisticsService } from "../generated/grpc/hagicode/platform/v1/statistics_pb"
import {
  AnnotationSubmissionDtoSchema,
  AnswerSessionQuestionResponseSchema,
  AnswerSessionQuestionsResponseSchema,
  GetSessionMessagesResponseSchema,
  PostMessageRequestSchema,
  PostSessionMessageResponseSchema,
  SessionMessagingService,
  SessionSteerRequestDtoSchema,
  SteerSessionResponseSchema,
  SubmitSessionAnnotationsResponseSchema,
} from "../generated/grpc/hagicode/session/v1/session_messaging_pb"
import {
  ArchiveSessionRequestDtoSchema,
  ArchiveSessionResponseSchema,
  CompleteSessionResponseSchema,
  ExecuteProposalRequestDtoSchema,
  ExecuteProposalResponseSchema,
  GenerateProposalRequestDtoSchema,
  GenerateProposalResponseSchema,
  OptimizeProposalRequestSchema,
  OptimizeSessionProposalResponseSchema,
  SessionProposalService,
} from "../generated/grpc/hagicode/session/v1/session_proposal_pb"
import {
  AddSessionUserMetadataResponseSchema,
  ArchiveChatSessionResponseSchema,
  CreateChatSessionRequestSchema,
  CreateHagiTaskSessionRequestSchema,
  CreateSessionRequestSchema,
  DeleteSessionResponseSchema,
  GetSessionResponseSchema,
  ListSessionsResponseSchema,
  OpenChatSessionResponseSchema,
  OpenSessionResponseSchema,
  SaveSessionResponseSchema,
  SessionsService,
  StartHagiTaskSessionResponseSchema,
  UpdateSessionRequestSchema,
} from "../generated/grpc/hagicode/session/v1/sessions_pb"
import { GitConfigService } from "../generated/grpc/hagicode/project/v1/git_config_pb"
import { ResourceLockService, type ListLocksResponse, type LockStatus, type LockSummary } from "../generated/grpc/hagicode/coordination/v1/resource_lock_pb"
import {
  BatchCreateHeroDtoSchema,
  BatchCreateHeroesResponseSchema,
  CloneHeroResponseSchema,
  CreateHeroDtoSchema,
  CreateHeroResponseSchema,
  GetHeroResponseSchema,
  HeroService,
  ListHeroesResponseSchema,
  ListHeroSkillsResponseSchema,
  TrainHeroSkillsResponseSchema,
  UpdateHeroDtoSchema,
  UpdateHeroResponseSchema,
} from "../generated/grpc/hagicode/hero/v1/hero_pb"
import { GetHeroSystemSettingsResponseSchema, SystemService } from "../generated/grpc/hagicode/platform/v1/system_pb"
import { ScrumService } from "../generated/grpc/hagicode/project/v1/scrum_pb"
import {
  mapScrumBrief,
  mapScrumCheckReport,
  mapScrumClaim,
  mapScrumEvent,
  mapScrumHandToAgentWrite,
  mapScrumInitiative,
  mapScrumInitiativeWrite,
  mapScrumItem,
  mapScrumItemDetail,
  mapScrumItemWrite,
  mapScrumReferenceMatch,
  mapScrumSettings,
  mapScrumSettingsWrite,
  mapScrumSprint,
  mapScrumSprintCloseWrite,
  mapScrumSprintDetail,
  mapScrumSprintWrite,
  scrumActorToProto,
  scrumArchiveFilterToProto,
  scrumFeedLimitToProto,
  scrumItemAcceptanceToProto,
  scrumItemReposToProto,
  scrumOwnerFilterToProto,
  scrumRefInputToProto,
  scrumResponsibleToProto,
  scrumResult,
  scrumRevisionToProto,
  scrumSeverityToProto,
  scrumWipLimitToProto,
  type AdoptScrumProposalInput,
  type AssignScrumItemInput,
  type ClaimScrumItemInput,
  type CloseScrumItemInput,
  type CreateScrumInitiativeInput,
  type CreateScrumItemInput,
  type HandScrumItemToAgentInput,
  type PlanScrumSprintInput,
  type RankScrumItemInput,
  type ReopenScrumItemInput,
  type ScrumActorInput,
  type ScrumFeedInput,
  type ScrumInitiativeArchiveInput,
  type ScrumItemArchiveInput,
  type ScrumItemLinkInput,
  type ScrumItemListInput,
  type ScrumSprintItemInput,
  type ScrumSprintLifecycleInput,
  type SetScrumInitiativeStatusInput,
  type SetScrumItemStatusInput,
  type StartScrumSprintInput,
  type UpdateScrumInitiativeInput,
  type UpdateScrumItemInput,
  type UpdateScrumSettingsInput,
  type UpdateScrumSprintInput,
  type ScrumBriefDto,
  type ScrumCheckReportDto,
  type ScrumClaimDto,
  type ScrumEventDto,
  type ScrumHandToAgentWriteDto,
  type ScrumInitiativeDto,
  type ScrumInitiativeWriteDto,
  type ScrumItemDetailDto,
  type ScrumItemDto,
  type ScrumItemWriteDto,
  type ScrumReferenceMatchDto,
  type ScrumSettingsDto,
  type ScrumSettingsWriteDto,
  type ScrumSprintDetailDto,
  type ScrumSprintDto,
  type ScrumSprintCloseWriteDto,
  type ScrumSprintWriteDto,
} from "./scrumMapping"
import { CliOperationFailedError } from "./errors"
import type { PCode_Application_Contracts_Dto_HeroDto } from "../generated/api/models/PCode_Application_Contracts_Dto_HeroDto"
import type { PCode_Application_Contracts_Dto_HeroConfigurationDto } from "../generated/api/models/PCode_Application_Contracts_Dto_HeroConfigurationDto"
import { dtoToProto, resultOf } from "./grpc/mappers"
import { getGrpcTransport } from "./grpc/transport"
import type { PCode_Application_Contracts_Dto_AnnotationSubmissionDto } from "../generated/api/models/PCode_Application_Contracts_Dto_AnnotationSubmissionDto"
import type { PCode_Application_Contracts_Dto_AnnotationSubmissionResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_AnnotationSubmissionResponseDto"
import type { PCode_Application_Contracts_Dto_ArchiveSessionRequestDto } from "../generated/api/models/PCode_Application_Contracts_Dto_ArchiveSessionRequestDto"
import type { PCode_Application_Contracts_Dto_CreateProjectDto } from "../generated/api/models/PCode_Application_Contracts_Dto_CreateProjectDto"
import type { PCode_Application_Contracts_Dto_CreateVaultRequestDto } from "../generated/api/models/PCode_Application_Contracts_Dto_CreateVaultRequestDto"
import type { PCode_Application_Contracts_Dto_DataAggregationResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_DataAggregationResponseDto"
import type { PCode_Application_Contracts_Dto_DeleteVaultResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_DeleteVaultResponseDto"
import type { PCode_Application_Contracts_Dto_ExecuteProposalRequestDto } from "../generated/api/models/PCode_Application_Contracts_Dto_ExecuteProposalRequestDto"
import type { PCode_Application_Contracts_Dto_GenerateProposalRequestDto } from "../generated/api/models/PCode_Application_Contracts_Dto_GenerateProposalRequestDto"
import type { PCode_Application_Contracts_Dto_MonoSpecsCloneRepositoriesRequestDto } from "../generated/api/models/PCode_Application_Contracts_Dto_MonoSpecsCloneRepositoriesRequestDto"
import type { PCode_Application_Contracts_Dto_MonoSpecsCloneRepositoriesResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_MonoSpecsCloneRepositoriesResponseDto"
import type { PCode_Application_Contracts_Dto_MonoSpecsManagementDto } from "../generated/api/models/PCode_Application_Contracts_Dto_MonoSpecsManagementDto"
import type { PCode_Application_Contracts_Dto_MonoSpecsRemoveCheckoutResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_MonoSpecsRemoveCheckoutResponseDto"
import type { PCode_Application_Contracts_Dto_UpdateMonoSpecsManagementRequestDto } from "../generated/api/models/PCode_Application_Contracts_Dto_UpdateMonoSpecsManagementRequestDto"
import type { PCode_Application_Contracts_Dto_ValidateMonoSpecsRequestDto } from "../generated/api/models/PCode_Application_Contracts_Dto_ValidateMonoSpecsRequestDto"
import type { PCode_Application_Contracts_Dto_ValidateMonoSpecsResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_ValidateMonoSpecsResponseDto"
import type { PCode_Application_Contracts_Dto_PostMessageResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_PostMessageResponseDto"
import type { PCode_Application_Contracts_Dto_SessionSteerRequestDto } from "../generated/api/models/PCode_Application_Contracts_Dto_SessionSteerRequestDto"
import type { PCode_Application_Contracts_Dto_SessionSteerResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_SessionSteerResponseDto"
import type { PCode_Application_Contracts_Dto_ProposalOptimizationBundleResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_ProposalOptimizationBundleResponseDto"
import type { PCode_Application_Contracts_Dto_ProjectDto } from "../generated/api/models/PCode_Application_Contracts_Dto_ProjectDto"
import type { PCode_Application_Contracts_Dto_SessionListResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_SessionListResponseDto"
import type { PCode_Application_Contracts_Dto_SetBuiltInSkillAvailabilityRequestDto } from "../generated/api/models/PCode_Application_Contracts_Dto_SetBuiltInSkillAvailabilityRequestDto"
import type { PCode_Application_Contracts_Dto_SetBuiltInSkillAvailabilityResultDto } from "../generated/api/models/PCode_Application_Contracts_Dto_SetBuiltInSkillAvailabilityResultDto"
import type { PCode_Application_Contracts_Dto_SimpleMessageResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_SimpleMessageResponseDto"
import type { PCode_Application_Contracts_Dto_UpdateProjectDto } from "../generated/api/models/PCode_Application_Contracts_Dto_UpdateProjectDto"
import type { PCode_Application_Contracts_Dto_UpdateVaultRequestDto } from "../generated/api/models/PCode_Application_Contracts_Dto_UpdateVaultRequestDto"
import type { PCode_Application_Contracts_Dto_VaultFileListResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_VaultFileListResponseDto"
import type { PCode_Application_Contracts_Dto_VaultFilePreviewResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_VaultFilePreviewResponseDto"
import type { PCode_Application_Contracts_Dto_VaultItemDto } from "../generated/api/models/PCode_Application_Contracts_Dto_VaultItemDto"
import type { PCode_Application_Contracts_Dto_VaultListResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_VaultListResponseDto"
import type { PCode_Models_SessionResponseDto } from "../generated/api/models/PCode_Models_SessionResponseDto"
import type { PCode_Application_Contracts_Dto_MessageListResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_MessageListResponseDto"
import type { PCode_Models_SessionType } from "../generated/api/models/PCode_Models_SessionType"
import type { PCode_Web_Controllers_CreateChatSessionRequest } from "../generated/api/models/PCode_Web_Controllers_CreateChatSessionRequest"
import type { PCode_Web_Controllers_CreateHagiTaskSessionRequest } from "../generated/api/models/PCode_Web_Controllers_CreateHagiTaskSessionRequest"
import type { PCode_Web_Controllers_CreateSessionRequest } from "../generated/api/models/PCode_Web_Controllers_CreateSessionRequest"
import type { PCode_Web_Controllers_OptimizeProposalRequest } from "../generated/api/models/PCode_Web_Controllers_OptimizeProposalRequest"
import type { PCode_Web_Controllers_PostMessageRequest } from "../generated/api/models/PCode_Web_Controllers_PostMessageRequest"
import type { PCode_Web_Controllers_PresetTaskCreationSchemaDto } from "../generated/api/models/PCode_Web_Controllers_PresetTaskCreationSchemaDto"
import type { PCode_Web_Controllers_PresetTaskSchemaSummaryDto } from "../generated/api/models/PCode_Web_Controllers_PresetTaskSchemaSummaryDto"
import type { PCode_Web_Controllers_ScheduledPlanResponse } from "../generated/api/models/PCode_Web_Controllers_ScheduledPlanResponse"
import type { PCode_Web_Controllers_ScheduledPlanRunAcceptedDto } from "../generated/api/models/PCode_Web_Controllers_ScheduledPlanRunAcceptedDto"
import type { PCode_Web_Controllers_ScheduledPlanSaveRequest } from "../generated/api/models/PCode_Web_Controllers_ScheduledPlanSaveRequest"
import type { PCode_Web_Controllers_UpdateSessionRequest } from "../generated/api/models/PCode_Web_Controllers_UpdateSessionRequest"
import type { PCode_Application_Contracts_Dto_LocalSkillInventoryResponseDto } from "../generated/api/models/PCode_Application_Contracts_Dto_LocalSkillInventoryResponseDto"
import type { PCode_Application_Contracts_Dto_LocalSkillItemDto } from "../generated/api/models/PCode_Application_Contracts_Dto_LocalSkillItemDto"

/** The per-skill state a Hero holds: `inherit` means it follows the global state and holds no entry. */
export type HeroSkillState = "enabled" | "disabled" | "inherit"

/** One Hero as the backend returns it. `configuration.builtInSkills` holds the Hero's own skill states (slug to state). */
export type HeroRecordDto = Omit<PCode_Application_Contracts_Dto_HeroDto, "configuration"> & {
  /** Proto fields the REST model does not carry; `UpdateHero` sends them back unchanged. */
  customAvatar?: Record<string, unknown> | null
  useCustomAvatar?: boolean
  agentCliFamily?: string | null
  modelFamily?: string | null
  agentCliModelSummary?: string | null
  configuration?: (PCode_Application_Contracts_Dto_HeroConfigurationDto & { builtInSkills?: Record<string, string> | null }) | null
}

/** The body of `CreateHero` and `UpdateHero`, in the camelCase field names of the proto `CreateHeroDto` and `UpdateHeroDto`. */
export type HeroWriteDto = {
  name: string
  executorType: string
  cliEquipmentId: string
  modelEquipmentId: string
  icon?: string | null
  description?: string | null
  customAvatar?: Record<string, unknown> | null
  useCustomAvatar?: boolean
  removeCustomAvatar?: boolean
  soul?: string | null
  soulCatalogId?: string | null
  model?: string | null
  isEnabled?: boolean
  sortOrder?: number
  agentCliFamily?: string | null
  modelFamily?: string | null
  agentCliModelSummary?: string | null
  styleEquipmentId?: string | null
  configuration?: Record<string, unknown> | null
}

/** The body of `BatchCreateHeroes`. The backend derives the executor type from the AgentCLI. */
export type BatchCreateHeroesInput = {
  count: number
  agentCliId: string
  modelId: string
  avatarStrategy: "FixedSeries" | "Random"
  heroNames?: string[]
}

/** One AgentCLI a Hero can use, as the Hero system settings offer it. `providerType` is the executor type a Hero takes. */
export type HeroAgentCliOptionDto = {
  id: string
  name: string
  family: string
  providerType: string
  isEnabled: boolean
  isCliAvailable: boolean
}

/** One model a Hero can use, with the AgentCLI it belongs to. */
export type HeroModelOptionDto = {
  id: string
  name: string
  agentCliId: string
  source: string
  isReadOnly: boolean
  isEditable: boolean
}

export type HeroEquipmentCatalogDto = {
  agentClis: HeroAgentCliOptionDto[]
  models: HeroModelOptionDto[]
}

/** One row of a Hero's skill list: the skill, its global state, the Hero's own state and the effective state. */
export type HeroSkillRowDto = {
  slug: string
  name: string
  source: string
  globalState: string
  heroState: HeroSkillState
  effectiveState: string
  inCatalog: boolean
}

export type HeroSkillChangeInput = {
  slug: string
  state: HeroSkillState
}

export type ListSessionsInput = {
  type?: PCode_Models_SessionType
  activeOnly?: boolean
  includeArchived?: boolean
  projectId?: string
  projectIds?: string[]
}

/** One page of a session's messages. `order` `desc` (the backend default) returns the newest messages first. */
export type SessionMessagesInput = {
  page?: number
  pageSize?: number
  historyScope?: string
  order?: "asc" | "desc"
}

/** The values of one question of a prompt, as sent to the backend. */
export type AnswerValueInput = {
  question: string
  values: string[]
  rejected?: boolean
}

/** One question id of a prompt with the answers to all of its questions, as sent to the backend. */
export type AnswerSessionQuestionItemInput = {
  messageId: string
  questionId: string
  answers: AnswerValueInput[]
}

/** The backend's verdict on one answer. `outcome` is one of `UserQuestionAnswerOutcomes`; `reason` is set for `invalid`. */
export type AnswerSessionQuestionResultDto = {
  outcome: string
  state?: string
  reason?: string
}

export type AnswerSessionQuestionItemResultDto = AnswerSessionQuestionResultDto & {
  messageId: string
  questionId: string
}

export type AnswerSessionQuestionsResultDto = {
  status: string
  items: AnswerSessionQuestionItemResultDto[]
  invalidItemIndex?: number
  reason?: string
}

/**
 * Session metadata: write-once user entries (`key` to `value`) that travel as the `metadata` map of the create requests and
 * come back as `userMetadata`. The OpenAPI request models do not carry the map, so the typed bodies add it here.
 */
export type SessionMetadataMap = Record<string, string>

export type CreateChatSessionBody = PCode_Web_Controllers_CreateChatSessionRequest & { metadata?: SessionMetadataMap }
export type CreateProposalSessionBody = PCode_Web_Controllers_CreateSessionRequest & { metadata?: SessionMetadataMap }

/** An expected-time window of a lock answer. Earliest is guidance, latest is a bound; either may be absent. */
export type LockWindowDto = {
  earliestAt: string | null
  latestAt: string | null
}

/**
 * The identity and trailer block a commit carries, as the server resolved them from the saved default Git profile and the
 * co-author setting. `hasProfile` is false when no profile is saved; the other fields are then empty and no commit can be made.
 */
export type CommitIdentityDto = {
  hasProfile: boolean
  profileId: string
  name: string
  email: string
  signedOffByEnabled: boolean
  /** default | custom | none */
  coAuthoredByMode: string
  /** The last paragraph of every commit message, verbatim. Empty when the run adds no trailers. */
  trailerBlock: string
}

/** The commit plan one backend AI call produced from a snapshot, and what the call used. `commitsJson` is `{ "commits": [...] }` and is not yet validated. */
export type GeneratedCommitPlanDto = {
  commitsJson: string
  inputTokens: number
  outputTokens: number
}

/**
 * One owner's state on one lock, as the CLI shows it. Times are ISO-8601 UTC text, absent values are null.
 * `leaseExpiresAt` is the valid-until time without a heartbeat and `maxHoldExpiresAt` is the hard cap. `myTurn` is true only
 * for `Holding`.
 */
export type LockStatusDto = {
  lockId: string
  ownerId: string
  /** Holding | Queued | Expired | Requisitioned | None */
  status: string
  myTurn: boolean
  position: number
  epoch: number
  leaseExpiresAt: string | null
  maxHoldExpiresAt: string | null
  holder: { ownerId: string; label: string | null } | null
  queueLength: number
  suggestedPollIntervalMs: number
  suggestedHeartbeatIntervalMs: number
  serverTime: string | null
  /** Set when status is Requisitioned. */
  requisition: { byOwnerId: string; reason: string; at: string | null } | null
  /** When to check in (renew or poll): a holder's heartbeat window, a waiter's next poll window. */
  checkInWindow: LockWindowDto | null
  /** For a queued owner: when its turn can come. The latest value is a bound, never a promise. */
  turnWindow: LockWindowDto | null
}

export type LockReleaseDto = {
  lockId: string
  ownerId: string
  released: boolean
  previousStatus: string
  holderOwnerId: string | null
}

export type LockSummaryDto = {
  lockId: string
  holderOwnerId: string | null
  holderLabel: string | null
  epoch: number
  leaseExpiresAt: string | null
  holdStartedAt: string | null
  queueLength: number
}

export type LockOwnerInput = { lockId: string; ownerId: string }
export type AcquireLockInput = LockOwnerInput & { leaseSeconds?: number; label?: string; sessionId?: string }
export type LockStatusInput = LockOwnerInput & { waitSeconds?: number }
export type RenewLockInput = LockOwnerInput & { leaseSeconds?: number; epoch?: number }
export type ReleaseLockInput = LockOwnerInput & { epoch?: number }
export type RequisitionLockInput = LockOwnerInput & { reason: string; label?: string; sessionId?: string }

function lockTime(value?: Timestamp): string | null {
  return value ? timestampDate(value).toISOString() : null
}

function lockText(value: string): string | null {
  return value.length > 0 ? value : null
}

function lockWindow(earliest?: Timestamp, latest?: Timestamp): LockWindowDto | null {
  const window = { earliestAt: lockTime(earliest), latestAt: lockTime(latest) }
  return window.earliestAt || window.latestAt ? window : null
}

/** The CLI view of a `LockStatus` message: ISO times, plain numbers, `myTurn`, and the two windows grouped. */
export function mapLockStatus(message: LockStatus): LockStatusDto {
  return {
    lockId: message.lockId,
    ownerId: message.ownerId,
    status: message.status,
    myTurn: message.status === "Holding",
    position: message.position,
    epoch: Number(message.epoch),
    leaseExpiresAt: lockTime(message.leaseExpiresAt),
    maxHoldExpiresAt: lockTime(message.maxHoldExpiresAt),
    holder: message.holderOwnerId.length > 0 ? { ownerId: message.holderOwnerId, label: lockText(message.holderLabel) } : null,
    queueLength: message.queueLength,
    suggestedPollIntervalMs: message.suggestedPollIntervalMs,
    suggestedHeartbeatIntervalMs: message.suggestedHeartbeatIntervalMs,
    serverTime: lockTime(message.serverTime),
    requisition:
      message.requisitionedByOwnerId.length > 0
        ? {
            byOwnerId: message.requisitionedByOwnerId,
            reason: message.requisitionReason,
            at: lockTime(message.requisitionedAt),
          }
        : null,
    checkInWindow: lockWindow(message.checkInEarliestAt, message.checkInLatestAt),
    turnWindow: lockWindow(message.turnEarliestAt, message.turnLatestAt),
  }
}

export function mapLockSummary(message: LockSummary): LockSummaryDto {
  return {
    lockId: message.lockId,
    holderOwnerId: lockText(message.holderOwnerId),
    holderLabel: lockText(message.holderLabel),
    epoch: Number(message.epoch),
    leaseExpiresAt: lockTime(message.leaseExpiresAt),
    holdStartedAt: lockTime(message.holdStartedAt),
    queueLength: message.queueLength,
  }
}

export function mapLockList(message: ListLocksResponse): LockSummaryDto[] {
  return message.locks.map(mapLockSummary)
}

/** The Self Evolution block of a `self-evolution` inventory row; built-in and user rows leave it out. */
export type LocalSkillSelfEvolutionDto = {
  enabled?: boolean
  /** ready | invalid | conflict | flagged */
  status?: string | null
  version?: string | null
}

export type LocalSkillItemDto = PCode_Application_Contracts_Dto_LocalSkillItemDto & {
  selfEvolution?: LocalSkillSelfEvolutionDto | null
}

export type LocalSkillInventoryDto = Omit<PCode_Application_Contracts_Dto_LocalSkillInventoryResponseDto, "items"> & {
  items?: Array<LocalSkillItemDto> | null
}

export type SelfEvolutionSkillAvailabilityRequestDto = {
  slug: string
  enabled: boolean
}

/** The proto result has no diagnostic text, so `diagnosticMessage` is always null. */
export type SelfEvolutionSkillAvailabilityResultDto = {
  slug?: string | null
  enabled?: boolean
  succeeded?: boolean
  userMessage?: string | null
  diagnosticMessage?: string | null
}

/** One limit window of a provider as the backend reports it. Percentages are 0-100; times are RFC 3339 UTC strings. */
export type TokenMonitorLimitWindow = {
  kind: string
  label?: string
  usedPercent?: number
  remainingPercent?: number
  resetsAtUtc?: string
  windowMinutes?: number
  resetDescription?: string
}

export type TokenMonitorLimitProvider = {
  provider: string
  status: string
  planLabel?: string
  windows?: TokenMonitorLimitWindow[]
}

/** Token Monitor snapshot. `totalTokens` is a 64-bit field, so protobuf JSON carries it as a string. */
export type TokenMonitorUsageSnapshot = {
  status: string
  source: string
  failureReason?: string
  dateKey?: string
  totalTokens?: string | number
  costUsd?: number
  readAtUtc?: string
  limits?: {
    updatedAtUtc?: string
    providers?: TokenMonitorLimitProvider[]
  }
}

export interface HagiApi {
  listSessions(input: ListSessionsInput): Promise<PCode_Application_Contracts_Dto_SessionListResponseDto>
  getSession(sessionId: string): Promise<PCode_Models_SessionResponseDto>
  /** Reads one page of a session's messages through the `GetSessionMessages` RPC. */
  getSessionMessages(sessionId: string, options?: SessionMessagesInput): Promise<PCode_Application_Contracts_Dto_MessageListResponseDto>
  createProposalSession(requestBody: CreateProposalSessionBody): Promise<PCode_Models_SessionResponseDto>
  createChatSession(requestBody: CreateChatSessionBody): Promise<PCode_Models_SessionResponseDto>
  /** Creates a session from a HagiTask preset task id or prompt id. The backend validates the structured input. */
  createHagiTaskSession(requestBody: PCode_Web_Controllers_CreateHagiTaskSessionRequest): Promise<PCode_Models_SessionResponseDto>
  /** Lists the creation schema summary of every active HagiTask. */
  listHagiTaskSchemas(): Promise<PCode_Web_Controllers_PresetTaskSchemaSummaryDto[]>
  /** Reads the creation schema of one active HagiTask. Unknown and disabled ids reject with 404. */
  getHagiTaskSchema(presetTaskId: string): Promise<PCode_Web_Controllers_PresetTaskCreationSchemaDto>
  /** Lists every Hero the backend knows, through the `ListHeroes` RPC. Callers filter for the ones a chat can bind. */
  listHeroes(): Promise<PCode_Application_Contracts_Dto_HeroDto[]>
  /** Reads one Hero by id through `GetHero`, with its persisted per-skill states. An unknown id rejects with NotFound. */
  getHero(id: string): Promise<HeroRecordDto>
  /** Creates one Hero through `CreateHero`. The backend validates the equipment ids and the executor type. */
  createHero(body: HeroWriteDto): Promise<HeroRecordDto>
  /** Creates `count` Heroes from one AgentCLI and one model through `BatchCreateHeroes`. */
  batchCreateHeroes(body: BatchCreateHeroesInput): Promise<HeroRecordDto[]>
  /** Replaces the Hero's fields through `UpdateHero`. The caller sends every field it means to keep. */
  updateHero(id: string, body: HeroWriteDto): Promise<HeroRecordDto>
  /** Clones one Hero through `CloneHero` and returns the clone. */
  cloneHero(id: string): Promise<HeroRecordDto>
  /** Deletes one Hero through `DeleteHero`. The backend refuses a built-in or read-only Hero. */
  deleteHero(id: string): Promise<void>
  /** Lists the AgentCLI and model equipment a Hero can be created from, through `GetHeroSystemSettings`. */
  listHeroEquipment(): Promise<HeroEquipmentCatalogDto>
  /** Lists every skill a Hero can choose for, with the global, Hero and effective state of each. Needs a backend with skill training. */
  listHeroSkills(heroId: string): Promise<HeroSkillRowDto[]>
  /** Applies one patch of per-skill state changes to a Hero and returns its skill rows afterwards. Needs a backend with skill training. */
  trainHeroSkills(heroId: string, changes: HeroSkillChangeInput[]): Promise<HeroSkillRowDto[]>
  updateSession(sessionId: string, requestBody: PCode_Web_Controllers_UpdateSessionRequest): Promise<unknown>
  /**
   * Adds user metadata entries to an existing session through the `AddSessionUserMetadata` RPC. Stored entries never change:
   * a key stored with another value is refused (InvalidArgument), a key stored with the same value changes nothing.
   */
  addSessionUserMetadata(sessionId: string, entries: SessionMetadataMap): Promise<PCode_Models_SessionResponseDto>
  deleteSession(sessionId: string, deleteFiles?: boolean): Promise<PCode_Application_Contracts_Dto_SimpleMessageResponseDto>
  sendMessage(sessionId: string, requestBody: PCode_Web_Controllers_PostMessageRequest): Promise<PCode_Application_Contracts_Dto_PostMessageResponseDto>
  /** Hands the content to the session's running task through the `SteerSession` RPC. One call; the outcome is `steered` or `queued`. */
  steerSession(sessionId: string, requestBody: PCode_Application_Contracts_Dto_SessionSteerRequestDto): Promise<PCode_Application_Contracts_Dto_SessionSteerResponseDto>
  /** Optimizes the proposal description and, in the same backend step, the proposal title and name. */
  optimizeProposal(sessionId: string, requestBody: PCode_Web_Controllers_OptimizeProposalRequest): Promise<PCode_Application_Contracts_Dto_ProposalOptimizationBundleResponseDto>
  generateProposal(sessionId: string, requestBody: PCode_Application_Contracts_Dto_GenerateProposalRequestDto): Promise<PCode_Application_Contracts_Dto_SimpleMessageResponseDto>
  executeProposal(sessionId: string, requestBody?: PCode_Application_Contracts_Dto_ExecuteProposalRequestDto): Promise<PCode_Application_Contracts_Dto_SimpleMessageResponseDto>
  archiveProposal(sessionId: string, requestBody?: PCode_Application_Contracts_Dto_ArchiveSessionRequestDto): Promise<PCode_Models_SessionResponseDto>
  completeProposal(sessionId: string): Promise<PCode_Models_SessionResponseDto>
  submitAnnotations(sessionId: string, requestBody: PCode_Application_Contracts_Dto_AnnotationSubmissionDto): Promise<PCode_Application_Contracts_Dto_AnnotationSubmissionResponseDto>
  /**
   * Answers one question of a session's pending prompt through `AnswerSessionQuestion`. One call, no retry: an answer is a
   * state change, and a retried one would be read as already answered.
   */
  answerSessionQuestion(sessionId: string, item: AnswerSessionQuestionItemInput): Promise<AnswerSessionQuestionResultDto>
  /**
   * Answers several questions through `AnswerSessionQuestions`, one entry per question id, in one call. Results come back in
   * request order. One call, no retry.
   */
  answerSessionQuestions(sessionId: string, items: AnswerSessionQuestionItemInput[]): Promise<AnswerSessionQuestionsResultDto>
  listProjects(): Promise<PCode_Application_Contracts_Dto_DataAggregationResponseDto>
  /** Reads the Token Monitor snapshot: today's token use and each provider's limit windows with their reset times. Read-only. */
  getTokenMonitorUsage(): Promise<TokenMonitorUsageSnapshot>
  createProject(requestBody: PCode_Application_Contracts_Dto_CreateProjectDto): Promise<PCode_Application_Contracts_Dto_ProjectDto>
  updateProject(id: string, requestBody: PCode_Application_Contracts_Dto_UpdateProjectDto): Promise<PCode_Application_Contracts_Dto_ProjectDto>
  deleteProject(id: string): Promise<unknown>
  /** Reads the MonoSpecs management document of a project, including local Git state per repository. */
  getMonoSpecsManagement(id: string): Promise<PCode_Application_Contracts_Dto_MonoSpecsManagementDto>
  /** Saves the complete MonoSpecs management document. The backend validates it and returns the normalized document. */
  saveMonoSpecsManagement(id: string, requestBody: PCode_Application_Contracts_Dto_UpdateMonoSpecsManagementRequestDto): Promise<PCode_Application_Contracts_Dto_MonoSpecsManagementDto>
  initializeMonoSpecsManagement(id: string): Promise<PCode_Application_Contracts_Dto_MonoSpecsManagementDto>
  /** Rereads monospecs.yaml on the backend host and refreshes Git state. */
  reloadMonoSpecsManagement(id: string): Promise<PCode_Application_Contracts_Dto_MonoSpecsManagementDto>
  /** Validates the MonoSpecs configuration at a project path. The path is resolved by the caller. */
  validateMonoSpecs(requestBody: PCode_Application_Contracts_Dto_ValidateMonoSpecsRequestDto): Promise<PCode_Application_Contracts_Dto_ValidateMonoSpecsResponseDto>
  /** Clones configured repositories on the backend host. An empty request clones every missing repository. */
  cloneMonoSpecsRepositories(
    id: string,
    requestBody: PCode_Application_Contracts_Dto_MonoSpecsCloneRepositoriesRequestDto,
  ): Promise<PCode_Application_Contracts_Dto_MonoSpecsCloneRepositoriesResponseDto>
  /** Deletes the local checkout of one configured repository on the backend host. Dirty checkouts are refused unless forced. */
  removeMonoSpecsRepositoryCheckout(id: string, path: string, force: boolean): Promise<PCode_Application_Contracts_Dto_MonoSpecsRemoveCheckoutResponseDto>
  listPlans(): Promise<PCode_Web_Controllers_ScheduledPlanResponse[]>
  getPlan(id: string): Promise<PCode_Web_Controllers_ScheduledPlanResponse>
  createPlan(requestBody: PCode_Web_Controllers_ScheduledPlanSaveRequest): Promise<PCode_Web_Controllers_ScheduledPlanResponse>
  updatePlan(id: string, requestBody: PCode_Web_Controllers_ScheduledPlanSaveRequest): Promise<PCode_Web_Controllers_ScheduledPlanResponse>
  deletePlan(id: string): Promise<void>
  /** Creates a session from the plan's stored inputs now and waits for it. */
  runPlan(id: string): Promise<PCode_Models_SessionResponseDto>
  /** Starts the same run in the background; resolves once the backend accepts it, before the session exists. */
  startPlan(id: string): Promise<PCode_Web_Controllers_ScheduledPlanRunAcceptedDto>
  /** Confirms the plan's pending quota-reset trigger. The backend answers 409 when no trigger is waiting. */
  confirmPlanQuotaTrigger(id: string): Promise<PCode_Web_Controllers_ScheduledPlanRunAcceptedDto>
  /** Cancels the plan's pending quota-reset trigger and returns the plan. Succeeds with no effect when nothing is pending. */
  cancelPlanQuotaTrigger(id: string): Promise<PCode_Web_Controllers_ScheduledPlanResponse>
  listVaults(): Promise<PCode_Application_Contracts_Dto_VaultListResponseDto>
  createVault(requestBody: PCode_Application_Contracts_Dto_CreateVaultRequestDto): Promise<PCode_Application_Contracts_Dto_VaultItemDto>
  updateVault(id: string, requestBody: PCode_Application_Contracts_Dto_UpdateVaultRequestDto): Promise<PCode_Application_Contracts_Dto_VaultItemDto>
  deleteVault(id: string, deleteLocalFiles?: boolean): Promise<PCode_Application_Contracts_Dto_DeleteVaultResponseDto>
  listVaultFiles(id: string, path?: string): Promise<PCode_Application_Contracts_Dto_VaultFileListResponseDto>
  previewVaultFile(id: string, path: string): Promise<PCode_Application_Contracts_Dto_VaultFilePreviewResponseDto>
  archiveChat(sessionId: string): Promise<PCode_Application_Contracts_Dto_SimpleMessageResponseDto>
  listLocalSkills(): Promise<LocalSkillInventoryDto>
  /** Turns one built-in skill on or off. A failed result (for example an unknown slug) is returned with `succeeded` false. */
  setBuiltInSkillAvailability(requestBody: PCode_Application_Contracts_Dto_SetBuiltInSkillAvailabilityRequestDto): Promise<PCode_Application_Contracts_Dto_SetBuiltInSkillAvailabilityResultDto>
  /** Turns one Self Evolution Skill on or off by slug. A failed result is returned with `succeeded` false. */
  setSelfEvolutionSkillAvailability(requestBody: SelfEvolutionSkillAvailabilityRequestDto): Promise<SelfEvolutionSkillAvailabilityResultDto>
  /** Takes a free lock or joins the queue. A repeated acquire by the holder changes nothing. */
  /** Read only. The commit identity and trailer block for a repository; `repositoryPath` is the absolute path whose co-author setting applies. */
  resolveCommitIdentity(repositoryPath?: string): Promise<CommitIdentityDto>
  /** One AI call with no tools: turns a `commit plan --json` snapshot into the commits to make. Reads and changes nothing in any repository. `locale` is en-US or zh-CN; empty follows the snapshot's style. */
  generateCommitPlan(snapshotJson: string, locale?: string): Promise<GeneratedCommitPlanDto>
  acquireLock(input: AcquireLockInput): Promise<LockStatusDto>
  /** Reads the owner's lock state; `waitSeconds` long-polls. `signal` cancels the call. */
  getLockStatus(input: LockStatusInput, signal?: AbortSignal): Promise<LockStatusDto>
  /** The heartbeat: refreshes the lease. A backend `FailedPrecondition` means the lock is lost. */
  renewLock(input: RenewLockInput, signal?: AbortSignal): Promise<LockStatusDto>
  releaseLock(input: ReleaseLockInput): Promise<LockReleaseDto>
  /** Emergency take that displaces the holder; only for an explicit user order. */
  requisitionLock(input: RequisitionLockInput): Promise<LockStatusDto>
  listLocks(prefix?: string): Promise<LockSummaryDto[]>

  // ----- Scrum (`hagicode.project.v1.ScrumService`). Writes return their result; a refused rule is thrown. -----

  /** The read-only brief for the caller: the active sprint, the caller's items, the suggested next items and what needs a look. */
  getScrumBrief(actor: ScrumActorInput): Promise<ScrumBriefDto>
  listScrumItems(input?: ScrumItemListInput): Promise<ScrumItemDto[]>
  getScrumItem(itemId: string): Promise<ScrumItemDetailDto>
  /** The items that link to, or are responsible through, the given proposal or session. */
  listScrumItemsByReference(kind: string, id: string): Promise<ScrumReferenceMatchDto[]>
  listScrumInitiatives(includeArchived?: boolean): Promise<ScrumInitiativeDto[]>
  /** The sprint with this id; without an id, the active sprint or else the planning one. The backend answers NotFound when there is none. */
  getScrumSprint(sprintId?: string | null): Promise<ScrumSprintDetailDto>
  listScrumSprints(includeArchived?: boolean): Promise<ScrumSprintDto[]>
  getScrumSettings(): Promise<ScrumSettingsDto>
  listScrumFeed(input: ScrumFeedInput): Promise<ScrumEventDto[]>
  /** Checks the Scrum files and reports what it finds. It never writes. */
  checkScrum(): Promise<ScrumCheckReportDto>

  createScrumInitiative(input: CreateScrumInitiativeInput): Promise<ScrumInitiativeWriteDto>
  updateScrumInitiative(input: UpdateScrumInitiativeInput): Promise<ScrumInitiativeWriteDto>
  setScrumInitiativeStatus(input: SetScrumInitiativeStatusInput): Promise<ScrumInitiativeWriteDto>
  archiveScrumInitiative(input: ScrumInitiativeArchiveInput): Promise<ScrumInitiativeWriteDto>
  unarchiveScrumInitiative(input: ScrumInitiativeArchiveInput): Promise<ScrumInitiativeWriteDto>

  createScrumItem(input: CreateScrumItemInput): Promise<ScrumItemWriteDto>
  updateScrumItem(input: UpdateScrumItemInput): Promise<ScrumItemWriteDto>
  rankScrumItem(input: RankScrumItemInput): Promise<ScrumItemWriteDto>
  setScrumItemStatus(input: SetScrumItemStatusInput): Promise<ScrumItemWriteDto>
  assignScrumItem(input: AssignScrumItemInput): Promise<ScrumItemWriteDto>
  /** Takes the item for the caller. A refused claim (archived, closed or owned) is a result with `succeeded` false. */
  claimScrumItem(input: ClaimScrumItemInput): Promise<ScrumClaimDto>
  closeScrumItem(input: CloseScrumItemInput): Promise<ScrumItemWriteDto>
  reopenScrumItem(input: ReopenScrumItemInput): Promise<ScrumItemWriteDto>
  archiveScrumItem(input: ScrumItemArchiveInput): Promise<ScrumItemWriteDto>
  unarchiveScrumItem(input: ScrumItemArchiveInput): Promise<ScrumItemWriteDto>
  linkScrumItem(input: ScrumItemLinkInput): Promise<ScrumItemWriteDto>
  unlinkScrumItem(input: ScrumItemLinkInput): Promise<ScrumItemWriteDto>
  /** Adopts a proposal that is not in the item system yet, and returns the new item. */
  adoptScrumProposal(input: AdoptScrumProposalInput): Promise<ScrumItemDto>
  /** Creates a proposal or a session for the item and links it as the responsible party. */
  handScrumItemToAgent(input: HandScrumItemToAgentInput): Promise<ScrumHandToAgentWriteDto>

  planScrumSprint(input: PlanScrumSprintInput): Promise<ScrumSprintWriteDto>
  updateScrumSprint(input: UpdateScrumSprintInput): Promise<ScrumSprintWriteDto>
  addScrumSprintItem(input: ScrumSprintItemInput): Promise<ScrumSprintWriteDto>
  unplanScrumSprintItem(input: ScrumSprintItemInput): Promise<ScrumSprintWriteDto>
  startScrumSprint(input: StartScrumSprintInput): Promise<ScrumSprintWriteDto>
  closeScrumSprint(input: ScrumSprintLifecycleInput): Promise<ScrumSprintCloseWriteDto>
  archiveScrumSprint(input: ScrumSprintLifecycleInput): Promise<ScrumSprintWriteDto>
  unarchiveScrumSprint(input: ScrumSprintLifecycleInput): Promise<ScrumSprintWriteDto>

  updateScrumSettings(input: UpdateScrumSettingsInput): Promise<ScrumSettingsWriteDto>
}

// One Connect client per call: the transport is cached per base URL, so the active runtime settings always apply.
const projects = () => createClient(ProjectService, getGrpcTransport())
const vaults = () => createClient(VaultService, getGrpcTransport())
const scheduledPlans = () => createClient(ScheduledPlansService, getGrpcTransport())
const presetTasks = () => createClient(PresetTasksService, getGrpcTransport())
const heroes = () => createClient(HeroService, getGrpcTransport())
const system = () => createClient(SystemService, getGrpcTransport())
const skills = () => createClient(SkillGalleryService, getGrpcTransport())
const statistics = () => createClient(StatisticsService, getGrpcTransport())
const sessions = () => createClient(SessionsService, getGrpcTransport())
const sessionMessaging = () => createClient(SessionMessagingService, getGrpcTransport())
const sessionProposal = () => createClient(SessionProposalService, getGrpcTransport())
const resourceLocks = () => createClient(ResourceLockService, getGrpcTransport())
const gitConfig = () => createClient(GitConfigService, getGrpcTransport())
const scrum = () => createClient(ScrumService, getGrpcTransport())

/** Every RPC answers `{ result }`; this returns that result as the DTO the facade promises. */
async function result<T>(schema: GenMessage<Message>, response: Promise<Message>): Promise<T> {
  return resultOf<T>(schema, await response)
}

/** The fields of `HeroSystemSettingsDto` the equipment lookup reads, in the protobuf JSON names. */
type HeroSystemSettingsRecord = {
  agentClis?: Array<{
    id: string
    name: string
    family: string
    providerType: string
    isEnabled: boolean
    isCliAvailable: boolean
  }> | null
  models?: Array<{
    id: string
    name: string
    agentCliId: string
    source: string
    isReadOnly: boolean
    isEditable: boolean
  }> | null
}

/** The AgentCLI and model templates a Hero can be created from. Lists are empty, not absent, when the backend sends none. */
export function heroEquipmentCatalog(settings: HeroSystemSettingsRecord): HeroEquipmentCatalogDto {
  return {
    agentClis: (settings.agentClis ?? []).map((cli) => ({
      id: cli.id,
      name: cli.name,
      family: cli.family,
      providerType: cli.providerType,
      isEnabled: cli.isEnabled,
      isCliAvailable: cli.isCliAvailable,
    })),
    models: (settings.models ?? []).map((model) => ({
      id: model.id,
      name: model.name,
      agentCliId: model.agentCliId,
      source: model.source,
      isReadOnly: model.isReadOnly,
      isEditable: model.isEditable,
    })),
  }
}

/**
 * Runs one skill call. A backend that predates skill training answers UNIMPLEMENTED; that becomes a message that says so,
 * instead of the generic gRPC text. Every other failure passes through unchanged.
 */
export async function heroSkillCall<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (error) {
    if (error instanceof ConnectError && error.code === Code.Unimplemented) {
      throw new CliOperationFailedError("The backend is too old for hero skill training: it does not provide ListHeroSkills or TrainHeroSkills. Upgrade the backend and try again.")
    }

    throw error
  }
}

/**
 * The facade over the backend's gRPC services (`hagicode.*.v1`, gRPC-Web under `/grpc`). Every method keeps the signature and
 * the DTO type the REST client had, so commands and formatters are unchanged. A failure is a `ConnectError`;
 * `normalizeCliError` maps it to the same exit codes the REST statuses had.
 */
export function createGrpcHagiApi(): HagiApi {
  return {
    listSessions: async (input) =>
      result(
        ListSessionsResponseSchema,
        sessions().listSessions({
          type: input.type,
          activeOnly: input.activeOnly,
          includeArchived: input.includeArchived,
          projectId: input.projectId,
          projectIds: input.projectIds ?? [],
        }),
      ),
    getSession: async (sessionId) => result(GetSessionResponseSchema, sessions().getSession({ sessionId })),
    getSessionMessages: async (sessionId, options = {}) =>
      result(
        GetSessionMessagesResponseSchema,
        sessionMessaging().getSessionMessages({
          sessionId,
          page: options.page,
          pageSize: options.pageSize,
          historyScope: options.historyScope,
          order: options.order,
        }),
      ),
    createProposalSession: async (requestBody) => result(OpenSessionResponseSchema, sessions().openSession({ body: dtoToProto(CreateSessionRequestSchema, requestBody) })),
    createChatSession: async (requestBody) => result(OpenChatSessionResponseSchema, sessions().openChatSession({ body: dtoToProto(CreateChatSessionRequestSchema, requestBody) })),
    createHagiTaskSession: async (requestBody) => result(StartHagiTaskSessionResponseSchema, sessions().startHagiTaskSession({ body: dtoToProto(CreateHagiTaskSessionRequestSchema, requestBody) })),
    listHagiTaskSchemas: async () => result(ListPresetTaskSchemasResponseSchema, presetTasks().listPresetTaskSchemas({})),
    getHagiTaskSchema: async (presetTaskId) => result(GetPresetTaskSchemaResponseSchema, presetTasks().getPresetTaskSchema({ presetTaskId })),
    listHeroes: async () => result(ListHeroesResponseSchema, heroes().listHeroes({})),
    getHero: async (id) => result(GetHeroResponseSchema, heroes().getHero({ id })),
    createHero: async (body) => result(CreateHeroResponseSchema, heroes().createHero({ body: dtoToProto(CreateHeroDtoSchema, body) })),
    batchCreateHeroes: async (body) => result(BatchCreateHeroesResponseSchema, heroes().batchCreateHeroes({ body: dtoToProto(BatchCreateHeroDtoSchema, body) })),
    updateHero: async (id, body) => result(UpdateHeroResponseSchema, heroes().updateHero({ id, body: dtoToProto(UpdateHeroDtoSchema, body) })),
    cloneHero: async (id) => result(CloneHeroResponseSchema, heroes().cloneHero({ id })),
    deleteHero: async (id) => {
      await heroes().deleteHero({ id })
    },
    listHeroEquipment: async () => heroEquipmentCatalog(await result(GetHeroSystemSettingsResponseSchema, system().getHeroSystemSettings({}))),
    listHeroSkills: async (heroId) => heroSkillCall(() => result(ListHeroSkillsResponseSchema, heroes().listHeroSkills({ id: heroId }))),
    trainHeroSkills: async (heroId, changes) =>
      heroSkillCall(() => result(TrainHeroSkillsResponseSchema, heroes().trainHeroSkills({ id: heroId, changes: changes.map((change) => ({ slug: change.slug, state: change.state })) }))),
    updateSession: async (sessionId, requestBody) => result(SaveSessionResponseSchema, sessions().saveSession({ sessionId, body: dtoToProto(UpdateSessionRequestSchema, requestBody) })),
    addSessionUserMetadata: async (sessionId, entries) => result(AddSessionUserMetadataResponseSchema, sessions().addSessionUserMetadata({ sessionId, entries })),
    deleteSession: async (sessionId, deleteFiles) => result(DeleteSessionResponseSchema, sessions().deleteSession({ sessionId, deleteFiles: deleteFiles ?? false })),
    sendMessage: async (sessionId, requestBody) =>
      result(PostSessionMessageResponseSchema, sessionMessaging().postSessionMessage({ sessionId, body: dtoToProto(PostMessageRequestSchema, requestBody) })),
    steerSession: async (sessionId, requestBody) => result(SteerSessionResponseSchema, sessionMessaging().steerSession({ sessionId, body: dtoToProto(SessionSteerRequestDtoSchema, requestBody) })),
    optimizeProposal: async (sessionId, requestBody) =>
      result(OptimizeSessionProposalResponseSchema, sessionProposal().optimizeSessionProposal({ sessionId, body: dtoToProto(OptimizeProposalRequestSchema, requestBody) })),
    generateProposal: async (sessionId, requestBody) =>
      result(GenerateProposalResponseSchema, sessionProposal().generateProposal({ sessionId, body: dtoToProto(GenerateProposalRequestDtoSchema, requestBody) })),
    executeProposal: async (sessionId, requestBody) =>
      result(ExecuteProposalResponseSchema, sessionProposal().executeProposal({ sessionId, body: dtoToProto(ExecuteProposalRequestDtoSchema, requestBody ?? {}) })),
    archiveProposal: async (sessionId, requestBody) =>
      result(ArchiveSessionResponseSchema, sessionProposal().archiveSession({ sessionId, body: dtoToProto(ArchiveSessionRequestDtoSchema, requestBody ?? {}) })),
    completeProposal: async (sessionId) => result(CompleteSessionResponseSchema, sessionProposal().completeSession({ sessionId })),
    submitAnnotations: async (sessionId, requestBody) =>
      result(SubmitSessionAnnotationsResponseSchema, sessionMessaging().submitSessionAnnotations({ sessionId, body: dtoToProto(AnnotationSubmissionDtoSchema, requestBody) })),
    answerSessionQuestion: async (sessionId, item) =>
      result(
        AnswerSessionQuestionResponseSchema,
        sessionMessaging().answerSessionQuestion({
          sessionId,
          messageId: item.messageId,
          questionId: item.questionId,
          answers: item.answers,
        }),
      ),
    answerSessionQuestions: async (sessionId, items) =>
      result(
        AnswerSessionQuestionsResponseSchema,
        sessionMessaging().answerSessionQuestions({
          sessionId,
          items: items.map((item) => ({ messageId: item.messageId, questionId: item.questionId, answers: item.answers })),
        }),
      ),
    listProjects: async () => result(GetAggregatedDataResponseSchema, statistics().getAggregatedData({ forceRefresh: false })),
    getTokenMonitorUsage: async () => result(GetTokenMonitorUsageResponseSchema, statistics().getTokenMonitorUsage({})),
    createProject: async (requestBody) => result(CreateProjectResponseSchema, projects().createProject({ body: dtoToProto(CreateProjectDtoSchema, requestBody) })),
    updateProject: async (id, requestBody) => result(UpdateProjectResponseSchema, projects().updateProject({ id, body: dtoToProto(UpdateProjectDtoSchema, requestBody) })),
    deleteProject: async (id) => {
      await projects().deleteProject({ id })
    },
    getMonoSpecsManagement: async (id) => result(GetMonoSpecsManagementResponseSchema, projects().getMonoSpecsManagement({ projectId: id })),
    saveMonoSpecsManagement: async (id, requestBody) =>
      result(
        UpdateMonoSpecsManagementResponseSchema,
        projects().updateMonoSpecsManagement({
          projectId: id,
          body: dtoToProto(UpdateMonoSpecsManagementRequestDtoSchema, requestBody),
        }),
      ),
    initializeMonoSpecsManagement: async (id) => result(InitializeMonoSpecsResponseSchema, projects().initializeMonoSpecs({ projectId: id })),
    reloadMonoSpecsManagement: async (id) => result(ReloadMonoSpecsResponseSchema, projects().reloadMonoSpecs({ projectId: id })),
    validateMonoSpecs: async (requestBody) => result(ValidateMonoSpecsConfigResponseSchema, projects().validateMonoSpecsConfig({ body: dtoToProto(ValidateMonoSpecsRequestDtoSchema, requestBody) })),
    cloneMonoSpecsRepositories: async (id, requestBody) =>
      result(
        CloneMonoSpecsRepositoriesResponseSchema,
        projects().cloneMonoSpecsRepositories({
          projectId: id,
          body: dtoToProto(MonoSpecsCloneRepositoriesRequestDtoSchema, requestBody),
        }),
      ),
    removeMonoSpecsRepositoryCheckout: async (id, path, force) => result(RemoveMonoSpecsRepositoryCheckoutResponseSchema, projects().removeMonoSpecsRepositoryCheckout({ projectId: id, path, force })),
    listPlans: async () => result(ListScheduledPlansResponseSchema, scheduledPlans().listScheduledPlans({})),
    getPlan: async (id) => result(GetScheduledPlanResponseSchema, scheduledPlans().getScheduledPlan({ id })),
    createPlan: async (requestBody) => result(CreateScheduledPlanResponseSchema, scheduledPlans().createScheduledPlan({ body: dtoToProto(ScheduledPlanSaveRequestSchema, requestBody) })),
    updatePlan: async (id, requestBody) => result(UpdateScheduledPlanResponseSchema, scheduledPlans().updateScheduledPlan({ id, body: dtoToProto(ScheduledPlanSaveRequestSchema, requestBody) })),
    deletePlan: async (id) => {
      await scheduledPlans().deleteScheduledPlan({ id })
    },
    runPlan: async (id) => result(RunScheduledPlanResponseSchema, scheduledPlans().runScheduledPlan({ id })),
    startPlan: async (id) => result(StartScheduledPlanResponseSchema, scheduledPlans().startScheduledPlan({ id })),
    confirmPlanQuotaTrigger: async (id) => result(ConfirmScheduledPlanQuotaTriggerResponseSchema, scheduledPlans().confirmScheduledPlanQuotaTrigger({ id })),
    cancelPlanQuotaTrigger: async (id) => result(CancelScheduledPlanQuotaTriggerResponseSchema, scheduledPlans().cancelScheduledPlanQuotaTrigger({ id })),
    listVaults: async () => result(ListVaultsResponseSchema, vaults().listVaults({})),
    createVault: async (requestBody) => result(CreateVaultResponseSchema, vaults().createVault({ body: dtoToProto(CreateVaultRequestDtoSchema, requestBody) })),
    updateVault: async (id, requestBody) => result(UpdateVaultResponseSchema, vaults().updateVault({ id, body: dtoToProto(UpdateVaultRequestDtoSchema, requestBody) })),
    deleteVault: async (id, deleteLocalFiles) => result(DeleteVaultResponseSchema, vaults().deleteVault({ id, deleteLocalFiles: deleteLocalFiles ?? false })),
    listVaultFiles: async (id, path) => result(GetVaultFilesResponseSchema, vaults().getVaultFiles({ id, path })),
    previewVaultFile: async (id, path) => result(GetVaultFilePreviewResponseSchema, vaults().getVaultFilePreview({ id, path })),
    archiveChat: async (sessionId) => result(ArchiveChatSessionResponseSchema, sessions().archiveChatSession({ sessionId })),
    listLocalSkills: async () => result(GetLocalSkillsResponseSchema, skills().getLocalSkills({})),
    setBuiltInSkillAvailability: async (requestBody) =>
      result(SetBuiltInSkillAvailabilityResponseSchema, skills().setBuiltInSkillAvailability({ body: dtoToProto(SetBuiltInSkillAvailabilityRequestDtoSchema, requestBody) })),
    setSelfEvolutionSkillAvailability: async (requestBody) => {
      const response = await result<SelfEvolutionSkillAvailabilityResultDto>(
        SetSelfEvolutionSkillAvailabilityResponseSchema,
        skills().setSelfEvolutionSkillAvailability({ body: dtoToProto(SetSelfEvolutionSkillAvailabilityRequestDtoSchema, requestBody) }),
      )
      return {
        slug: response.slug,
        enabled: response.enabled,
        succeeded: response.succeeded,
        userMessage: response.userMessage ?? null,
        diagnosticMessage: null,
      }
    },
    acquireLock: async (input) => {
      const response = await resourceLocks().acquireLock({
        lockId: input.lockId,
        ownerId: input.ownerId,
        leaseSeconds: input.leaseSeconds,
        label: input.label,
        sessionId: input.sessionId,
      })
      return mapLockStatus(response.result!)
    },
    getLockStatus: async (input, signal) => {
      const response = await resourceLocks().getLockStatus({ lockId: input.lockId, ownerId: input.ownerId, waitSeconds: input.waitSeconds }, { signal })
      return mapLockStatus(response.result!)
    },
    renewLock: async (input, signal) => {
      const response = await resourceLocks().renewLock(
        {
          lockId: input.lockId,
          ownerId: input.ownerId,
          leaseSeconds: input.leaseSeconds,
          epoch: input.epoch === undefined ? undefined : BigInt(input.epoch),
        },
        { signal },
      )
      return mapLockStatus(response.result!)
    },
    releaseLock: async (input) => {
      const response = await resourceLocks().releaseLock({
        lockId: input.lockId,
        ownerId: input.ownerId,
        epoch: input.epoch === undefined ? undefined : BigInt(input.epoch),
      })
      return {
        lockId: input.lockId,
        ownerId: input.ownerId,
        released: response.released,
        previousStatus: response.previousStatus,
        holderOwnerId: lockText(response.holderOwnerId),
      }
    },
    requisitionLock: async (input) => {
      const response = await resourceLocks().requisitionLock({
        lockId: input.lockId,
        ownerId: input.ownerId,
        reason: input.reason,
        label: input.label,
        sessionId: input.sessionId,
      })
      return mapLockStatus(response.result!)
    },
    resolveCommitIdentity: async (repositoryPath) => {
      const response = await gitConfig().resolveCommitIdentity({ repositoryPath: repositoryPath ?? "" })
      const identity = response.result
      return {
        hasProfile: identity?.hasProfile ?? false,
        profileId: identity?.profileId ?? "",
        name: identity?.name ?? "",
        email: identity?.email ?? "",
        signedOffByEnabled: identity?.signedOffByEnabled ?? false,
        coAuthoredByMode: identity?.coAuthoredByMode ?? "",
        trailerBlock: identity?.trailerBlock ?? "",
      }
    },
    generateCommitPlan: async (snapshotJson, locale) => {
      const response = await gitConfig().generateCommitPlan({ snapshotJson, locale: locale ?? "" })
      return {
        commitsJson: response.result?.commitsJson ?? "",
        inputTokens: Number(response.result?.inputTokens ?? 0n),
        outputTokens: Number(response.result?.outputTokens ?? 0n),
      }
    },
    listLocks: async (prefix) => mapLockList(await resourceLocks().listLocks({ prefix })),

    getScrumBrief: async (actor) => scrumResult(scrum().getScrumBrief({ actor: scrumActorToProto(actor) }), mapScrumBrief),
    listScrumItems: async (input = {}) => {
      const response = await scrum().listScrumItems({
        initiativeId: input.initiativeId ?? undefined,
        status: input.status ?? undefined,
        ...scrumOwnerFilterToProto(input.owner),
        archive: scrumArchiveFilterToProto(input.archive),
      })
      return response.result.map(mapScrumItem)
    },
    getScrumItem: async (itemId) => scrumResult(scrum().getScrumItem({ itemId }), mapScrumItemDetail),
    listScrumItemsByReference: async (kind, id) => {
      const response = await scrum().listScrumItemsByReference({ kind, id })
      return response.result.map(mapScrumReferenceMatch)
    },
    listScrumInitiatives: async (includeArchived = false) => {
      const response = await scrum().listScrumInitiatives({ includeArchived })
      return response.result.map(mapScrumInitiative)
    },
    getScrumSprint: async (sprintId) => scrumResult(scrum().getScrumSprint({ sprintId: sprintId ?? undefined }), mapScrumSprintDetail),
    listScrumSprints: async (includeArchived = false) => {
      const response = await scrum().listScrumSprints({ includeArchived })
      return response.result.map(mapScrumSprint)
    },
    getScrumSettings: async () => scrumResult(scrum().getScrumSettings({}), mapScrumSettings),
    listScrumFeed: async (input) => {
      const response = await scrum().listScrumFeed({
        who: input.who,
        actor: input.actor ? scrumActorToProto(input.actor) : undefined,
        targetKind: input.targetKind ?? undefined,
        targetId: input.targetId ?? undefined,
        limit: scrumFeedLimitToProto(input.limit),
      })
      return response.result.map(mapScrumEvent)
    },
    checkScrum: async () => scrumResult(scrum().checkScrum({}), mapScrumCheckReport),

    createScrumInitiative: async (input) =>
      scrumResult(
        scrum().createScrumInitiative({
          actor: scrumActorToProto(input.actor),
          title: input.title,
          goal: input.goal,
          scopeNote: input.scopeNote,
          acceptance: input.acceptance,
          priority: input.priority,
          reason: input.reason ?? undefined,
        }),
        mapScrumInitiativeWrite,
      ),
    updateScrumInitiative: async (input) =>
      scrumResult(
        scrum().updateScrumInitiative({
          actor: scrumActorToProto(input.actor),
          initiativeId: input.initiativeId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          title: input.title,
          goal: input.goal,
          scopeNote: input.scopeNote,
          acceptance: input.acceptance,
          priority: input.priority,
          reason: input.reason ?? undefined,
        }),
        mapScrumInitiativeWrite,
      ),
    setScrumInitiativeStatus: async (input) =>
      scrumResult(
        scrum().setScrumInitiativeStatus({
          actor: scrumActorToProto(input.actor),
          initiativeId: input.initiativeId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          status: input.status,
          reason: input.reason ?? undefined,
        }),
        mapScrumInitiativeWrite,
      ),
    archiveScrumInitiative: async (input) =>
      scrumResult(
        scrum().archiveScrumInitiative({
          actor: scrumActorToProto(input.actor),
          initiativeId: input.initiativeId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          reason: input.reason ?? undefined,
        }),
        mapScrumInitiativeWrite,
      ),
    unarchiveScrumInitiative: async (input) =>
      scrumResult(
        scrum().unarchiveScrumInitiative({
          actor: scrumActorToProto(input.actor),
          initiativeId: input.initiativeId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          reason: input.reason ?? undefined,
        }),
        mapScrumInitiativeWrite,
      ),

    createScrumItem: async (input) =>
      scrumResult(
        scrum().createScrumItem({
          actor: scrumActorToProto(input.actor),
          type: input.type,
          title: input.title,
          description: input.description,
          initiativeId: input.initiativeId ?? undefined,
          status: input.status ?? undefined,
          repos: input.repos,
          acceptance: input.acceptance,
          severity: input.severity ?? undefined,
          sourceKind: input.sourceKind ?? undefined,
          sourceReference: input.sourceReference ?? undefined,
          foundIn: scrumRefInputToProto(input.foundIn),
          reason: input.reason ?? undefined,
        }),
        mapScrumItemWrite,
      ),
    updateScrumItem: async (input) =>
      scrumResult(
        scrum().updateScrumItem({
          actor: scrumActorToProto(input.actor),
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          title: input.title,
          description: input.description,
          ...scrumItemAcceptanceToProto(input.acceptance),
          ...scrumItemReposToProto(input.repos),
          ...scrumSeverityToProto(input.severity),
          initiativeId: input.initiativeId,
          unsetInitiative: input.unsetInitiative ?? false,
          reason: input.reason ?? undefined,
        }),
        mapScrumItemWrite,
      ),
    rankScrumItem: async (input) =>
      scrumResult(
        scrum().rankScrumItem({
          actor: scrumActorToProto(input.actor),
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          top: input.top,
          beforeItemId: input.beforeItemId ?? undefined,
          reason: input.reason ?? undefined,
        }),
        mapScrumItemWrite,
      ),
    setScrumItemStatus: async (input) =>
      scrumResult(
        scrum().setScrumItemStatus({
          actor: scrumActorToProto(input.actor),
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          status: input.status,
          reason: input.reason ?? undefined,
        }),
        mapScrumItemWrite,
      ),
    assignScrumItem: async (input) =>
      scrumResult(
        scrum().assignScrumItem({
          actor: scrumActorToProto(input.actor),
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          responsible: input.responsible ? scrumResponsibleToProto(input.responsible) : undefined,
          reason: input.reason ?? undefined,
        }),
        mapScrumItemWrite,
      ),
    claimScrumItem: async (input) => scrumResult(scrum().claimScrumItem({ actor: scrumActorToProto(input.actor), itemId: input.itemId }), mapScrumClaim),
    closeScrumItem: async (input) =>
      scrumResult(
        scrum().closeScrumItem({
          actor: scrumActorToProto(input.actor),
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          outcome: input.outcome,
          note: input.note ?? "",
          reason: input.reason ?? undefined,
        }),
        mapScrumItemWrite,
      ),
    reopenScrumItem: async (input) =>
      scrumResult(
        scrum().reopenScrumItem({
          actor: scrumActorToProto(input.actor),
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          targetStatus: input.targetStatus ?? undefined,
          reason: input.reason ?? undefined,
        }),
        mapScrumItemWrite,
      ),
    archiveScrumItem: async (input) =>
      scrumResult(
        scrum().archiveScrumItem({
          actor: scrumActorToProto(input.actor),
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          reason: input.reason ?? undefined,
        }),
        mapScrumItemWrite,
      ),
    unarchiveScrumItem: async (input) =>
      scrumResult(
        scrum().unarchiveScrumItem({
          actor: scrumActorToProto(input.actor),
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          reason: input.reason ?? undefined,
        }),
        mapScrumItemWrite,
      ),
    linkScrumItem: async (input) =>
      scrumResult(
        scrum().linkScrumItem({
          actor: scrumActorToProto(input.actor),
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          kind: input.kind,
          id: input.id,
          reason: input.reason ?? undefined,
        }),
        mapScrumItemWrite,
      ),
    unlinkScrumItem: async (input) =>
      scrumResult(
        scrum().unlinkScrumItem({
          actor: scrumActorToProto(input.actor),
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          kind: input.kind,
          id: input.id,
          reason: input.reason ?? undefined,
        }),
        mapScrumItemWrite,
      ),
    adoptScrumProposal: async (input) =>
      scrumResult(
        scrum().adoptScrumProposal({
          actor: scrumActorToProto(input.actor),
          proposalId: input.proposalId,
          initiativeId: input.initiativeId ?? undefined,
          reason: input.reason ?? undefined,
        }),
        mapScrumItem,
      ),
    handScrumItemToAgent: async (input) =>
      scrumResult(
        scrum().handScrumItemToAgent({
          actor: scrumActorToProto(input.actor),
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          target: input.target,
          projectId: input.projectId,
          reason: input.reason ?? undefined,
        }),
        mapScrumHandToAgentWrite,
      ),

    planScrumSprint: async (input) =>
      scrumResult(
        scrum().planScrumSprint({
          actor: scrumActorToProto(input.actor),
          goal: input.goal ?? undefined,
          start: input.start ?? undefined,
          end: input.end ?? undefined,
          reason: input.reason ?? undefined,
        }),
        mapScrumSprintWrite,
      ),
    updateScrumSprint: async (input) =>
      scrumResult(
        scrum().updateScrumSprint({
          actor: scrumActorToProto(input.actor),
          sprintId: input.sprintId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          goal: input.goal,
          start: input.start,
          end: input.end,
          ...scrumWipLimitToProto(input.wipLimit),
          reason: input.reason ?? undefined,
        }),
        mapScrumSprintWrite,
      ),
    addScrumSprintItem: async (input) =>
      scrumResult(
        scrum().addScrumSprintItem({
          actor: scrumActorToProto(input.actor),
          sprintId: input.sprintId,
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          reason: input.reason ?? undefined,
        }),
        mapScrumSprintWrite,
      ),
    unplanScrumSprintItem: async (input) =>
      scrumResult(
        scrum().unplanScrumSprintItem({
          actor: scrumActorToProto(input.actor),
          sprintId: input.sprintId,
          itemId: input.itemId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          reason: input.reason ?? undefined,
        }),
        mapScrumSprintWrite,
      ),
    startScrumSprint: async (input) =>
      scrumResult(
        scrum().startScrumSprint({
          actor: scrumActorToProto(input.actor),
          sprintId: input.sprintId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          start: input.start ?? undefined,
          end: input.end ?? undefined,
          goal: input.goal ?? undefined,
          reason: input.reason ?? undefined,
        }),
        mapScrumSprintWrite,
      ),
    closeScrumSprint: async (input) =>
      scrumResult(
        scrum().closeScrumSprint({
          actor: scrumActorToProto(input.actor),
          sprintId: input.sprintId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          reason: input.reason ?? undefined,
        }),
        mapScrumSprintCloseWrite,
      ),
    archiveScrumSprint: async (input) =>
      scrumResult(
        scrum().archiveScrumSprint({
          actor: scrumActorToProto(input.actor),
          sprintId: input.sprintId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          reason: input.reason ?? undefined,
        }),
        mapScrumSprintWrite,
      ),
    unarchiveScrumSprint: async (input) =>
      scrumResult(
        scrum().unarchiveScrumSprint({
          actor: scrumActorToProto(input.actor),
          sprintId: input.sprintId,
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          reason: input.reason ?? undefined,
        }),
        mapScrumSprintWrite,
      ),

    updateScrumSettings: async (input) =>
      scrumResult(
        scrum().updateScrumSettings({
          actor: scrumActorToProto(input.actor),
          expectedRevision: scrumRevisionToProto(input.expectedRevision),
          sprintLengthDays: input.sprintLengthDays,
          defaultDefinitionOfDone: input.defaultDefinitionOfDone,
          reason: input.reason ?? undefined,
        }),
        mapScrumSettingsWrite,
      ),
  }
}
