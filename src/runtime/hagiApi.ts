import { Code, ConnectError, createClient } from "@connectrpc/connect"
import type {
  CadenceBindingView,
  CadenceDeciderFireInput,
  CadenceDeciderFireResult,
  CadenceFiringActionResult,
  CadenceFiringPage,
  CadenceTaskDefinition,
  CadenceTaskDefinitionList,
  CadenceTaskDefinitionRunResult,
  CadenceTaskDefinitionSaveResult,
  CadenceTrigger,
  CadenceTriggerFireResult,
  CadenceTriggerList,
  ListCadenceFiringsInput,
} from "./cadenceTypes"
import type {
  CreateLoopBody,
  LoopDetail,
  LoopRoundPage,
  LoopSummary,
  LoopTemplateList,
  UpdateLoopLedgerBody,
  UpdateLoopSettingsBody,
} from "./loopTypes"
import type {
  ListQuotaRecordsInput,
  PreviewQuotaCommandBody,
  QuotaAgentPolicy,
  QuotaCommandPreview,
  QuotaCommandTemplate,
  QuotaDispatchRecord,
  QuotaResourceWait,
  UpdateQuotaAgentPolicyBody,
} from "./quotaTypes"
import type { QuotaCommandResult, QuotaOverview, QuotaSessionRow, SendQuotaCommandBody, UpdateQuotaSessionPoliciesBody } from "./quotaTypes"
import type {
  EmitSignalResult,
  ReportCommitResult,
  AnnounceRestartBody,
  AnnounceRestartResult,
  SessionEventDelivery,
  SessionEventSubscribeResult,
  SessionEventSubscription,
  SessionEventType,
  SubscribeSessionEventBody,
} from "./sessionEventTypes"
import type { ReleaseNotes, RepositorySelectionEntry } from "./systemTypes"
import type * as Data from "./dataTypes"
import {
  AppendRecordResponseSchema,
  AppendRecordsResponseSchema,
  DeleteRowsResponseSchema,
  GetRowsResponseSchema,
  HasRecordsResponseSchema,
  UpsertRowsResponseSchema,
  CountRecordsResponseSchema,
  DataVaultService,
  DeleteRowResponseSchema,
  GetRowResponseSchema,
  GetStateResponseSchema,
  HasRecordResponseSchema,
  ListDatasetsResponseSchema,
  ListRowHistoryResponseSchema,
  ListStateHistoryResponseSchema,
  QueryRecordsResponseSchema,
  QueryRowsResponseSchema,
  SetStateResponseSchema,
  UpsertRowResponseSchema,
} from "../generated/grpc/hagicode/project/v1/data_vault_pb"
import type { Message } from "@bufbuild/protobuf"
import { ActivityLedgerService, ListActivitiesResponseSchema } from "../generated/grpc/hagicode/platform/v1/activity_pb"
import { timestampDate, timestampFromDate, type Timestamp } from "@bufbuild/protobuf/wkt"
import type { GenMessage } from "@bufbuild/protobuf/codegenv2"
import {
  CloneMonoSpecsRepositoriesResponseSchema,
  CreateDemoProjectResponseSchema,
  CreateProjectDtoSchema,
  CreateProjectResponseSchema,
  CreateProjectsResponseSchema,
  UpdateProjectsResponseSchema,
  DeleteProjectsResponseSchema,
  GetMonoSpecsManagementResponseSchema,
  GetProjectRepositoryResponseSchema,
  GetProjectGitWatchStatusResponseSchema,
  GetProjectStandardWordsManagementResponseSchema,
  GetProjectStandardWordsResponseSchema,
  GetProjectVaultsResponseSchema,
  InitializeMonoSpecsResponseSchema,
  MonoSpecsCloneRepositoriesRequestDtoSchema,
  ProjectService,
  ReloadMonoSpecsResponseSchema,
  RemoveMonoSpecsRepositoryCheckoutResponseSchema,
  SaveProjectStandardWordsManagementRequestDtoSchema,
  SaveProjectStandardWordsManagementResponseSchema,
  ScanGitReposRequestDtoSchema,
  ScanGitRepositoriesResponseSchema,
  UpdateMonoSpecsManagementRequestDtoSchema,
  UpdateMonoSpecsManagementResponseSchema,
  UpdateProjectDtoSchema,
  UpdateProjectRepositoryManifestDtoSchema,
  UpdateProjectRepositoryManifestResponseSchema,
  UpdateProjectResponseSchema,
  ValidateMonoSpecsConfigResponseSchema,
  ValidateMonoSpecsRequestDtoSchema,
  ValidateProjectBranchResponseSchema,
  ValidateProjectPathResponseSchema,
} from "../generated/grpc/hagicode/project/v1/project_pb"
import {
  CreateVaultRequestDtoSchema,
  CreateVaultResponseSchema,
  CreateVaultsResponseSchema,
  UpdateVaultsResponseSchema,
  DeleteVaultsResponseSchema,
  DeleteVaultResponseSchema,
  GetVaultFilePreviewResponseSchema,
  GetVaultFilesResponseSchema,
  ListVaultsResponseSchema,
  UpdateVaultRequestDtoSchema,
  UpdateVaultResponseSchema,
  VaultService,
} from "../generated/grpc/hagicode/project/v1/vault_pb"
import {
  CheckPresetTaskRequirementsResponseSchema,
  GetPresetTaskCatalogResponseSchema,
  GetPresetTaskSchemaResponseSchema,
  ListPresetTaskSchemasResponseSchema,
  PresetTasksService,
} from "../generated/grpc/hagicode/community/v1/preset_tasks_pb"
import {
  AddUserSkillBaseRequestDtoSchema,
  AddUserSkillBaseResponseSchema,
  CreateSkillKitRequestDtoSchema,
  CreateSkillKitResponseSchema,
  DeleteSkillKitFileResponseSchema,
  GetSkillKitFileResponseSchema,
  PutSkillKitFileRequestDtoSchema,
  PutSkillKitFileResponseSchema,
  GetBuiltInSkillDetailResponseSchema,
  GetLocalSkillsResponseSchema,
  GetEvolutionSettingsResponseSchema,
  ListSkillKitSkillsResponseSchema,
  ListSkillKitsResponseSchema,
  ListUserSkillBasesResponseSchema,
  RemoveUserSkillBaseResponseSchema,
  RenameSkillKitRequestDtoSchema,
  RenameSkillKitResponseSchema,
  RescanUserSkillBaseResponseSchema,
    SetBuiltInSkillAvailabilityRequestDtoSchema,
  SetBuiltInSkillAvailabilityResponseSchema,
  SetSelfEvolutionSkillAvailabilityRequestDtoSchema,
  SetSelfEvolutionSkillAvailabilityResponseSchema,
  SetSkillKitBaseSkillsRequestDtoSchema,
  SetSkillAvailabilitiesResponseSchema, SetUserSkillsEnabledResponseSchema, AddUserSkillBasesResponseSchema, RemoveUserSkillBasesResponseSchema, RescanUserSkillBasesResponseSchema, SetUserSkillBasesExcludedFoldersResponseSchema, SetUserSkillBasesRoutingRulesResponseSchema, CreateSkillKitsResponseSchema, RenameSkillKitsResponseSchema, DeleteSkillKitsResponseSchema, SetSkillKitsBaseSkillsResponseSchema, SetSkillKitsLoadForEveryHeroResponseSchema, PutSkillKitFilesResponseSchema, DeleteSkillKitFilesResponseSchema, SetSkillKitBaseSkillsResponseSchema,
  SetEvolutionSettingsResponseSchema,
  SetUserSkillBaseExcludedFoldersRequestDtoSchema,
  SetUserSkillBaseExcludedFoldersResponseSchema,
  SetUserSkillBaseRoutingRulesRequestDtoSchema,
  SetUserSkillBaseRoutingRulesResponseSchema,
  SetUserSkillEnabledRequestDtoSchema,
  SetUserSkillEnabledResponseSchema,
  SetSkillKitLoadsForEveryHeroRequestDtoSchema,
  SetSkillKitLoadsForEveryHeroResponseSchema,
  SkillGalleryService,
  EvolutionSettingsDtoSchema,
} from "../generated/grpc/hagicode/community/v1/skill_gallery_pb"
import {
  DeletePromptResponseSchema,
  GetProjectTextFilesResponseSchema,
  GetPromptLibraryResponseSchema,
  ProjectPromptService,
  ReplaceProjectPromptCollectionsRequestDtoSchema,
  SaveProjectPromptRequestDtoSchema,
  SavePromptCollectionsResponseSchema,
  SavePromptResponseSchema,
  SavePromptsResponseSchema,
  DeletePromptsResponseSchema,
  SyncPromptLibraryResponseSchema,
} from "../generated/grpc/hagicode/project/v1/project_prompt_pb"
import {
  ListPromptsResponseSchema,
  PromptImageRefreshRequestSchema,
  PromptsService,
  RefreshPromptImagesResponseSchema,
} from "../generated/grpc/hagicode/project/v1/prompts_pb"
import { GetPathReferenceCandidatesResponseSchema, PathReferenceService } from "../generated/grpc/hagicode/project/v1/path_reference_pb"
import { GetSagaFileResponseSchema, GetSagaSummaryResponseSchema, SagaFileKind, SagaService } from "../generated/grpc/hagicode/project/v1/saga_pb"
import { ListSagasResponseSchema, SagaOverviewService } from "../generated/grpc/hagicode/project/v1/saga_overview_pb"
import {
  CommunityPresetEnabledRequestDtoSchema,
  CommunityPresetInstallRequestDtoSchema,
  CommunityPresetsService,
  InstallCommunityPresetResponseSchema,
  ListCommunityPresetsResponseSchema,
  SetCommunityPresetEnabledResponseSchema,
  UninstallCommunityPresetResponseSchema,
  SetCommunityPresetsEnabledResponseSchema,
  UninstallCommunityPresetsResponseSchema,
} from "../generated/grpc/hagicode/community/v1/community_presets_pb"
import {
  AddHagiTaskSourceRequestDtoSchema,
  AddHagiTaskSourceResponseSchema,
  AddHagiTaskSourcesResponseSchema,
  SetHagiTaskSourcesEnabledResponseSchema,
  RemoveHagiTaskSourcesResponseSchema,
  HagiTaskSourceEnabledRequestDtoSchema,
  HagiTaskSourceOrderRequestDtoSchema,
  HagiTaskSourcesService,
  ListHagiTaskSourcesResponseSchema,
  RefreshHagiTaskSourcesResponseSchema,
  RemoveHagiTaskSourceResponseSchema,
  SetHagiTaskSourceEnabledResponseSchema,
  UpdateHagiTaskSourceOrderResponseSchema,
} from "../generated/grpc/hagicode/community/v1/hagitask_sources_pb"
import {
  GetCommunityGalleryDetailResponseSchema,
  GetCommunityGalleryIndexResponseSchema,
  HagiTaskCommunityGalleryService,
  InstallCommunityGalleryTaskResponseSchema,
  UpgradeCommunityGalleryTaskResponseSchema,
} from "../generated/grpc/hagicode/community/v1/hagitask_gallery_pb"
import {
  GetAgentTemplateDetailResponseSchema,
  GetAgentTemplateManifestResponseSchema,
  GetAgentTemplateTypeIndexResponseSchema,
  GetCharacterTemplateDetailResponseSchema,
  GetCharacterTemplateManifestResponseSchema,
  TemplatesService,
} from "../generated/grpc/hagicode/config/v1/templates_pb"
import {
  CreateFavoriteRequestDtoSchema,
  CreateFavoriteResponseSchema,
  CreateFavoritesResponseSchema,
  UpdateFavoritesResponseSchema,
  DeleteFavoritesResponseSchema,
  FavoritesService,
  GetFavoriteResponseSchema,
  ListFavoritesResponseSchema,
  UpdateFavoriteRequestDtoSchema,
  UpdateFavoriteResponseSchema,
} from "../generated/grpc/hagicode/config/v1/favorites_pb"
import {
  FrontendConfigService,
  GetFrontendConfigResponseSchema,
  ResetNotificationSettingsResponseSchema,
  UpdateFrontendConfigRequestDtoSchema,
  UpdateFrontendConfigResponseSchema,
} from "../generated/grpc/hagicode/config/v1/frontend_config_pb"
import {
  GetStandardPhrasesResponseSchema,
  StandardPhraseConfigurationDtoSchema,
  StandardPhraseService,
  UpdateStandardPhrasesResponseSchema,
} from "../generated/grpc/hagicode/config/v1/standard_phrase_pb"
import {
  ExecuteQuickActionResponseSchema,
  GetQuickActionConfigsResponseSchema,
  QuickActionCommandDtoSchema,
  QuickActionsService,
} from "../generated/grpc/hagicode/config/v1/quick_actions_pb"
import {
  ActivateSaveRequestDtoSchema,
  ActivateSaveResponseSchema,
  AppManagementService,
  CleanArchivedSessionsResponseSchema,
  DeleteImageStorageFileResponseSchema,
  DeleteImageStorageFilesResponseSchema,
  DeleteMessageDatabaseFileResponseSchema,
  GetDatabaseInfoResponseSchema,
  GetImageStorageFileDetailResponseSchema,
  GetImageStorageFilesResponseSchema,
  GetImageStorageOverviewResponseSchema,
  GetMessageDatabaseFileDetailResponseSchema,
  GetMessageDatabaseFilesResponseSchema,
  GetMessageDatabaseOverviewResponseSchema,
  GetSaveCatalogResponseSchema,
  ImageStorageFileQueryRequestDtoSchema,
  MessageDatabaseFileQueryRequestDtoSchema,
  ResetSystemResponseSchema,
  SystemResetRequestDtoSchema,
  ValidateMessageDatabaseFileResponseSchema,
} from "../generated/grpc/hagicode/config/v1/app_management_pb"
import {
  DocsPresetsService,
  GetDocsPresetIndexResponseSchema,
  GetDocsProviderPresetResponseSchema,
} from "../generated/grpc/hagicode/community/v1/docs_presets_pb"
import {
  SkillInstallStreamService,
  StreamInstallSkillResponseSchema,
} from "../generated/grpc/hagicode/community/v1/skill_install_stream_pb"
import { ChatProfileService, GetChatProfileResponseSchema } from "../generated/grpc/hagicode/config/v1/chat_profile_pb"
import {
  DeleteImageResponseSchema,
  GetImageInfoResponseSchema,
  GetSessionImagesResponseSchema,
  ImagesService,
} from "../generated/grpc/hagicode/config/v1/images_pb"
import { GetVoiceReminderCatalogResponseSchema, NotificationService } from "../generated/grpc/hagicode/platform/v1/notification_pb"
import {
  HagiInputMessageRequestDtoSchema,
  HagiInputService,
  PersistHagiInputResponseSchema,
} from "../generated/grpc/hagicode/project/v1/hagi_input_pb"
import {
  AchievementEventRequestDtoSchema,
  GetDailyAchievementsResponseSchema,
  GetGlobalAchievementsResponseSchema,
  GetUserPointsResponseSchema,
  HeroAchievementsService,
  IngestAchievementEventResponseSchema,
} from "../generated/grpc/hagicode/hero/v1/achievements_pb"
import {
  ActivateConcurrencyOverclockResponseSchema,
  DiagnosticsService,
  GetConcurrencyLimitResponseSchema,
  GetConcurrencyStatusResponseSchema,
  GetDlcDebugStateResponseSchema,
  GetGlobalCountersResponseSchema,
  UpdateDlcDebugStateRequestDtoSchema,
  UpdateDlcDebugStateResponseSchema,
} from "../generated/grpc/hagicode/platform/v1/diagnostics_pb"
import { GetServerTimeResponseSchema, TimeService } from "../generated/grpc/hagicode/platform/v1/time_pb"
import {
  GetAggregatedDataResponseSchema,
  GetHeroBattleReportResponseSchema,
  GetHistoricalTimelineRequestSchema,
  GetHistoricalTimelineResponseSchema,
  GetHistoricalTimelineSamplesResponseSchema,
  GetTokenMonitorHistoryRequestSchema,
  GetTokenMonitorHistoryResponseSchema,
  GetTokenMonitorHourlyUsageRequestSchema,
  GetTokenMonitorHourlyUsageResponseSchema,
  GetTokenMonitorTimeOfDayRatesResponseSchema,
  GetTokenMonitorUsageResponseSchema,
  StatisticsService,
} from "../generated/grpc/hagicode/platform/v1/statistics_pb"
import {
  AnnotationSubmissionDtoSchema,
  AnswerSessionQuestionResponseSchema,
  AnswerSessionQuestionsResponseSchema,
  CancelPendingMessageResponseSchema,
  CancelScheduledMessageResponseSchema,
  CancelPendingMessagesResponseSchema,
  CancelScheduledMessagesResponseSchema,
  CancelSessionResponseSchema,
  PauseSessionResponseSchema,
  GetSessionContinuationResponseSchema,
  GetSessionMessagesResponseSchema,
  GetSessionProcessingStatusResponseSchema,
  PostMessageRequestSchema,
  PostSessionMessageResponseSchema,
  QueuedMessageSteerRequestDtoSchema,
  SessionMessagingService,
  SessionSteerRequestDtoSchema,
  SteerQueuedMessageResponseSchema,
  SteerSessionResponseSchema,
  SubmitSessionAnnotationsResponseSchema,
} from "../generated/grpc/hagicode/session/v1/session_messaging_pb"
import {
  ExportSessionTelemetryResponseSchema,
  GetSessionTelemetryResponseSchema,
  ListSessionTelemetryResponseSchema,
  SessionTelemetryEndStatus,
  SessionTelemetryService,
} from "../generated/grpc/hagicode/session/v1/session_telemetry_pb"
import {
  GetSessionProcessTreeResponseSchema,
  SessionProcessTreeService,
  TerminateSessionProcessRequestSchema,
  TerminateSessionProcessResponseSchema,
} from "../generated/grpc/hagicode/session/v1/session_process_tree_pb"
import {
  CorrectProposalNameRequestDtoSchema,
  CorrectProposalNameResponseSchema,
  GetSessionChangedFilesResponseSchema,
  GetSessionFileDiffResponseSchema,
  OpenSessionLocalPathResponseSchema,
  GetSessionOpenSpecFileResponseSchema,
  SessionWorkspaceService,
  UpdateCessionIdResponseSchema,
} from "../generated/grpc/hagicode/session/v1/session_workspace_pb"
import {
  ArchiveSessionRequestDtoSchema,
  ArchiveSessionResponseSchema,
  CompleteSessionResponseSchema,
  CountUnlinkedOpenSpecChangesResponseSchema,
  ExecuteProposalRequestDtoSchema,
  ExecuteProposalResponseSchema,
  GenerateProposalRequestDtoSchema,
  GenerateProposalResponseSchema,
  GetUnlinkedOpenSpecChangeFileResponseSchema,
  ImportOpenSpecChangesResponseSchema,
  ListUnlinkedOpenSpecChangesResponseSchema,
  OptimizeProposalRequestSchema,
  OptimizeSessionProposalResponseSchema,
  SessionProposalService,
  ValidateSessionArchiveResponseSchema,
  ValidateSessionExecuteResponseSchema,
  ValidateSessionStartResponseSchema,
} from "../generated/grpc/hagicode/session/v1/session_proposal_pb"
import {
  AddSessionUserMetadataResponseSchema,
  ArchiveChatSessionResponseSchema,
  ArchiveChatSessionsResponseSchema,
  DeleteSessionsResponseSchema,
  MarkSessionsReadResponseSchema,
  SetSessionPortraitVisibilitiesResponseSchema,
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
  SwitchStoppedAgentResponseSchema,
  SwitchStoppedSessionAgentRequestSchema,
  UpdateSessionRequestSchema,
  ListUnreadSessionsResponseSchema,
  SetSessionPortraitVisibilityResponseSchema,
} from "../generated/grpc/hagicode/session/v1/sessions_pb"
import {
  GetGitConfigResponseSchema,
  GitConfigService,
  GitConfigUpdateRequestDtoSchema,
  UpdateGitConfigResponseSchema,
} from "../generated/grpc/hagicode/project/v1/git_config_pb"
import {
  CommitGitResponseSchema,
  GetGitBranchResponseSchema,
  GetGitChangedFilesResponseSchema,
  GetGitStatusResponseSchema,
  GetRecentChangedRemotesResponseSchema,
  GitBatchOperationRequestDtoSchema,
  GitService,
  PullGitBatchResponseSchema,
  PullGitResponseSchema,
  PushGitBatchResponseSchema,
  PushGitResponseSchema,
  RebaseGitBatchResponseSchema,
  RebaseGitResponseSchema,
  StageAllGitFilesResponseSchema,
  StageGitFileResponseSchema,
  UnstageAllGitFilesResponseSchema,
  UnstageGitFileResponseSchema,
} from "../generated/grpc/hagicode/project/v1/git_pb"
import { ListOpenSpecChangesResponseSchema, OpenSpecService } from "../generated/grpc/hagicode/project/v1/openspec_pb"
import {
  GetOpenSpecChangeFilesResponseSchema,
  GetOpenSpecDocumentResponseSchema,
  GetOpenSpecOverviewResponseSchema,
  ListOpenSpecChangeHistoryResponseSchema,
  ListOpenSpecSpecsResponseSchema,
  OpenSpecChangeStatusFilter,
  OpenSpecDocumentScope,
  OpenSpecHistoryService,
} from "../generated/grpc/hagicode/project/v1/openspec_history_pb"
import {
  ConvertSessionToLoopResponseSchema,
  CreateLoopRequestDtoSchema,
  CreateLoopResponseSchema,
  GetLoopResponseSchema,
  ListLoopRoundsResponseSchema,
  ListLoopsResponseSchema,
  ArchiveLoopResponseSchema,
  LoopService,
  PauseAllLoopsResponseSchema,
  ResolveLoopDecisionResponseSchema,
  CreateLoopsResponseSchema,
  SetLoopsEnabledResponseSchema,
  RunLoopsNowResponseSchema,
  WakeLoopsResponseSchema,
  SleepLoopsResponseSchema,
  ArchiveLoopsResponseSchema,
  ResolveLoopDecisionsResponseSchema,
  RunLoopNowResponseSchema,
  SetLoopEnabledResponseSchema,
  SetLoopNextRoundNoteResponseSchema,
  StopLoopNowResponseSchema,
  SleepLoopResponseSchema,
  WakeLoopResponseSchema,
  UpdateLoopLedgerRequestDtoSchema,
  UpdateLoopLedgerResponseSchema,
  UpdateLoopSettingsRequestDtoSchema,
  UpdateLoopSettingsResponseSchema,
  ListLoopTemplatesResponseSchema,
} from "../generated/grpc/hagicode/loop/v1/loop_pb"
import {
  GetRepositorySelectionHistoryResponseSchema,
  ImportRepositorySelectionsRequestSchema,
  ImportRepositorySelectionsResponseSchema,
  RecordRepositorySelectionsResponseSchema,
  RepositorySelectionService,
} from "../generated/grpc/hagicode/config/v1/repository_selection_pb"
import type { HeroPortrait, PlanningDirection, UnreadSession } from "./portraitTypes"
import { GetReleaseNotesResponseSchema, ReleaseNotesService } from "../generated/grpc/hagicode/releasenotes/v1/release_notes_pb"
import { ListScheduleResponseSchema, ScheduleService } from "../generated/grpc/hagicode/cadence/v1/schedule_pb"
import {
  GetMagpieCatalogResponseSchema,
  GetMagpieConfigurationResponseSchema,
  GetMagpieStatusResponseSchema,
  MagpieService,
  RefreshMagpieCatalogResponseSchema,
  RefreshMagpieModelCatalogDtoSchema,
  SaveMagpieConfigurationResponseSchema,
  SaveMagpieServiceConfigurationDtoSchema,
  TestMagpieConnectionResponseSchema,
} from "../generated/grpc/hagicode/config/v1/magpie_pb"
import {
  GetPlanningDirectionDefaultsResponseSchema,
  ListPlanningDirectionsResponseSchema,
  PlanningDirectionDefaultsService,
  ProposalPlanningDirectionDefaultsDtoSchema,
  UpdatePlanningDirectionDefaultsResponseSchema,
} from "../generated/grpc/hagicode/config/v1/planning_direction_defaults_pb"
import { AgentCliMetadataService, GetAgentCliMetadataResponseSchema } from "../generated/grpc/hagicode/agentcli/v1/agent_cli_metadata_pb"
import {
  DeleteCommandTemplateResponseSchema,
  ListCommandTemplatesResponseSchema,
  ListDispatchRecordsResponseSchema,
  ListResourceWaitsResponseSchema,
  PreviewCommandResponseSchema,
  QuotaCommandTemplateDtoSchema,
  SaveCommandTemplateResponseSchema,
  UpdateAgentPolicyDtoSchema,
  UpdateAgentPolicyResponseSchema,
  EndCommandsDtoSchema,
  EndCommandsResponseSchema,
  GetDispatchOverviewResponseSchema,
  QuotaCommandRequestDtoSchema,
  QuotaDispatchService,
  SendCommandResponseSchema,
  UpdateSessionPoliciesDtoSchema,
  UpdateSessionPoliciesResponseSchema,
} from "../generated/grpc/hagicode/coordination/v1/quota_dispatch_pb"
import {
  EmitSignalDtoSchema,
  EmitSignalResponseSchema,
  GetDeliveryResponseSchema,
  ListEventTypesResponseSchema,
  ListSubscriptionsResponseSchema,
  AnnounceRestartDtoSchema,
  AnnounceRestartResponseSchema,
  ReportCommitDtoSchema,
  ReportCommitResponseSchema,
  SessionEventService,
  SubscribeEventDtoSchema,
  SubscribeResponseSchema,
  UnsubscribeResponseSchema,
} from "../generated/grpc/hagicode/coordination/v1/session_event_pb"
import { ResourceLockService, type ListLocksResponse, type LockStatus, type LockSummary } from "../generated/grpc/hagicode/coordination/v1/resource_lock_pb"
import {
  ResourceService,
  type LeaseGuidance,
  type LeaseStatus,
  type ListResourcesResponse,
  type ListRunsResponse,
  type PriorRun,
  type ReportField,
  type ResourceDefinitionView,
  type ResultParser,
  type RunRecord,
  type SchedulerSnapshot,
} from "../generated/grpc/hagicode/coordination/v1/resource_pb"
import {
  ApplyHeroAvatarRotationDtoSchema,
  ApplyHeroAvatarRotationResponseSchema,
  BatchCreateHeroDtoSchema,
  BatchCreateHeroesResponseSchema,
  CloneHeroResponseSchema,
  CreateHeroDtoSchema,
  CreateHeroResponseSchema,
  DeleteSharedCustomAvatarResponseSchema,
  GetHeroAvatarRotationSettingsResponseSchema,
  GetHeroRealtimeDashboardResponseSchema,
  GetHeroResponseSchema,
  HeroService,
  ListHeroesResponseSchema,
  ListHeroSkillsResponseSchema,
  ListSharedCustomAvatarsResponseSchema,
  ReorderSharedCustomAvatarsDtoSchema,
  ReorderSharedCustomAvatarsResponseSchema,
  TrainHeroesSkillsResponseSchema, TrainHeroSkillsResponseSchema,
  UpdateHeroDtoSchema,
  UpdateHeroResponseSchema,
  DeleteHeroesResponseSchema,
  UpdateHeroesResponseSchema,
} from "../generated/grpc/hagicode/hero/v1/hero_pb"
import {
  CreateHeroModelDtoSchema,
  CreateHeroModelResponseSchema,
  DeleteHeroModelResponseSchema,
  GetDefaultHeroResponseSchema,
  GetHeroAvatarCatalogResponseSchema,
  GetSpecialEmergencyTeamResponseSchema,
  HeroAvatarPluginEnablementRequestDtoSchema,
  HeroSettingsService,
  SetAvatarPluginEnablementResponseSchema,
  SyncHeroModelDtoSchema,
  SyncHeroModelResponseSchema,
  UpdateDefaultHeroDtoSchema,
  UpdateHeroAgentCliEnablementDtoSchema,
  UpdateHeroModelDtoSchema,
  UpdateHeroModelResponseSchema,
  UpdateHeroSpecialEmergencyTeamDtoSchema,
  UpdateSpecialEmergencyTeamResponseSchema,
  GetHeroAvatarPortraitResponseSchema,
} from "../generated/grpc/hagicode/hero/v1/hero_settings_pb"
import {
  CreateHeroModelDtoSchema as CreateHeroModelV2DtoSchema,
  CreateHeroModelsResponseSchema,
  DeleteHeroModelsResponseSchema,
  HeroSettingsService as HeroSettingsV2Service,
  UpdateHeroModelDtoSchema as UpdateHeroModelV2DtoSchema,
  UpdateHeroModelsResponseSchema,
} from "../generated/grpc/hagicode/hero/v2/hero_settings_pb"
import {
  ApplyHeroScenarioFavoriteResponseSchema,
  CreateHeroScenarioFavoriteResponseSchema,
  DeleteHeroScenarioFavoriteResponseSchema,
  GetHeroScenarioFavoriteResponseSchema,
  HeroScenarioFavoriteLiveVersionsDtoSchema,
  HeroScenariosService,
  ListHeroScenarioFavoritesResponseSchema,
  ListHeroScenariosResponseSchema,
  ListScenarioSelectableHeroesResponseSchema,
  RenameHeroScenarioFavoriteResponseSchema,
  SaveHeroScenarioRosterDtoSchema,
  SaveHeroScenarioRosterResponseSchema,
  UpdateHeroScenarioFavoriteResponseSchema,
} from "../generated/grpc/hagicode/hero/v1/scenarios_pb"
import {
  GetContainerSettingsResponseSchema,
  GetDeploymentInfoResponseSchema,
  GetHeroSystemSettingsResponseSchema,
  GetPromotesResponseSchema,
  SystemService,
} from "../generated/grpc/hagicode/platform/v1/system_pb"
import { GetSystemInfoResponseSchema, SystemInfoService } from "../generated/grpc/hagicode/system/v1/system_info_pb"
import { GetInstancePathsResponseSchema, InstancePathsService } from "../generated/grpc/hagicode/system/v1/instance_paths_pb"
import {
  GetAvailableChannelsResponseSchema,
  GetLatestVersionResponseSchema,
  GetVersionIndexResponseSchema,
  GetVersionInfoResponseSchema,
  GetVersionsForChannelResponseSchema,
  ValidateChannelOrderingResponseSchema,
  VersionInfoService,
  VersionService,
} from "../generated/grpc/hagicode/platform/v1/version_pb"
import {
  FireResponseSchema,
  DeciderService,
} from "../generated/grpc/hagicode/cadence/v1/decider_pb"
import {
  CancelFiringResponseSchema,
  ConfirmFiringResponseSchema,
  FiringService,
  ListFiringsResponseSchema,
} from "../generated/grpc/hagicode/cadence/v1/firing_pb"
import {
  CreateHagiTaskDefinitionResponseSchema,
  CreateHagiTaskDefinitionsResponseSchema,
  UpdateHagiTaskDefinitionsResponseSchema,
  GetHagiTaskDefinitionResponseSchema,
  HagiTaskDefinitionSchema,
  HagiTaskDefinitionService,
  ListHagiTaskDefinitionsResponseSchema,
  RunHagiTaskDefinitionOnceResponseSchema,
  UpdateHagiTaskDefinitionResponseSchema,
} from "../generated/grpc/hagicode/cadence/v1/hagitask_definition_pb"
import {
  BindHagiTaskResponseSchema,
  CreateTriggerResponseSchema,
  CreateTriggersResponseSchema,
  UpdateTriggersResponseSchema,
  SetTriggersEnabledResponseSchema,
  BindHagiTasksResponseSchema,
  UnbindHagiTasksResponseSchema,
  FireTriggerResponseSchema,
  GetTriggerResponseSchema,
  ListBindingsResponseSchema,
  ListTriggersResponseSchema,
  SetTriggerEnabledResponseSchema,
  TriggerSchema,
  TriggerService,
  UnbindHagiTaskResponseSchema,
  UpdateTriggerResponseSchema,
} from "../generated/grpc/hagicode/cadence/v1/trigger_pb"
import { BacklogService } from "../generated/grpc/hagicode/project/v1/backlog_pb"
import {
  mapBacklogBrief,
  mapBacklogCheckReport,
  mapBacklogClaim,
  mapBacklogEvent,
  mapBacklogHandToAgentWrite,
  mapBacklogItem,
  mapBacklogItemDetail,
  mapBacklogItemWrite,
  mapBacklogMilestone,
  mapBacklogMilestoneWrite,
  mapBacklogReferenceMatch,
  mapBacklogSettings,
  mapBacklogSettingsWrite,
  backlogActorToProto,
  backlogArchiveFilterToProto,
  backlogFeedLimitToProto,
  backlogItemAcceptanceToProto,
  backlogItemReposToProto,
  backlogOwnerFilterToProto,
  backlogRefInputToProto,
  backlogResponsibleToProto,
  backlogResult,
  backlogRevisionToProto,
  backlogDueDateToProto,
  backlogSeverityToProto,
  backlogTargetDateToProto,
  type AdoptBacklogProposalInput,
  type AssignBacklogItemInput,
  type ClaimBacklogItemInput,
  type CloseBacklogItemInput,
  type CreateBacklogMilestoneInput,
  type CreateBacklogItemInput,
  type HandBacklogItemToAgentInput,
  type RankBacklogItemInput,
  type ReopenBacklogItemInput,
  type BacklogActorInput,
  type BacklogFeedInput,
  type BacklogMilestoneArchiveInput,
  type BacklogItemArchiveInput,
  type BacklogItemLinkInput,
  type BacklogItemListInput,
  type SetBacklogMilestoneStatusInput,
  type SetBacklogItemStatusInput,
  type UpdateBacklogMilestoneInput,
  type UpdateBacklogItemInput,
  type UpdateBacklogSettingsInput,
  type BacklogBriefDto,
  type BacklogCheckReportDto,
  type BacklogClaimDto,
  type BacklogEventDto,
  type BacklogHandToAgentWriteDto,
  type BacklogMilestoneDto,
  type BacklogMilestoneWriteDto,
  type BacklogItemDetailDto,
  type BacklogItemDto,
  type BacklogItemWriteDto,
  type BacklogReferenceMatchDto,
  type BacklogSettingsDto,
  type BacklogSettingsWriteDto,
} from "./backlogMapping"
import { CliOperationFailedError } from "./errors"
import { AdjutantPace, AdjutantService, type AdjutantReport as ProtoAdjutantReport } from "../generated/grpc/hagicode/adjutant/v1/adjutant_pb"
import { ADJUTANT_PACES, type AdjutantPaceName, type AdjutantReportInput, type AdjutantReportView } from "./adjutantTypes"
import type { PCode_Application_Contracts_Dto_HeroDto } from "../generated/api/models/PCode_Application_Contracts_Dto_HeroDto"
import type { PCode_Application_Contracts_Dto_HeroConfigurationDto } from "../generated/api/models/PCode_Application_Contracts_Dto_HeroConfigurationDto"
import { CliUsageError } from "./errors"
import { dtoToProto, protoToDto, resultOf } from "./grpc/mappers"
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
  configuration?: (PCode_Application_Contracts_Dto_HeroConfigurationDto & { builtInSkills?: Record<string, string> | null; skillKitId?: string | null; skillKitIds?: string[] | null; skillKitIdsOmitted?: boolean }) | null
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
  /** Also return the sessions of Loops that are hidden from the list. */
  includeLoopSessions?: boolean
  /** Any of the four paging fields makes the backend return sessions oldest activity first. */
  activeAfter?: string
  activeBefore?: string
  limit?: number
  cursor?: string
}

/** One page of a session's messages. `order` `desc` (the backend default) returns the newest messages first. */
export type SessionMessagesInput = {
  page?: number
  pageSize?: number
  historyScope?: string
  order?: "asc" | "desc"
  /** Only this message and later ones; applied before paging. An unknown id gives no messages. */
  fromMessageId?: string
  /** Only messages before this one; applied before paging. */
  beforeMessageId?: string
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
  /** pending | delivered | skipped | failed. Absent without a turn callback. */
  callbackState?: string
  /** Why the callback is still pending, or why it was skipped or failed. */
  callbackReason?: string
  /** Set on an acquire that was granted or queued with the requested callback. */
  callbackRegistered?: boolean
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
  /** State of the holder's turn callback. Absent without one. */
  holderCallbackState?: string
  /** Queued owners that are woken instead of polling. Absent when there are none. */
  callbackWaiterCount?: number
}

export type LockOwnerInput = { lockId: string; ownerId: string }
export type AcquireLockInput = LockOwnerInput & { leaseSeconds?: number; label?: string; sessionId?: string; callback?: boolean }
export type LockStatusInput = LockOwnerInput & { waitSeconds?: number }
export type RenewLockInput = LockOwnerInput & { leaseSeconds?: number; epoch?: number }
export type ReleaseLockInput = LockOwnerInput & { epoch?: number }
export type RequisitionLockInput = LockOwnerInput & { reason: string; label?: string; sessionId?: string }

/** A resource scope as the server names it. */
export type ResourceScope = "directory" | "project" | "host" | "global"
/** One resource of an acquire request. `scope` is sent only when the user named one; empty means the definition's scope. `workingDirectory` goes on every claim. */
export type ResourceClaimInput = { name: string; scope?: ResourceScope; workingDirectory?: string }
/** The lease kind on the wire: `manual` (released by hand) or `run` (taken by `resource run`). */
export type ResourceLeaseKind = "manual" | "run"
/** A lease as the CLI sees it. `state` is one of Queued, Held, Released, Expired, Revoked, Cancelled; times are ISO strings. */
export type ResourceLeaseDto = {
  leaseId: string
  state: string
  kind: ResourceLeaseKind | null
  resourceKeys: string[]
  position: number
  grantedAt: string | null
  leaseExpiresAt: string | null
  blockedByKey: string | null
  blockedByLabel: string | null
  serverTime: string | null
  suggestedHeartbeatIntervalSeconds: number
  /** Length of the lease in seconds; 0 when the answer does not know it. */
  leaseSeconds: number
}
export type ResourceReportFieldDto = { name: string; description: string; required: boolean }
export type ResourceParserDto = { kind: string; path: string }
/** What the holder needs: report fields, result parsers, estimates from history, the resolved amounts and the memory cap factor. */
export type ResourceGuidanceDto = {
  reportFields: ResourceReportFieldDto[]
  parsers: ResourceParserDto[]
  estimatedRunP50Ms: number | null
  estimatedRunP90Ms: number | null
  amounts: Record<string, number>
  memoryCapFactor: number | null
}
/** A lease answer with its guidance, when the server sent one (acquire, get and the queued state). */
export type ResourceLeaseViewDto = ResourceLeaseDto & { guidance: ResourceGuidanceDto | null }
/** The acquire input. `fingerprint` and `variant` ask the server for the earlier successful run of the same code state (design D8). */
export type AcquireResourceInput = {
  projectId?: string
  claims: ResourceClaimInput[]
  kind: ResourceLeaseKind
  sessionId?: string
  label?: string
  leaseSeconds?: number
  queueAliveSeconds?: number
  /** How long a manual request may wait in the queue before the server ends its entry (1 to 86400; absent means 900). */
  queueTimeoutSeconds?: number
  fingerprint?: string
  variant?: string
  /** Amounts named on the command line, by pool: memory in bytes, cpu as a count. Only what the user typed. */
  amounts?: Record<string, number>
  /** Ask to be woken on the turn instead of polling. Needs `sessionId`. */
  callback?: boolean
}
export type ResourceLeaseInput = { leaseId: string; resourceKeys: string[] }
export type GetResourceLeaseInput = ResourceLeaseInput & { waitSeconds?: number }
export type RenewResourceLeaseInput = ResourceLeaseInput & { memoryCurrentBytes?: number }
/** One result file of a run: the parser kind and the file's name and bytes. */
export type ResultFileInput = { kind: string; name: string; content: Uint8Array }
/** One finished `resource run`. Absent measurements are left out, never sent as zero. */
export type CompleteResourceRunInput = {
  leaseId: string
  projectId?: string
  resourceName: string
  variant?: string
  fingerprint: string
  queueMs: number
  runMs: number
  memoryPeakBytes?: number
  cpuSeconds?: number
  vramPeakBytes?: number
  exitCode: number
  oomKilled?: boolean
  leaseLost?: boolean
  resultFiles?: ResultFileInput[]
}
export type PriorResourceRunDto = { leaseId: string; exitCode: number; runMs: number; completedAt: string | null }
/** An acquire answer: the lease, its guidance, and the prior run when a fingerprint was sent and one exists. */
export type AcquiredResourceLeaseDto = ResourceLeaseViewDto & {
  priorRun: PriorResourceRunDto | null
  /** Set when the lease was granted or queued with the requested callback. */
  callbackRegistered?: boolean
}
export type CompleteResourceRunDto = { priorRun: PriorResourceRunDto | null; missingRequiredFields: string[] }
/** One resource definition as it applies to a request. `suggestedMemoryBytes` is null with fewer than 5 valid samples. */
export type ResourceDefinitionDto = {
  name: string
  type: string
  scope: string
  request: Record<string, number>
  pin: boolean
  concurrency: number
  perHour: number
  reportFields: ResourceReportFieldDto[]
  parsers: ResourceParserDto[]
  sourceFile: string
  origin: string
  status: string
  suggestedMemoryBytes: number | null
  sampleCount: number
  estimatedRunP50Ms: number | null
  estimatedRunP90Ms: number | null
  /** Empty when the definition gives none; `name` stays the identity. */
  displayName: string
  description: string
  tags: string[]
}
export type ListResourcesInput = { projectId?: string; workingDirectory?: string }
export type ListResourcesDto = { resources: ResourceDefinitionDto[]; invalidFiles: string[]; pools: Record<string, number>; node: string }
export type GetResourceInput = { name: string; projectId?: string; workingDirectory?: string; variant?: string }
/** A system-level registration. Project resources are written to the repository by the CLI, never through this call. */
export type RegisterResourceInput = {
  name: string
  type: "exclusive" | "rate"
  scope: "host" | "global"
  request?: Record<string, number>
  pin?: boolean
  concurrency?: number
  perHour?: number
  reportFields?: ResourceReportFieldDto[]
  parsers?: ResourceParserDto[]
  displayName?: string
  description?: string
  tags?: string[]
}
export type ResourceSchedulerLeaseDto = {
  leaseId: string
  kind: string
  resourceNames: string[]
  resourceKeys: string[]
  sessionId: string | null
  label: string | null
  projectId: string | null
  amounts: Record<string, number>
  grantedAt: string | null
  leaseExpiresAt: string | null
  enqueuedAt: string | null
  position: number
  memoryCurrentBytes: number | null
  blockedByKey: string | null
  blockedByLabel: string | null
}
export type ResourcePoolUsageDto = { name: string; total: number; reserved: number; actualUsed: number | null }
export type ResourceSchedulerSnapshotDto = {
  node: string
  revision: number
  pools: ResourcePoolUsageDto[]
  leases: ResourceSchedulerLeaseDto[]
  queue: ResourceSchedulerLeaseDto[]
  serverTime: string | null
}
export type ReportRunInput = { leaseId: string; fields: Record<string, string> }
export type ReportRunDto = { reportFields: ResourceReportFieldDto[]; missingRequiredFields: string[] }
export type ListRunsInput = { resourceName: string; projectId?: string; variant?: string; limit?: number }
/** One finished run of a resource. `agentReport` holds the fields the applicant reported; `parsedResultsJson` is the parsed result files, when there were any. */
export type ResourceRunRecordDto = {
  leaseId: string
  resourceName: string
  variant: string
  node: string
  kind: string
  queueMs: number
  runMs: number
  memoryPeakBytes: number | null
  cpuSeconds: number | null
  vramPeakBytes: number | null
  exitCode: number
  oomKilled: boolean
  leaseLost: boolean
  forcedRelease: boolean
  completedAt: string | null
  agentReport: Record<string, string>
  parsedResultsJson: string | null
}
export type ListRunsDto = {
  runs: ResourceRunRecordDto[]
  suggestedMemoryBytes: number | null
  sampleCount: number
  estimatedRunP50Ms: number | null
  estimatedRunP90Ms: number | null
}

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
    ...(message.callbackState ? { callbackState: message.callbackState } : {}),
    ...(message.callbackReason ? { callbackReason: message.callbackReason } : {}),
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
    ...(message.holderCallbackState ? { holderCallbackState: message.holderCallbackState } : {}),
    ...(message.callbackWaiterCount > 0 ? { callbackWaiterCount: message.callbackWaiterCount } : {}),
  }
}

export function mapLockList(message: ListLocksResponse): LockSummaryDto[] {
  return message.locks.map(mapLockSummary)
}

/** The CLI view of a resource `LeaseStatus`: ISO times, the kind as a plain word, and the blocking holder only while queued. */
function mapPriorRun(prior: PriorRun | undefined): PriorResourceRunDto | null {
  return prior ? { leaseId: prior.leaseId, exitCode: prior.exitCode, runMs: Number(prior.runMs), completedAt: lockTime(prior.completedAt) } : null
}

/** Pool and amount maps: the wire carries int64 as bigint, the CLI works in plain numbers. */
function mapAmounts(map: { [key: string]: bigint } | undefined): Record<string, number> {
  return Object.fromEntries(Object.entries(map ?? {}).map(([key, value]) => [key, Number(value)]))
}

function toWireAmounts(map: Record<string, number> | undefined): { [key: string]: bigint } {
  return Object.fromEntries(Object.entries(map ?? {}).map(([key, value]) => [key, BigInt(Math.trunc(value))]))
}

function optionalNumber(value: bigint | undefined): number | null {
  return value === undefined ? null : Number(value)
}

function mapReportFields(fields: ReportField[]): ResourceReportFieldDto[] {
  return fields.map((field) => ({ name: field.name, description: field.description, required: field.required }))
}

function mapParsers(parsers: ResultParser[]): ResourceParserDto[] {
  return parsers.map((parser) => ({ kind: parser.kind, path: parser.path }))
}

function mapGuidance(guidance: LeaseGuidance | undefined): ResourceGuidanceDto | null {
  if (!guidance) return null
  return {
    reportFields: mapReportFields(guidance.reportFields),
    parsers: mapParsers(guidance.parsers),
    estimatedRunP50Ms: optionalNumber(guidance.estimatedRunP50Ms),
    estimatedRunP90Ms: optionalNumber(guidance.estimatedRunP90Ms),
    amounts: mapAmounts(guidance.amounts),
    memoryCapFactor: guidance.memoryCapFactor ?? null,
  }
}

export function mapResourceLease(message: LeaseStatus): ResourceLeaseDto {
  return {
    leaseId: message.leaseId,
    state: message.state,
    kind: message.kind === "manual" || message.kind === "run" ? message.kind : null,
    resourceKeys: [...message.resourceKeys],
    position: message.position,
    grantedAt: lockTime(message.grantedAt),
    leaseExpiresAt: lockTime(message.leaseExpiresAt),
    blockedByKey: message.blockedByKey ?? null,
    blockedByLabel: message.blockedByLabel ?? null,
    serverTime: lockTime(message.serverTime),
    suggestedHeartbeatIntervalSeconds: message.suggestedHeartbeatIntervalSeconds,
    leaseSeconds: message.leaseSeconds,
  }
}

/** A lease answer with its guidance. The lease is always present in a successful answer. */
export function mapResourceLeaseView(response: { lease?: LeaseStatus; guidance?: LeaseGuidance }): ResourceLeaseViewDto {
  return { ...mapResourceLease(response.lease!), guidance: mapGuidance(response.guidance) }
}

export function mapResourceDefinition(message: ResourceDefinitionView): ResourceDefinitionDto {
  return {
    name: message.name,
    type: message.type,
    scope: message.scope,
    request: mapAmounts(message.request),
    pin: message.pin,
    concurrency: message.concurrency,
    perHour: message.perHour,
    reportFields: mapReportFields(message.reportFields),
    parsers: mapParsers(message.parsers),
    sourceFile: message.sourceFile,
    origin: message.origin,
    status: message.status,
    displayName: message.displayName,
    description: message.description,
    tags: [...message.tags],
    suggestedMemoryBytes: optionalNumber(message.suggestedMemoryBytes),
    sampleCount: message.sampleCount,
    estimatedRunP50Ms: optionalNumber(message.estimatedRunP50Ms),
    estimatedRunP90Ms: optionalNumber(message.estimatedRunP90Ms),
  }
}

export function mapResourceList(message: ListResourcesResponse): ListResourcesDto {
  return {
    resources: message.resources.map(mapResourceDefinition),
    invalidFiles: [...message.invalidFiles],
    pools: mapAmounts(message.pools),
    node: message.node,
  }
}

function mapSchedulerLease(message: SchedulerSnapshot["leases"][number]): ResourceSchedulerLeaseDto {
  return {
    leaseId: message.leaseId,
    kind: message.kind,
    resourceNames: [...message.resourceNames],
    resourceKeys: [...message.resourceKeys],
    sessionId: message.sessionId ?? null,
    label: message.label ?? null,
    projectId: message.projectId ?? null,
    amounts: mapAmounts(message.amounts),
    grantedAt: lockTime(message.grantedAt),
    leaseExpiresAt: lockTime(message.leaseExpiresAt),
    enqueuedAt: lockTime(message.enqueuedAt),
    position: message.position,
    memoryCurrentBytes: optionalNumber(message.memoryCurrentBytes),
    blockedByKey: message.blockedByKey ?? null,
    blockedByLabel: message.blockedByLabel ?? null,
  }
}

export function mapSchedulerSnapshot(message: SchedulerSnapshot): ResourceSchedulerSnapshotDto {
  return {
    node: message.node,
    revision: Number(message.revision),
    pools: message.pools.map((pool) => ({ name: pool.name, total: Number(pool.total), reserved: Number(pool.reserved), actualUsed: optionalNumber(pool.actualUsed) })),
    leases: message.leases.map(mapSchedulerLease),
    queue: message.queue.map(mapSchedulerLease),
    serverTime: lockTime(message.serverTime),
  }
}

export function mapRunRecord(message: RunRecord): ResourceRunRecordDto {
  return {
    leaseId: message.leaseId,
    resourceName: message.resourceName,
    variant: message.variant,
    node: message.node,
    kind: message.kind,
    queueMs: Number(message.queueMs),
    runMs: Number(message.runMs),
    memoryPeakBytes: optionalNumber(message.memoryPeakBytes),
    cpuSeconds: message.cpuSeconds ?? null,
    vramPeakBytes: optionalNumber(message.vramPeakBytes),
    exitCode: message.exitCode,
    oomKilled: message.oomKilled,
    leaseLost: message.leaseLost,
    forcedRelease: message.forcedRelease,
    completedAt: lockTime(message.completedAt),
    agentReport: { ...message.agentReport },
    parsedResultsJson: message.parsedResultsJson ?? null,
  }
}

export function mapRunList(message: ListRunsResponse): ListRunsDto {
  return {
    runs: message.runs.map(mapRunRecord),
    suggestedMemoryBytes: optionalNumber(message.suggestedMemoryBytes),
    sampleCount: message.sampleCount,
    estimatedRunP50Ms: optionalNumber(message.estimatedRunP50Ms),
    estimatedRunP90Ms: optionalNumber(message.estimatedRunP90Ms),
  }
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
  scopeKind?: string | null
  projectId?: string | null
  skillKitId?: string | null
}

export type LocalSkillInventoryDto = Omit<PCode_Application_Contracts_Dto_LocalSkillInventoryResponseDto, "items"> & {
  items?: Array<LocalSkillItemDto> | null
}

export type ListLocalSkillsInput = {
  projectId?: string
  skillKitId?: string
}

export type SelfEvolutionSkillAvailabilityRequestDto = {
  slug: string
  enabled: boolean
  projectId?: string
  skillKitId?: string
}

/** The proto result has no diagnostic text, so `diagnosticMessage` is always null. */
export type SelfEvolutionSkillAvailabilityResultDto = {
  slug?: string | null
  enabled?: boolean
  succeeded?: boolean
  userMessage?: string | null
  diagnosticMessage?: string | null
}

/** A routing rule contributing a Skill Kit base skill member. A null/absent folder covers the whole base. */
export type SkillKitRuleRefDto = {
  baseId: string
  baseLabel: string
  folder?: string | null
}

/** One base skill member of a Skill Kit with its availability, origin ("manual" | "rule" | "both"), and contributing rules. */
export type SkillKitBaseSkillDto = {
  source: string
  key: string
  name: string
  available: boolean
  unavailableReason?: string | null
  origin: string
  exclusive: boolean
  rules?: SkillKitRuleRefDto[]
}

/** A rule-contributed skill skipped during routing sync because its name clashed with another kit member. */
export type SkillKitSkippedRuleMemberDto = {
  key: string
  name: string
  conflictingName: string
}

/** One Skill Kit returned by the Skill Gallery service. The Global Skill Kit has id "default" and no base skills. */
export type SkillKitDto = {
  id: string
  name: string
  baseSkills?: SkillKitBaseSkillDto[]
  skippedRuleMembers?: SkillKitSkippedRuleMemberDto[]
  /** "default", "builtIn", "scan" or "custom". Absent on older servers. */
  kind?: string | null
  readOnly?: boolean
  description?: string | null
  /** The kit files a scan kit holds (`kit.json`, `icon.avif`, `README.md`). Empty for any other kind. */
  files?: SkillKitFileDto[]
  /** True when the kit loads for every Hero, in addition to the kits a Hero is bound to. Absent on older servers. */
  loadsForEveryHero?: boolean
  /** Descriptive tags of the kit. Empty when none are declared or on older servers. */
  tags?: string[]
  /** The `<namespace>:<name>` a scan kit reports in its repository's `.hagicode/kit.yaml`. Absent for other kinds and on older servers. */
  qualifiedName?: string | null
}

export type SkillKitFileDto = {
  name: string
  sizeBytes: number | string
}

/** A manual base skill entry sent when replacing a custom Skill Kit's base skills. */
export type SkillKitBaseSkillInputDto = {
  source: string
  key: string
  name: string
  exclusive?: boolean
}

/** The single set of Self Evolution review settings. Per-kit overrides were retired, so there is one set for every kit. */
export type SkillKitEvolutionSettingsDto = {
  windowDays: number
  maxSessions: number
  dryRun: boolean
}

/** One loadable skill of a Skill Kit. */
export type SkillKitSkillRowDto = {
  slug: string
  name: string
  /** The global enabled state, which a Hero without an override follows. */
  globalEnabled: boolean
  /** "builtIn" or "installed". */
  source: string
  /** The skill base label of an installed skill. Absent for a built-in skill. */
  sourceLabel?: string | null
  /** "builtIn:<slug>" or "installed:<baseId>/<slug>". */
  memberKey: string
  /** The skill picture as a data URI. Absent for a skill with no picture. */
  icon?: string | null
}

/** The loadable skills of one Skill Kit. */
export type SkillKitSkillSectionDto = {
  kitId: string
  rows: SkillKitSkillRowDto[]
}

/** One OpenSpec source of a project: the project root or a checked-out child repository that has its own openspec folder. */
export type OpenSpecSourceDto = {
  sourceId: string
  displayName: string
  /** `OPEN_SPEC_SOURCE_KIND_PROJECT_ROOT` or `OPEN_SPEC_SOURCE_KIND_CHILD_REPOSITORY`. */
  kind: string
  activeChangeCount: number
  archivedChangeCount: number
  specCount: number
}

export type OpenSpecChangeStatus = "all" | "active" | "archived"

export type OpenSpecChangeEntryDto = {
  name: string
  folderName: string
  isArchived: boolean
  archiveDate?: string | null
  title: string
  summary: string
  hasProposal: boolean
  hasDesign: boolean
  hasTasks: boolean
  hasDeltaSpecs: boolean
  completedTaskCount: number
  totalTaskCount: number
}

export type OpenSpecChangeHistoryDto = {
  entries: OpenSpecChangeEntryDto[]
  nextPageToken?: string | null
  totalCount: number
}

export type OpenSpecFileEntryDto = {
  relativePath: string
  sizeBytes: number | string
}

/** One artifact of an OpenSpec change. `status` is done, ready, blocked, skipped or missing. */
export type OpenSpecArtifactDto = {
  id: string
  outputPath: string
  status: string
  requires: string[]
  missingDeps: string[]
  existingPaths: string[]
}

/** Task progress of one change over every tracked task file. `source` is CLI or FILES. */
export type OpenSpecTaskProgressDto = {
  completed: number
  total: number
  remaining: number
  source: string
  warnings: string[]
}

export type OpenSpecChangeFilesDto = {
  files: OpenSpecFileEntryDto[]
  artifacts: OpenSpecArtifactDto[]
  /** CLI or FILES: where `artifacts` came from. */
  artifactSource: string
  /** Absent when the change has no task file. */
  taskProgress?: OpenSpecTaskProgressDto
}

export type OpenSpecSpecEntryDto = {
  name: string
  purpose: string
  requirementCount: number
}

export type OpenSpecDocumentScopeName = "active-change" | "archived-change" | "main-spec"

export type OpenSpecDocumentDto = {
  relativePath: string
  /** False when the file does not exist; the call still succeeds with empty text. */
  exists: boolean
  sizeBytes: number | string
  text: string
}

/** One changed file of a Git repository. A reason is a `GIT_CHANGE_REASON_*` name. */
export type GitChangedFileEntryDto = {
  path: string
  originalPath?: string | null
  stagedReason: string
  unstagedReason: string
}

export type GitChangedFilesResultDto = {
  /** `GIT_CHANGED_FILES_OUTCOME_OK`, `..._INVALID_REPOSITORY`, `..._TIMEOUT` or `..._FAILED`. */
  outcome: string
  entries: GitChangedFileEntryDto[]
  totalCount: number
  truncated: boolean
  limit: number
  errorMessage?: string | null
}

export type ProjectRepositoryManifestSkillKitDto = {
  id: string
  settings: Record<string, string>
}

export type ProjectRepositoryManifestDto = {
  present: boolean
  rawYaml: string
  name?: string | null
  icon?: string | null
  skillKits: ProjectRepositoryManifestSkillKitDto[]
}

export type ProjectRepositoryDetailDto = {
  projectId: string
  projectName: string
  isMonoSpecs: boolean
  isMainRepository: boolean
  relativePath: string
  hasAgents: boolean
  repository?: Record<string, unknown> | null
  manifest?: ProjectRepositoryManifestDto | null
}

/** The values saved into a repository's `.hagicode/project.yaml`. An absent name or icon removes that key; `skillKits` replaces the whole list. */
export type ProjectRepositoryManifestUpdate = {
  name?: string
  icon?: string
  skillKits: ProjectRepositoryManifestSkillKitDto[]
}

export type ScheduleOccurrenceDto = {
  triggerId: string
  at: string
  enabled: boolean
  /** `open`, `blocked` or `runtime`. */
  forecast: string
  blockedBy?: string | null
  runtimeGates: string[]
}

export type ScheduleBandDto = {
  triggerId: string
  enabled: boolean
  from: string
  to: string
  everyMinutes: number
  count: number
}

export type ScheduleResultDto = {
  occurrences: ScheduleOccurrenceDto[]
  bands: ScheduleBandDto[]
  truncatedTriggerIds: string[]
  asOf: string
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

/** One activity ledger entry. `actorSessionId` is the session an agent acted from; `data` holds summaries only. */
export type ActivityEntryDto = {
  seq: number
  at: string
  actor: string
  via: string
  actorSessionId?: string
  action: string
  projectId?: string
  sessionId?: string
  count: number
  data?: Record<string, unknown>
}

/** Filters of the activity ledger. `since` is an RFC 3339 time; `limit` is per list. */
export type ListActivitiesInput = {
  actor?: "user" | "agent"
  action?: string
  sessionId?: string
  since?: string
  limit: number
}

/** The two ledger lists, each newest first. A list the `actor` filter leaves out is empty. */
export type ActivityListsDto = {
  user: ActivityEntryDto[]
  agent: ActivityEntryDto[]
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

export type CancelSessionDto = {
  sessionId: string
  status: string
  cancelledAt?: string
  runId?: string | null
}

export type PauseSessionDto = {
  sessionId: string
  status: string
  pausedAt?: string
  runId?: string | null
}

export type QueueMessageSummaryDto = {
  index: number
  mode: number
  queuedAt?: string
  contentPreview: string
  executionMessageId?: string | null
  canSteer: boolean
}

export type ProcessingStatusDto = {
  sessionId: string
  isProcessing: boolean
  queuedMessageCount: number
  queueMessages?: QueueMessageSummaryDto[]
  processingStartedAt?: string
  scheduledMessages?: QueueMessageSummaryDto[]
  scheduledMessageCount: number
}

export type CancelPendingMessageDto = {
  sessionId: string
  success: boolean
  queueIndex: number
  remainingCount: number
  message: string
  cancelledMessage?: {
    mode: string
    contentPreview: string
  }
}

export type CancelScheduledMessageDto = {
  sessionId: string
  success: boolean
  scheduledMessageId: string
  remainingScheduledCount: number
  message: string
}

export type QueuedMessageSteerResponseDto = {
  outcome: string
}

export type SessionProcessTreeNodeDto = {
  pid: number
  parentPid: number
  name: string
  commandLine?: string | null
  commandLineRedacted: boolean
  commandLineTruncated: boolean
  startedAtUtc?: string
  cpuPercent?: number | null
  memoryBytes?: number | null
  status: string
  isOrphan: boolean
}

export type SessionProcessTreeSnapshotDto = {
  type: string
  id: string
  sessionId: string
  revision: number
  sampledAt?: string
  sampleDurationMs: number
  platform: string
  rootState: string
  slowSampling: boolean
  sampleError?: string | null
  nodes?: SessionProcessTreeNodeDto[]
}

export type SessionProcessTerminateResultDto = {
  resultCode: string
  pid: number
  startedAtUtc?: string | null
  scope?: string | null
  terminated?: Array<{ pid: number; startedAtUtc?: string }>
  failed?: Array<{ pid: number; startedAtUtc?: string; resultCode: string; reason?: string | null }>
}

export type SessionChangedFileItemDto = {
  path: string
  lastOp: string
  editCount: number
  lastChangedAt?: string
  lastToolUseId: string
  addedLines?: number | null
  removedLines?: number | null
  parentToolUseId?: string | null
}

export type SessionChangedFilesDto = {
  sessionId: string
  revision: number
  items?: SessionChangedFileItemDto[]
}

export type SessionFileDiffDto = {
  path: string
  status: string
  diff: string
  addedLines: number
  removedLines: number
  sizeBytes: number
}

export type OpenSpecFileResponseDto = {
  content: string
  isArchived: boolean
  archivedDate?: string
  taskProgress?: { completed: number; total: number }
}

export type ValidationIssueDto = {
  code: string
  message: string
  severity: string
  entityId?: string | null
}

export type ValidationConflictDto = {
  type: string
  entityId: string
  description: string
  resolution: string
}

export type ValidationResultDto = {
  isValid: boolean
  warnings?: ValidationIssueDto[]
  errors?: ValidationIssueDto[]
  conflicts?: ValidationConflictDto[]
  summary?: {
    projectCount: number
    sessionCount: number
    duplicateProjectCount: number
    orphanedSessionCount: number
  }
}

export type UnlinkedOpenSpecChangeDto = {
  name: string
  title: string
  summary: string
  tasksCompleted?: number | null
  tasksTotal?: number | null
  hasProposalFile: boolean
  files?: string[]
  notImportableReason?: string | null
}

export type UnlinkedOpenSpecChangesListDto = {
  changes?: UnlinkedOpenSpecChangeDto[]
}

export type UnlinkedOpenSpecChangeFileDto = {
  filePath: string
  content: string
}

export type ImportOpenSpecChangesResultDto = {
  results?: Array<{
    name: string
    status: string
    session?: PCode_Models_SessionResponseDto
    message?: string | null
  }>
}

export type BuiltInSkillDetailDto = {
  slug: string
  name: string
  description: string
  version?: string | null
  enabled: boolean
  metadata?: Array<{ key: string; value: string }>
  source?: { type?: string | null; repository?: string | null; ref?: string | null; path?: string | null; url?: string | null }
  contentHash?: string | null
  files?: Array<{ path: string; sizeBytes: number }>
  fileCount: number
  totalSizeBytes: number
  filesTruncated: boolean
  licenseFiles?: string[]
  body: string
  bodyTruncated: boolean
  bodySizeBytes: number
}

export type UserSkillDto = {
  slug: string
  name: string
  description?: string | null
  enabled: boolean
  status: string
  conflictsWith?: string | null
  problems?: Array<{ code: string; message: string }>
  id: string
  path: string
  relativeFolder: string
}

export type UserSkillRoutingRuleDto = {
  folder?: string | null
  kitIds: string[]
  exclusive: boolean
}

export type UserSkillBaseDto = {
  id: string
  label: string
  path: string
  status: string
  statusReason?: string | null
  statusMessage?: string | null
  skills?: UserSkillDto[]
  skillsTruncated: boolean
  excludedFolders?: string[]
  totalSkills: number
  readySkills: number
  failedSkills: number
  scanIssues?: Array<{ path: string; code: string }>
  routingRules?: UserSkillRoutingRuleDto[]
  /** Base-folder scan Kit id; absent when every skill sits in a nested Git repository. */
  scanKitId?: string | null
  /** One scan Kit per Git scope (nearest `.git` above a skill, bounded by the base folder). */
  scanKits?: Array<{
    id: string
    label: string
    scopePath: string
    readySkills: number
    /** The `<namespace>:<name>` the scope's `.hagicode/kit.yaml` gives the Kit; absent when it names nothing or the name was not taken. */
    qualifiedName?: string | null
    /** The name the definition file asks for, as written, even when it was not taken. */
    requestedQualifiedName?: string | null
    /** `invalid` or `conflict` when the requested name was not taken. */
    qualifiedNameIssue?: string | null
  }>
}

export type UserSkillBaseListResultDto = {
  succeeded: boolean
  userMessage?: string | null
  bases?: UserSkillBaseDto[]
}

export type UserSkillBaseResultDto = {
  succeeded: boolean
  userMessage?: string | null
  base?: UserSkillBaseDto
}

export type RemoveUserSkillBaseResultDto = {
  succeeded: boolean
  userMessage?: string | null
  baseId: string
}

export type SetUserSkillEnabledResultDto = {
  succeeded: boolean
  userMessage?: string | null
  baseId: string
  skillSlug: string
  enabled: boolean
}

export type PresetTaskCatalogResponseDto = {
  items?: Array<{
    id: string
    groupId: string
    sourceKind: string
    version: string
    displayName: string
    title: string
    description: string
    defaultTitle: string
    defaultTargetType: string
    allowHeroOverride: boolean
    sortOrder: number
    serverDecidedHeroId?: string | null
  }>
  disabledItems?: Array<{
    id: string
    groupId: string
    sourceKind: string
    status: string
    pluginRootPath: string
    diagnostics?: Array<{ code?: string; message?: string }>
  }>
}

export type PresetTaskRequirementCheckResponseDto = {
  presetTaskId: string
  allPassed: boolean
  requirements?: Array<{
    type: string
    name: string
    passed: boolean
    message: string
    diagnostics?: Array<{ code: string; message: string }>
  }>
}

/** A repository or vault a continuation may edit or only reference. `missing` is true when it no longer exists. */
export type SessionContinuationScopeDto = {
  repositories?: Array<{ path: string; name: string; missing: boolean; projectId?: string | null }>
  vaults?: Array<{ id: string; name: string; missing: boolean }>
}

/** The continuation text of a session, read through `GetSessionContinuation`. */
export type SessionContinuationResponseDto = {
  outcome: string
  text: string
  sourceSessionId: string
  projectId: string
  editScope?: SessionContinuationScopeDto
  referenceScope?: SessionContinuationScopeDto
}

export type SessionContinuationInput = {
  targetKind: string
  locale?: string
  nextSteps?: string[]
}

/** Aggregated statistics of one session, in the protobuf JSON names. Counts are numbers; times are RFC 3339 text. */
export type SessionTelemetryRecordDto = {
  sessionId: string
  versions?: { schemaVersion: number; collectorVersion: string }
  startedAt?: string | null
  lastEventAt?: string | null
  endStatus: string
  startup?: { hero: string; agentCli: string; model: string; scenarioKey: string; phase: string }
  loadedSkills: Array<{ name: string; source: string; kit: string }>
  skillInvocations: Array<{ name: string; phase: string; count: number }>
  tools: Array<{ tool: string; toolkit: string; callCount: number; successCount: number; failureCount: number }>
  editedFiles: Array<{ extension: string; domain: string; count: number }>
  models: Array<{
    model: string
    inputTokens?: number | null
    outputTokens?: number | null
    cacheReadTokens?: number | null
    cacheWriteTokens?: number | null
    estimatedCostUsd?: number | null
  }>
  volume?: { messageCount: number; streamingIncrementCount: number; totalBytes: number }
  process?: { turnCount?: number | null; elapsedMs?: number | null; userCorrections?: number | null }
  /** Extension entries; the `dynamic-kit` namespace carries the dynamic Skill Kit selection of the session. */
  extensions: Array<{ extensionNamespace: string; key: string; counter?: number | null; label?: string | null }>
  completeness: Array<{ metricGroup: string; state: string }>
}

/** A session telemetry summary, as `ListSessionTelemetry` returns it. */
export type SessionTelemetrySummaryDto = {
  sessionId: string
  versions?: { schemaVersion: number; collectorVersion: string }
  startedAt?: string | null
  updatedAt?: string | null
  startup?: { hero: string; agentCli: string; model: string; scenarioKey: string; phase: string }
  endStatus: string
  completeness: Array<{ metricGroup: string; state: string }>
}

export type SessionTelemetryReadDto = {
  collectionStatus: string
  record?: SessionTelemetryRecordDto | null
}

export type SessionTelemetryListDto = {
  collectionStatus: string
  items: SessionTelemetrySummaryDto[]
  continuationToken: string
}

export type SessionTelemetryExportDto = {
  collectionStatus: string
  records: SessionTelemetryRecordDto[]
}

/** The filters shared by the list and export reads. `from` is inclusive and `to` exclusive, both as RFC 3339 text. */
export type SessionTelemetryRangeInput = {
  from: string
  to: string
  agentCli?: string
  model?: string
  hero?: string
  endStatus?: SessionTelemetryEndStatus
}

export type SessionTelemetryListInput = SessionTelemetryRangeInput & {
  pageSize?: number
  continuationToken?: string
}

/** What one entry of a session batch did. A failure carries the gRPC status and business code of the single call. */
export type HeroCreateBatchInput = {
  name: string
  cliEquipmentId: string
  modelEquipmentId: string
  description?: string
  disabled: boolean
  sortOrder?: number
  soulCatalogId?: string
  skillKits: string[]
}

export type HeroUpdateBatchInput = {
  hero: string
  name?: string
  description?: string
  isEnabled?: boolean
  sortOrder?: number
  cliEquipmentId?: string
  modelEquipmentId?: string
  skillKits: string[]
  clearSkillKits: boolean
  effort?: string
  removeEffort: boolean
}

/** One result of a Hero, Hero model or skill batch. A skill result has `id` and `name`. A Hero result has `heroId` and `name`; a model result has `modelId` and `agentCliId`. */
export type HeroBatchResult = {
  success: boolean
  message: string
  errorStatus?: string
  errorCode?: string
  heroId?: string
  name?: string
  modelId?: string
  agentCliId?: string
  id?: string
  syncImpact?: { affectedHeroCount?: number; syncToken?: string }
}

export type SkillKitBaseSkillsChange = { kit: string; mode: "set" | "add" | "remove"; baseSkills: SkillKitBaseSkillInputDto[] }

export type SessionBatchResult = {
  sessionId: string
  success: boolean
  message: string
  errorStatus?: string
  errorCode?: string
  queueIndex?: number
  scheduledMessageId?: string
  remainingCount?: number
}

export interface HagiApi {
  /** Lists Agent Loops through `ListLoops`. */
  listLoops(input: { projectId?: string; includeArchived?: boolean }): Promise<LoopSummary[]>
  /** The Loop templates of a project's `.hagicode/loop/templates`, and the files that could not be used. */
  listLoopTemplates(projectId: string): Promise<LoopTemplateList>
  getLoop(loopId: string): Promise<LoopDetail>
  createLoop(body: CreateLoopBody): Promise<LoopDetail>
  /** Turns an idle chat session into the controller of a new Loop. */
  convertSessionToLoop(sessionId: string, body: CreateLoopBody): Promise<LoopDetail>
  /** Refused with FailedPrecondition when `expectedRevision` is stale. */
  updateLoopLedger(loopId: string, body: UpdateLoopLedgerBody): Promise<LoopDetail>
  updateLoopSettings(loopId: string, body: UpdateLoopSettingsBody): Promise<LoopDetail>
  setLoopEnabled(loopId: string, enabled: boolean): Promise<LoopSummary>
  stopLoopNow(loopId: string): Promise<LoopSummary>
  wakeLoop(loopId: string, note?: string): Promise<LoopSummary>
  sleepLoop(loopId: string): Promise<LoopSummary>
  runLoopNow(loopId: string): Promise<LoopSummary>
  pauseAllLoops(): Promise<LoopSummary[]>
  archiveLoop(loopId: string): Promise<LoopSummary>
  resolveLoopDecision(loopId: string, decisionId: string, resolution: { answer?: string; ignore: boolean }): Promise<LoopDetail>
  /** The Loop batches: one gRPC call each, one result per item in input order. */
  createLoops(bodies: CreateLoopBody[]): Promise<HeroBatchResult[]>
  setLoopsEnabled(items: { loopId: string; enabled: boolean }[]): Promise<HeroBatchResult[]>
  runLoopsNow(loopIds: string[]): Promise<HeroBatchResult[]>
  wakeLoops(items: { loopId: string; note?: string }[]): Promise<HeroBatchResult[]>
  sleepLoops(loopIds: string[]): Promise<HeroBatchResult[]>
  archiveLoops(loopIds: string[]): Promise<HeroBatchResult[]>
  resolveLoopDecisions(items: { loopId: string; decisionId: string; answer?: string; ignore: boolean }[]): Promise<HeroBatchResult[]>
  /** An empty note removes the held one. */
  setLoopNextRoundNote(loopId: string, note: string): Promise<LoopDetail>
  listLoopRounds(loopId: string, page?: number, pageSize?: number): Promise<LoopRoundPage>
  getRepositorySelectionHistory(): Promise<RepositorySelectionEntry[]>
  /** Reads the release notes of the server package. A server started outside a package answers NotFound. */
  getReleaseNotes(): Promise<ReleaseNotes>
  recordRepositorySelections(input: { projectKey: string; taskType?: string; paths: string[] }): Promise<RepositorySelectionEntry[]>
  importRepositorySelections(entries: RepositorySelectionEntry[]): Promise<RepositorySelectionEntry[]>
  /** The unread sessions, newest event first. */
  listUnreadSessions(): Promise<UnreadSession[]>
  /** Marks a session read. A session that is read already, or does not exist, changes nothing. */
  markSessionRead(sessionId: string): Promise<void>
  // The session cleanup batches: 1 to 1000 entries in one call, each succeeding or failing on its own, results in entry order.
  deleteSessions(entries: { sessionId: string; deleteFiles: boolean }[]): Promise<SessionBatchResult[]>
  archiveChats(sessionIds: string[]): Promise<SessionBatchResult[]>
  markSessionsRead(sessionIds: string[]): Promise<SessionBatchResult[]>
  setSessionPortraitVisibilities(entries: { sessionId: string; visibility?: string }[]): Promise<SessionBatchResult[]>
  cancelPendingMessages(entries: { sessionId: string; queueIndex: number }[]): Promise<SessionBatchResult[]>
  cancelScheduledMessages(entries: { sessionId: string; scheduledMessageId: string }[]): Promise<SessionBatchResult[]>
  /** Sets the session's portrait choice (`show` or `hide`); an absent value clears it. */
  setSessionPortraitVisibility(sessionId: string, visibility?: string): Promise<PCode_Models_SessionResponseDto>
  /** `nextCursor` is set when a paged request has more sessions. */
  listSessions(input: ListSessionsInput): Promise<PCode_Application_Contracts_Dto_SessionListResponseDto & { nextCursor?: string }>
  getSession(sessionId: string): Promise<PCode_Models_SessionResponseDto>
  /** Reads one page of a session's messages through the `GetSessionMessages` RPC. */
  getSessionMessages(sessionId: string, options?: SessionMessagesInput): Promise<PCode_Application_Contracts_Dto_MessageListResponseDto>
  /** Reads the continuation text of a session through `GetSessionContinuation`. Read-only; the backend may summarize the conversation. */
  getSessionContinuation(sessionId: string, input: SessionContinuationInput): Promise<SessionContinuationResponseDto>
  /** Reads the telemetry record of one session through `GetSessionTelemetry`. Read-only. */
  getSessionTelemetry(sessionId: string): Promise<SessionTelemetryReadDto>
  /** Lists telemetry summaries in a start-time range through `ListSessionTelemetry`. Read-only. */
  listSessionTelemetry(input: SessionTelemetryListInput): Promise<SessionTelemetryListDto>
  /** Reads every full telemetry record in a start-time range through `ExportSessionTelemetry`. Read-only. */
  exportSessionTelemetry(input: SessionTelemetryRangeInput): Promise<SessionTelemetryExportDto>
  createProposalSession(requestBody: CreateProposalSessionBody): Promise<PCode_Models_SessionResponseDto>
  createChatSession(requestBody: CreateChatSessionBody): Promise<PCode_Models_SessionResponseDto>
  /** Creates a session from a HagiTask preset task id or prompt id. The backend validates the structured input. */
  createHagiTaskSession(requestBody: PCode_Web_Controllers_CreateHagiTaskSessionRequest): Promise<PCode_Models_SessionResponseDto>
  /** Lists the creation schema summary of every active HagiTask. */
  listHagiTaskSchemas(): Promise<PCode_Web_Controllers_PresetTaskSchemaSummaryDto[]>
  /** Reads the full HagiTask catalog (active and disabled items). */
  getHagiTaskCatalog(): Promise<PresetTaskCatalogResponseDto>
  /** Runs the backend prerequisite check for one HagiTask. */
  checkHagiTaskRequirements(presetTaskId: string): Promise<PresetTaskRequirementCheckResponseDto>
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
  /** Changes one Hero through `UpdateHero` with a patch; the server reads the Hero and applies only what the patch sets. */
  patchHero(patch: HeroUpdateBatchInput): Promise<HeroRecordDto>
  /** Creates many Heroes through the `items` form of `BatchCreateHeroes`; results follow the order of the items. */
  createHeroes(items: HeroCreateBatchInput[]): Promise<HeroBatchResult[]>
  /** Changes many Heroes through `UpdateHeroes`; the server reads each Hero and applies only what its item sets. */
  updateHeroes(items: HeroUpdateBatchInput[]): Promise<HeroBatchResult[]>
  /** Deletes many Heroes, each named by id or name, through `DeleteHeroes`. */
  deleteHeroes(heroes: string[]): Promise<HeroBatchResult[]>
  /** The model batches of `hero.v2.HeroSettingsService`. */
  createHeroModels(items: Record<string, unknown>[]): Promise<HeroBatchResult[]>
  updateHeroModels(items: { modelId: string; body: Record<string, unknown> }[]): Promise<HeroBatchResult[]>
  deleteHeroModels(items: { modelId: string; agentCliId: string }[]): Promise<HeroBatchResult[]>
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
   * The skill, User Skill Base, Skill Kit and Hero skill batches: one RPC each, a result for every item in item order. A `kit`
   * is a Skill Kit name or id, resolved by the server.
   */
  trainHeroesSkills(items: { hero: string; changes: HeroSkillChangeInput[]; resetAll: boolean }[]): Promise<HeroBatchResult[]>
  setSkillAvailabilities(items: { slug: string; enabled: boolean; skillKit: string }[]): Promise<HeroBatchResult[]>
  setUserSkillsEnabled(items: { baseId: string; skillSlug: string; enabled: boolean }[]): Promise<HeroBatchResult[]>
  addUserSkillBases(items: { path: string; label?: string }[]): Promise<HeroBatchResult[]>
  removeUserSkillBases(baseIds: string[]): Promise<HeroBatchResult[]>
  rescanUserSkillBases(baseIds: string[]): Promise<HeroBatchResult[]>
  setUserSkillBasesExcludedFolders(items: { baseId: string; folders: string[] }[]): Promise<HeroBatchResult[]>
  setUserSkillBasesRoutingRules(items: { baseId: string; rules: UserSkillRoutingRuleDto[] }[]): Promise<HeroBatchResult[]>
  createSkillKits(items: { name: string }[]): Promise<HeroBatchResult[]>
  renameSkillKits(items: { kit: string; name: string }[]): Promise<HeroBatchResult[]>
  deleteSkillKits(items: { kit: string; confirmedBoundHeroCount?: number }[]): Promise<HeroBatchResult[]>
  setSkillKitsBaseSkills(items: SkillKitBaseSkillsChange[]): Promise<HeroBatchResult[]>
  setSkillKitsLoadForEveryHero(items: { kit: string; loadsForEveryHero: boolean }[]): Promise<HeroBatchResult[]>
  putSkillKitFiles(items: { kit: string; name: string; content: Uint8Array }[]): Promise<HeroBatchResult[]>
  deleteSkillKitFiles(items: { kit: string; name: string }[]): Promise<HeroBatchResult[]>
  /** Adds to or removes from a kit's manual base skills through `SetSkillKitBaseSkills`; the server reads the stored list. */
  changeSkillKitBaseSkills(kitId: string, mode: "add" | "remove", baseSkills: SkillKitBaseSkillInputDto[]): Promise<SkillKitDto>
  /**
   * Adds user metadata entries to an existing session through the `AddSessionUserMetadata` RPC. Stored entries never change:
   * a key stored with another value is refused (InvalidArgument), a key stored with the same value changes nothing.
   */
  addSessionUserMetadata(sessionId: string, entries: SessionMetadataMap): Promise<PCode_Models_SessionResponseDto>
  deleteSession(sessionId: string, deleteFiles?: boolean): Promise<PCode_Application_Contracts_Dto_SimpleMessageResponseDto>
  sendMessage(sessionId: string, requestBody: PCode_Web_Controllers_PostMessageRequest): Promise<PCode_Application_Contracts_Dto_PostMessageResponseDto>
  /** Hands the content to the session's running task through the `SteerSession` RPC. One call; the outcome is `steered` or `queued`. */
  steerSession(sessionId: string, requestBody: PCode_Application_Contracts_Dto_SessionSteerRequestDto): Promise<PCode_Application_Contracts_Dto_SessionSteerResponseDto>
  /** Cancels an active session run through `CancelSession`. */
  cancelSession(sessionId: string): Promise<CancelSessionDto>
  pauseSession(sessionId: string): Promise<PauseSessionDto>
  /** Reads the session's processing, queued, and scheduled message status. */
  getSessionProcessingStatus(sessionId: string): Promise<ProcessingStatusDto>
  /** Cancels one queued message at `queueIndex`. */
  cancelPendingMessage(sessionId: string, queueIndex: number): Promise<CancelPendingMessageDto>
  /** Cancels one scheduled message by id. */
  cancelScheduledMessage(sessionId: string, scheduledMessageId: string): Promise<CancelScheduledMessageDto>
  /** Steers a queued message into the running turn. */
  steerQueuedMessage(sessionId: string, queueIndex: number, executionMessageId: string): Promise<QueuedMessageSteerResponseDto>
  /** Reads a one-time snapshot of the session's process tree. */
  getSessionProcessTree(sessionId: string): Promise<SessionProcessTreeSnapshotDto>
  /** Terminates a process or process subtree owned by the session. */
  terminateSessionProcess(sessionId: string, pid: number, startedAtUtc: string, scope?: string): Promise<SessionProcessTerminateResultDto>
  /** Reads recently modified files in a session workspace. */
  getSessionChangedFiles(sessionId: string): Promise<SessionChangedFilesDto>
  /** Reads the Git diff of one changed file in a session workspace. */
  getSessionFileDiff(sessionId: string, path: string, fullFile?: boolean): Promise<SessionFileDiffDto>
  /** Opens a session path in the file manager or VS Code of the machine the backend runs on. */
  openSessionLocalPath(sessionId: string, path: string, mode: string): Promise<void>
  /** Reads an OpenSpec file inside a proposal session workspace. */
  getSessionOpenSpecFile(sessionId: string, relativePath: string): Promise<OpenSpecFileResponseDto>
  /** Optimizes the proposal description and, in the same backend step, the proposal title and name. */
  optimizeProposal(sessionId: string, requestBody: PCode_Web_Controllers_OptimizeProposalRequest): Promise<PCode_Application_Contracts_Dto_ProposalOptimizationBundleResponseDto>
  generateProposal(sessionId: string, requestBody: PCode_Application_Contracts_Dto_GenerateProposalRequestDto): Promise<PCode_Application_Contracts_Dto_SimpleMessageResponseDto>
  executeProposal(sessionId: string, requestBody?: PCode_Application_Contracts_Dto_ExecuteProposalRequestDto): Promise<PCode_Application_Contracts_Dto_SimpleMessageResponseDto>
  archiveProposal(sessionId: string, requestBody?: PCode_Application_Contracts_Dto_ArchiveSessionRequestDto): Promise<PCode_Models_SessionResponseDto>
  completeProposal(sessionId: string): Promise<PCode_Models_SessionResponseDto>
  validateProposalStart(sessionId: string): Promise<ValidationResultDto>
  validateProposalExecute(sessionId: string): Promise<ValidationResultDto>
  validateProposalArchive(sessionId: string): Promise<ValidationResultDto>
  listUnlinkedOpenSpecChanges(projectId: string): Promise<UnlinkedOpenSpecChangesListDto>
  getUnlinkedOpenSpecChangeFile(projectId: string, changeName: string, filePath: string): Promise<UnlinkedOpenSpecChangeFileDto>
  importOpenSpecChanges(projectId: string, changeNames: string[]): Promise<ImportOpenSpecChangesResultDto>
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
  /** Reads one repository of a project with its `.hagicode/project.yaml` manifest. An empty `repository` selects the project's own repository. */
  getProjectRepository(projectId: string, repository?: string): Promise<ProjectRepositoryDetailDto>
  /** Saves the name, icon and Skill Kits of a repository's `.hagicode/project.yaml` and returns the repository. */
  updateProjectRepositoryManifest(projectId: string, repository: string | undefined, manifest: ProjectRepositoryManifestUpdate): Promise<ProjectRepositoryDetailDto>
  /** Lists the OpenSpec sources of a project (its root and any child repository with an openspec folder). Read-only. */
  getOpenSpecOverview(projectId: string): Promise<OpenSpecSourceDto[]>
  /** Lists the changes of one OpenSpec source, newest page first as the backend orders them. Read-only. */
  listOpenSpecChangeHistory(input: { projectId: string; sourceId: string; status?: OpenSpecChangeStatus; query?: string; pageSize?: number; pageToken?: string }): Promise<OpenSpecChangeHistoryDto>
  /** Lists the files of one change folder with its artifacts and task progress. Read-only. */
  getOpenSpecChangeFiles(input: { projectId: string; sourceId: string; changeName: string; isArchived: boolean; folderName?: string }): Promise<OpenSpecChangeFilesDto>
  /** Lists the main specs of one OpenSpec source. Read-only. */
  listOpenSpecSpecs(projectId: string, sourceId: string): Promise<OpenSpecSpecEntryDto[]>
  /** Reads one OpenSpec Markdown document. A missing file returns `exists` false with empty text. */
  getOpenSpecDocument(input: { projectId: string; sourceId: string; scope: OpenSpecDocumentScopeName; name: string; relativePath?: string; folderName?: string }): Promise<OpenSpecDocumentDto>
  /** Projects the planned firings of a project's clock triggers inside a time range. Never writes or fires. */
  listCadenceSchedule(input: { projectId: string; from: string; to: string; maxPerTrigger?: number }): Promise<ScheduleResultDto>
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
  /** Lists the Cadence triggers of a project, and the trigger files that could not be used. */
  listCadenceTriggers(projectId: string): Promise<CadenceTriggerList>
  getCadenceTrigger(projectId: string, id: string): Promise<CadenceTrigger>
  /** Creates a trigger from a document. The server sets the schema version and the project id. */
  createCadenceTrigger(projectId: string, body: unknown): Promise<CadenceTrigger>
  /** Replaces a whole trigger, bindings included. */
  updateCadenceTrigger(projectId: string, id: string, body: unknown): Promise<CadenceTrigger>
  deleteCadenceTrigger(projectId: string, id: string): Promise<void>
  setCadenceTriggerEnabled(projectId: string, id: string, enabled: boolean): Promise<CadenceTrigger>
  /** Adds one binding under the project gate; other bindings are not overwritten. */
  bindCadenceTask(projectId: string, id: string, hagiTaskId: string, enabled?: boolean): Promise<CadenceTrigger>
  unbindCadenceTask(projectId: string, id: string, hagiTaskId: string): Promise<CadenceTrigger>
  listCadenceBindings(projectId: string, id: string): Promise<CadenceBindingView[]>
  /** Fires the trigger now, outside its schedule. */
  fireCadenceTrigger(projectId: string, id: string): Promise<CadenceTriggerFireResult>
  /**
   * The batch writes of triggers: one call, all or nothing, results in input order. The server refuses the whole batch at the first
   * entry it refuses and names it.
   */
  createCadenceTriggers(projectId: string, bodies: unknown[]): Promise<CadenceTrigger[]>
  updateCadenceTriggers(projectId: string, entries: { id: string; body: unknown }[]): Promise<CadenceTrigger[]>
  deleteCadenceTriggers(projectId: string, ids: string[]): Promise<string[]>
  setCadenceTriggersEnabled(projectId: string, ids: string[], enabled: boolean): Promise<CadenceTrigger[]>
  bindCadenceTasks(projectId: string, entries: { id: string; hagiTaskId: string; enabled?: boolean }[]): Promise<CadenceTrigger[]>
  unbindCadenceTasks(projectId: string, entries: { id: string; hagiTaskId: string }[]): Promise<CadenceTrigger[]>
  /** Reads the firing log, newest first. */
  listCadenceFirings(input: ListCadenceFiringsInput): Promise<CadenceFiringPage>
  /** Confirms a firing that waits for manual confirmation. A refusal (not waiting, expired, a gate no longer passes) is an error and the firing stays waiting. */
  confirmCadenceFiring(projectId: string, firingId: string): Promise<CadenceFiringActionResult>
  /** Cancels a firing that waits for manual confirmation. A firing that is not waiting is an error. */
  cancelCadenceFiring(projectId: string, firingId: string): Promise<CadenceFiringActionResult>
  listCadenceTasks(projectId: string): Promise<CadenceTaskDefinitionList>
  getCadenceTask(projectId: string, id: string): Promise<CadenceTaskDefinition>
  createCadenceTask(projectId: string, body: unknown): Promise<CadenceTaskDefinitionSaveResult>
  updateCadenceTask(projectId: string, id: string, body: unknown): Promise<CadenceTaskDefinitionSaveResult>
  deleteCadenceTask(projectId: string, id: string): Promise<void>
  /** The batch writes of HagiTask definitions, with the rules of the trigger batches. */
  createCadenceTasks(projectId: string, bodies: unknown[]): Promise<CadenceTaskDefinitionSaveResult[]>
  updateCadenceTasks(projectId: string, entries: { id: string; body: unknown }[]): Promise<CadenceTaskDefinitionSaveResult[]>
  deleteCadenceTasks(projectId: string, ids: string[]): Promise<string[]>
  /** Creates one HagiTask session from the definition by hand. The definition is not changed. */
  runCadenceTask(projectId: string, id: string): Promise<CadenceTaskDefinitionRunResult>
  /** The call a decider session makes to fire a bound HagiTask definition of its own trigger. A refusal is a normal result. */
  cadenceDeciderFire(input: CadenceDeciderFireInput): Promise<CadenceDeciderFireResult>
  listVaults(): Promise<PCode_Application_Contracts_Dto_VaultListResponseDto>
  createVault(requestBody: PCode_Application_Contracts_Dto_CreateVaultRequestDto): Promise<PCode_Application_Contracts_Dto_VaultItemDto>
  updateVault(id: string, requestBody: PCode_Application_Contracts_Dto_UpdateVaultRequestDto): Promise<PCode_Application_Contracts_Dto_VaultItemDto>
  deleteVault(id: string, deleteLocalFiles?: boolean): Promise<PCode_Application_Contracts_Dto_DeleteVaultResponseDto>
  listVaultFiles(id: string, path?: string): Promise<PCode_Application_Contracts_Dto_VaultFileListResponseDto>
  previewVaultFile(id: string, path: string): Promise<PCode_Application_Contracts_Dto_VaultFilePreviewResponseDto>
  archiveChat(sessionId: string): Promise<PCode_Application_Contracts_Dto_SimpleMessageResponseDto>
  listLocalSkills(options?: ListLocalSkillsInput): Promise<LocalSkillInventoryDto>
  /** Reads full details and markdown body of one built-in skill by slug. */
  getBuiltInSkillDetail(slug: string): Promise<BuiltInSkillDetailDto>
  /** Lists all registered User Skill Bases and their scanned skills. */
  listUserSkillBases(): Promise<UserSkillBaseListResultDto>
  /** Registers a directory as a User Skill Base. */
  addUserSkillBase(path: string, label?: string): Promise<UserSkillBaseResultDto>
  /** Removes a registered User Skill Base by id. */
  removeUserSkillBase(baseId: string): Promise<RemoveUserSkillBaseResultDto>
  /** Rescans a User Skill Base by id. */
  rescanUserSkillBase(baseId: string): Promise<UserSkillBaseResultDto>
  /** Replaces excluded folders of a User Skill Base. */
  setUserSkillBaseExcludedFolders(baseId: string, folders: string[]): Promise<UserSkillBaseResultDto>
  /** Replaces routing rules of a User Skill Base. */
  setUserSkillBaseRoutingRules(baseId: string, rules: UserSkillRoutingRuleDto[]): Promise<UserSkillBaseResultDto>
  /** Enables or disables one user skill inside a base. */
  setUserSkillEnabled(baseId: string, skillSlug: string, enabled: boolean): Promise<SetUserSkillEnabledResultDto>
  /** Turns one built-in skill on or off. A failed result (for example an unknown slug) is returned with `succeeded` false. */
  setBuiltInSkillAvailability(requestBody: PCode_Application_Contracts_Dto_SetBuiltInSkillAvailabilityRequestDto): Promise<PCode_Application_Contracts_Dto_SetBuiltInSkillAvailabilityResultDto>
  /** Turns one Self Evolution Skill on or off by slug. A failed result is returned with `succeeded` false. */
  setSelfEvolutionSkillAvailability(requestBody: SelfEvolutionSkillAvailabilityRequestDto): Promise<SelfEvolutionSkillAvailabilityResultDto>
  /** Lists the Global Skill Kit followed by every custom Skill Kit. */
  listSkillKits(): Promise<SkillKitDto[]>
  /** Creates a custom Skill Kit with the given name. */
  createSkillKit(name: string): Promise<SkillKitDto>
  /** Renames a custom Skill Kit, keeping its id. */
  renameSkillKit(kitId: string, name: string): Promise<SkillKitDto>
  /** Deletes a custom Skill Kit. Pass `confirmedBoundHeroCount` when Heroes are bound to it. */
  deleteSkillKit(kitId: string, confirmedBoundHeroCount?: number): Promise<void>
  /** Writes one kit file (`kit.json`, `icon.avif` or `README.md`) of a scan Kit and returns the Kit. */
  putSkillKitFile(kitId: string, name: string, content: Uint8Array): Promise<SkillKitDto>
  /** Reads one kit file of a scan Kit. */
  getSkillKitFile(kitId: string, name: string): Promise<{ name: string; content: Uint8Array }>
  /** Deletes one kit file of a scan Kit and returns the Kit. */
  deleteSkillKitFile(kitId: string, name: string): Promise<SkillKitDto>
  /** Replaces the manual base skill references of a custom Skill Kit. */
  setSkillKitBaseSkills(kitId: string, baseSkills: SkillKitBaseSkillInputDto[]): Promise<SkillKitDto>
  /** Turns on or off loading a Skill Kit for every Hero, through `SetSkillKitLoadsForEveryHero`. */
  setSkillKitLoadsForEveryHero(kitId: string, loadsForEveryHero: boolean): Promise<SkillKitDto>
  /** Lists the loadable skills of the given Skill Kits, one section per kit in request order. No ids means the Global Skill Kit. */
  listSkillKitSkills(kitIds?: string[]): Promise<SkillKitSkillSectionDto[]>
  /** Reads the single set of Self Evolution review settings. */
  getEvolutionSettings(): Promise<SkillKitEvolutionSettingsDto>
  /** Saves the single set of Self Evolution review settings and returns the saved values. */
  setEvolutionSettings(settings: SkillKitEvolutionSettingsDto): Promise<SkillKitEvolutionSettingsDto>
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

  // ----- Quota dispatch (`hagicode.coordination.v1.QuotaDispatchService`, `hagi quota`). -----

  /** The quota and policy per agent type, the sessions with their effective rule (current ones when the list is empty) and the live commands. */
  getQuotaOverview(sessionIds: string[]): Promise<QuotaOverview>
  updateQuotaSessionPolicies(body: UpdateQuotaSessionPoliciesBody): Promise<QuotaSessionRow[]>
  sendQuotaCommand(body: SendQuotaCommandBody): Promise<QuotaCommandResult>
  /** Returns the ids of the commands that were live and are now ended. */
  endQuotaCommands(commandIds: string[]): Promise<string[]>
  /** Replaces the default policy of one agent type, pause line included. */
  updateQuotaAgentPolicy(body: UpdateQuotaAgentPolicyBody): Promise<QuotaAgentPolicy>
  /** What sending the command would do; nothing is saved or sent. */
  previewQuotaCommand(body: PreviewQuotaCommandBody): Promise<QuotaCommandPreview>
  listQuotaCommandTemplates(): Promise<QuotaCommandTemplate[]>
  saveQuotaCommandTemplate(body: QuotaCommandTemplate): Promise<QuotaCommandTemplate>
  /** False when no template had the id. */
  deleteQuotaCommandTemplate(id: string): Promise<boolean>
  /** Newest first. */
  listQuotaDispatchRecords(input: ListQuotaRecordsInput): Promise<QuotaDispatchRecord[]>
  listQuotaResourceWaits(): Promise<QuotaResourceWait[]>

  // ----- Session event subscriptions (`hagicode.coordination.v1.SessionEventService`, `hagi agent event`). -----

  /** The event catalog the server serves: type names, descriptions and parameter schemas. The CLI renders it as returned. */
  listSessionEventTypes(): Promise<SessionEventType[]>
  /** Subscribes the session in HAGI_SESSION_ID (sent as X-Hagi-Session). */
  subscribeSessionEvent(body: SubscribeSessionEventBody): Promise<SessionEventSubscribeResult>
  /** The subscriptions of the session in HAGI_SESSION_ID, with their recent deliveries. */
  listSessionEventSubscriptions(): Promise<SessionEventSubscription[]>
  unsubscribeSessionEvent(subscriptionId: string): Promise<SessionEventSubscription>
  emitSessionSignal(body: { name: string; data?: string }): Promise<EmitSignalResult>
  getSessionEventDelivery(deliveryId: string): Promise<SessionEventDelivery>
  /** Reports a commit made by `hagi commit`, so that commit.completed subscriptions can match it. `repo` is relative to the project root. */
  reportCommit(body: { repo: string; commitSha: string }): Promise<ReportCommitResult>
  /** Announces a server restart `delaySeconds` from now (1 to 86400). The server does not restart itself; system.restarting subscribers get a notice. */
  announceRestart(body: AnnounceRestartBody): Promise<AnnounceRestartResult>

  // ----- Resource leases (`hagicode.coordination.v1.ResourceService`, `hagi agent resource`). -----

  /** Asks for the resources of a request: a Held lease when they are free, otherwise a Queued lease with its place. */
  acquireResourceLease(input: AcquireResourceInput): Promise<AcquiredResourceLeaseDto>
  /** Reads a lease. `waitSeconds` long-polls; `signal` cancels the call. */
  getResourceLease(input: GetResourceLeaseInput, signal?: AbortSignal): Promise<ResourceLeaseViewDto>
  /** The heartbeat of a lease; `memoryCurrentBytes` is the run's task-scope reading when it could be read. */
  renewResourceLease(input: RenewResourceLeaseInput, signal?: AbortSignal): Promise<ResourceLeaseDto>
  /** Gives the resources back or leaves the queue. Releasing a lease that is already gone is not an error. */
  releaseResourceLease(input: ResourceLeaseInput): Promise<ResourceLeaseDto>
  /** Records one finished run; the answer names an earlier successful run with the same fingerprint, when there is one. */
  completeResourceRun(input: CompleteResourceRunInput): Promise<CompleteResourceRunDto>
  /** The definitions that apply to a project or working directory, with the pools and the invalid definition files of this machine. */
  listResources(input?: ListResourcesInput): Promise<ListResourcesDto>
  /** One definition with its history: the suggested memory, the run-time estimates and the report fields. */
  getResource(input: GetResourceInput): Promise<ResourceDefinitionDto>
  /** Registers a host or global resource; it stays pending until it is confirmed on the web page. */
  registerResource(input: RegisterResourceInput): Promise<ResourceDefinitionDto>
  /** The pools, held leases and queue of this machine. Also maps each lease ID to its resource keys. */
  getResourceSchedulerSnapshot(): Promise<ResourceSchedulerSnapshotDto>
  /** Adds the fields the applicant reports about a lease; the server names the fields it does not declare. */
  reportResourceRun(input: ReportRunInput): Promise<ReportRunDto>
  /** The finished runs of one resource, newest first, with the suggestion and the estimates computed from them. */
  listResourceRuns(input: ListRunsInput): Promise<ListRunsDto>

  // ----- Backlog (`hagicode.project.v1.BacklogService`). Writes return their result; a refused rule is thrown. -----

  /** The read-only brief for the caller: the active milestones, the caller's items, the suggested next items, what is due and what needs a look. */
  getBacklogBrief(actor: BacklogActorInput): Promise<BacklogBriefDto>
  listBacklogItems(input?: BacklogItemListInput): Promise<BacklogItemDto[]>
  getBacklogItem(itemId: string): Promise<BacklogItemDetailDto>
  /** The items that link to, or are responsible through, the given proposal or session. */
  listBacklogItemsByReference(kind: string, id: string): Promise<BacklogReferenceMatchDto[]>
  listBacklogMilestones(includeArchived?: boolean): Promise<BacklogMilestoneDto[]>
  getBacklogSettings(): Promise<BacklogSettingsDto>
  listBacklogFeed(input: BacklogFeedInput): Promise<BacklogEventDto[]>
  /** Checks the Backlog files and reports what it finds. It never writes. */
  checkBacklog(): Promise<BacklogCheckReportDto>

  createBacklogMilestone(input: CreateBacklogMilestoneInput): Promise<BacklogMilestoneWriteDto>
  createBacklogMilestones(inputs: CreateBacklogMilestoneInput[]): Promise<BacklogMilestoneWriteDto[]>
  updateBacklogMilestone(input: UpdateBacklogMilestoneInput): Promise<BacklogMilestoneWriteDto>
  updateBacklogMilestones(inputs: UpdateBacklogMilestoneInput[]): Promise<BacklogMilestoneWriteDto[]>
  setBacklogMilestoneStatus(input: SetBacklogMilestoneStatusInput): Promise<BacklogMilestoneWriteDto>
  setBacklogMilestoneStatuses(inputs: SetBacklogMilestoneStatusInput[]): Promise<BacklogMilestoneWriteDto[]>
  archiveBacklogMilestone(input: BacklogMilestoneArchiveInput): Promise<BacklogMilestoneWriteDto>
  archiveBacklogMilestones(inputs: BacklogMilestoneArchiveInput[]): Promise<BacklogMilestoneWriteDto[]>
  unarchiveBacklogMilestone(input: BacklogMilestoneArchiveInput): Promise<BacklogMilestoneWriteDto>
  unarchiveBacklogMilestones(inputs: BacklogMilestoneArchiveInput[]): Promise<BacklogMilestoneWriteDto[]>

  createBacklogItem(input: CreateBacklogItemInput): Promise<BacklogItemWriteDto>
  createBacklogItems(inputs: CreateBacklogItemInput[]): Promise<BacklogItemWriteDto[]>
  updateBacklogItem(input: UpdateBacklogItemInput): Promise<BacklogItemWriteDto>
  updateBacklogItems(inputs: UpdateBacklogItemInput[]): Promise<BacklogItemWriteDto[]>
  rankBacklogItem(input: RankBacklogItemInput): Promise<BacklogItemWriteDto>
  rankBacklogItems(inputs: RankBacklogItemInput[]): Promise<BacklogItemWriteDto[]>
  setBacklogItemStatus(input: SetBacklogItemStatusInput): Promise<BacklogItemWriteDto>
  setBacklogItemStatuses(inputs: SetBacklogItemStatusInput[]): Promise<BacklogItemWriteDto[]>
  assignBacklogItem(input: AssignBacklogItemInput): Promise<BacklogItemWriteDto>
  assignBacklogItems(inputs: AssignBacklogItemInput[]): Promise<BacklogItemWriteDto[]>
  /** Takes the item for the caller. A refused claim (archived, closed or owned) is a result with `succeeded` false. */
  claimBacklogItem(input: ClaimBacklogItemInput): Promise<BacklogClaimDto>
  claimBacklogItems(inputs: ClaimBacklogItemInput[]): Promise<BacklogClaimDto[]>
  closeBacklogItem(input: CloseBacklogItemInput): Promise<BacklogItemWriteDto>
  closeBacklogItems(inputs: CloseBacklogItemInput[]): Promise<BacklogItemWriteDto[]>
  reopenBacklogItem(input: ReopenBacklogItemInput): Promise<BacklogItemWriteDto>
  reopenBacklogItems(inputs: ReopenBacklogItemInput[]): Promise<BacklogItemWriteDto[]>
  archiveBacklogItem(input: BacklogItemArchiveInput): Promise<BacklogItemWriteDto>
  archiveBacklogItems(inputs: BacklogItemArchiveInput[]): Promise<BacklogItemWriteDto[]>
  unarchiveBacklogItem(input: BacklogItemArchiveInput): Promise<BacklogItemWriteDto>
  unarchiveBacklogItems(inputs: BacklogItemArchiveInput[]): Promise<BacklogItemWriteDto[]>
  linkBacklogItem(input: BacklogItemLinkInput): Promise<BacklogItemWriteDto>
  linkBacklogItems(inputs: BacklogItemLinkInput[]): Promise<BacklogItemWriteDto[]>
  unlinkBacklogItem(input: BacklogItemLinkInput): Promise<BacklogItemWriteDto>
  unlinkBacklogItems(inputs: BacklogItemLinkInput[]): Promise<BacklogItemWriteDto[]>
  /** Adopts a proposal that is not in the item system yet, and returns the new item. */
  adoptBacklogProposal(input: AdoptBacklogProposalInput): Promise<BacklogItemDto>
  /** Creates a proposal or a session for the item and links it as the responsible party. */
  handBacklogItemToAgent(input: HandBacklogItemToAgentInput): Promise<BacklogHandToAgentWriteDto>

  updateBacklogSettings(input: UpdateBacklogSettingsInput): Promise<BacklogSettingsWriteDto>

  // Batch 2 extensions
  validateProjectBranch(projectId: string, branchName: string, repositoryPath?: string): Promise<Record<string, unknown>>
  validateProjectPath(path: string): Promise<Record<string, unknown>>
  scanGitRepositories(rootPath: string, maxDepth?: number, excludeHidden?: boolean): Promise<unknown[]>
  getProjectVaults(projectId: string): Promise<unknown[]>
  getProjectGitWatchStatus(projectId: string): Promise<Record<string, unknown>>
  listOpenSpecChanges(input: { projectId?: string; projectPath?: string }): Promise<Record<string, unknown>>
  countUnlinkedOpenSpecChanges(projectId: string): Promise<number>
  switchStoppedSessionAgent(sessionId: string, heroId: string): Promise<PCode_Models_SessionResponseDto>
  getTokenMonitorHistory(input: { from: string; to: string; pageSize?: number; pageToken?: string }): Promise<Record<string, unknown>>
  getTokenMonitorHourlyUsage(input: { from: string; to: string }): Promise<unknown[]>
  getTokenMonitorTimeOfDayRates(): Promise<Record<string, unknown>>
  /** Reads what the user did and what agents did from the backend's activity ledger. */
  listActivities(input: ListActivitiesInput): Promise<ActivityListsDto>
  getHeroBattleReport(date?: string): Promise<Record<string, unknown>>
  getGitConfig(): Promise<Record<string, unknown>>
  updateGitConfig(body: Record<string, unknown>): Promise<Record<string, unknown>>
  getGitStatus(input: { projectId?: string; repositoryPath?: string; forceRefresh?: boolean }): Promise<Record<string, unknown>>
  getGitBranch(projectId: string): Promise<Record<string, unknown>>
  /** Lists the changed files of a project's repository, staged and unstaged, with the reason of each. */
  getGitChangedFiles(input: { projectId: string; repositoryPath?: string }): Promise<GitChangedFilesResultDto>
  getRecentChangedRemotes(): Promise<unknown[]>
  stageGitFile(input: { projectId?: string; repositoryPath?: string; filePath: string }): Promise<Record<string, unknown>>
  unstageGitFile(input: { projectId?: string; repositoryPath?: string; filePath: string }): Promise<Record<string, unknown>>
  stageAllGitFiles(input: { projectId?: string; repositoryPath?: string }): Promise<Record<string, unknown>>
  unstageAllGitFiles(input: { projectId?: string; repositoryPath?: string }): Promise<Record<string, unknown>>
  commitGit(input: { projectId?: string; repositoryPath?: string; message: string; skipCi?: boolean }): Promise<Record<string, unknown>>
  pushGit(input: { projectId?: string; repositoryPath?: string }): Promise<Record<string, unknown>>
  pullGit(input: { projectId?: string; repositoryPath?: string }): Promise<Record<string, unknown>>
  rebaseGit(input: { projectId?: string; repositoryPath?: string }): Promise<Record<string, unknown>>
  pushGitBatch(input: { projectId?: string; repositoryPaths: string[] }): Promise<Record<string, unknown>>
  pullGitBatch(input: { projectId?: string; repositoryPaths: string[] }): Promise<Record<string, unknown>>
  rebaseGitBatch(input: { projectId?: string; repositoryPaths: string[] }): Promise<Record<string, unknown>>
  getMagpieConfiguration(): Promise<Record<string, unknown>>
  saveMagpieConfiguration(body: Record<string, unknown>): Promise<Record<string, unknown>>
  testMagpieConnection(): Promise<Record<string, unknown>>
  getMagpieStatus(): Promise<Record<string, unknown>>
  getMagpieCatalog(): Promise<Record<string, unknown>>
  refreshMagpieCatalog(executorId: string, body: Record<string, unknown>): Promise<Record<string, unknown>>
  getPlanningDirectionDefaults(): Promise<Record<string, unknown>>
  /** The planning direction catalog in a locale, through `ListPlanningDirections`. Read-only. */
  listPlanningDirections(locale?: string): Promise<PlanningDirection[]>
  updatePlanningDirectionDefaults(body: Record<string, unknown>): Promise<Record<string, unknown>>
  getAgentCliMetadata(): Promise<Record<string, unknown>>
  getHeroRealtimeDashboard(limit?: number): Promise<Record<string, unknown>>
  updateHeroAgentCliEnablement(agentCliId: string, isEnabled: boolean): Promise<{ id: string; isEnabled: boolean }>
  createHeroModel(body: Record<string, unknown>): Promise<Record<string, unknown>>
  updateHeroModel(modelId: string, body: Record<string, unknown>): Promise<Record<string, unknown>>
  syncHeroModel(modelId: string, body: { agentCliId: string; syncToken: string }): Promise<Record<string, unknown>>
  deleteHeroModel(modelId: string, agentCliId: string): Promise<Record<string, unknown>>
  getSpecialEmergencyTeam(): Promise<Record<string, unknown>>
  updateSpecialEmergencyTeam(body: { heroIds: string[]; expectedVersion?: number }): Promise<Record<string, unknown>>
  getDefaultHero(): Promise<Record<string, unknown>>
  setDefaultHero(heroId?: string): Promise<{ heroId: string | null }>
  listHeroScenarios(): Promise<unknown[]>
  listScenarioSelectableHeroes(): Promise<unknown[]>
  saveHeroScenarioRoster(scriptKey: string, body: { heroIds: string[]; expectedVersion?: number }): Promise<Record<string, unknown>>
  listHeroScenarioFavorites(): Promise<unknown[]>
  getHeroScenarioFavorite(id: string): Promise<Record<string, unknown>>
  createHeroScenarioFavorite(name: string, expectedLive?: Record<string, unknown>): Promise<Record<string, unknown>>
  renameHeroScenarioFavorite(id: string, name: string, expectedVersion: number): Promise<Record<string, unknown>>
  updateHeroScenarioFavorite(id: string, expectedVersion: number, expectedLive?: Record<string, unknown>): Promise<Record<string, unknown>>
  deleteHeroScenarioFavorite(id: string, expectedVersion: number): Promise<boolean>
  applyHeroScenarioFavorite(id: string, expectedVersion: number, expectedLive?: Record<string, unknown>): Promise<Record<string, unknown>>
  getSystemInfo(): Promise<Record<string, unknown>>
  getInstancePaths(): Promise<Record<string, unknown>>
  getVersionInfo(): Promise<Record<string, unknown>>
  getLatestVersion(channel?: string): Promise<Record<string, unknown>>
  getAvailableChannels(): Promise<unknown[]>
  getVersionsForChannel(channel?: string): Promise<unknown[]>
  getContainerSettings(): Promise<Record<string, unknown>>
  getDeploymentInfo(): Promise<Record<string, unknown>>

  // Batch 3 extensions
  getPathReferenceCandidates(): Promise<Record<string, unknown>>
  getProjectStandardWords(projectId: string, refresh?: boolean): Promise<Record<string, unknown>>
  getProjectStandardWordsManagement(projectId: string): Promise<Record<string, unknown>>
  saveProjectStandardWordsManagement(projectId: string, body: Record<string, unknown>): Promise<Record<string, unknown>>
  getProjectTextFiles(projectId: string, path?: string): Promise<Record<string, unknown>>
  getPromptLibrary(projectId: string): Promise<Record<string, unknown>>
  saveProjectPrompt(projectId: string, fileName: string, body: { frontMatter: string; body: string; expectedHash?: string }): Promise<Record<string, unknown>>
  deleteProjectPrompt(projectId: string, fileName: string, expectedHash?: string): Promise<Record<string, unknown>>
  createProjects(items: Record<string, unknown>[]): Promise<HeroBatchResult[]>
  patchProject(patch: ProjectPatchInput): Promise<Record<string, unknown>>
  updateProjects(items: ProjectPatchInput[]): Promise<HeroBatchResult[]>
  deleteProjects(ids: string[]): Promise<HeroBatchResult[]>
  createVaults(items: Record<string, unknown>[]): Promise<HeroBatchResult[]>
  patchVault(patch: VaultPatchInput): Promise<Record<string, unknown>>
  updateVaults(items: VaultPatchInput[]): Promise<HeroBatchResult[]>
  deleteVaults(items: { id: string; deleteLocalFiles: boolean }[]): Promise<HeroBatchResult[]>
  createFavorites(items: Record<string, unknown>[]): Promise<HeroBatchResult[]>
  updateFavorites(items: { id: string; catalogId: string; sessionId?: string; body: Record<string, unknown> }[]): Promise<HeroBatchResult[]>
  deleteFavorites(items: { id: string; catalogId: string; sessionId?: string }[]): Promise<HeroBatchResult[]>
  saveProjectPrompts(projectId: string, items: { fileName: string; frontMatter: string; body: string; expectedHash?: string }[]): Promise<HeroBatchResult[]>
  deleteProjectPrompts(projectId: string, items: { fileName: string; expectedHash: string }[]): Promise<HeroBatchResult[]>
  saveProjectPromptCollections(projectId: string, body: Record<string, unknown>): Promise<Record<string, unknown>>
  syncProjectPromptLibrary(projectId: string): Promise<Record<string, unknown>>
  listGlobalPrompts(tag?: string): Promise<unknown[]>
  refreshPromptImages(body: Record<string, unknown>): Promise<Record<string, unknown>>
  listDataSets(scope: Data.DataScope): Promise<Data.DataSetList>
  appendDataRecord(body: Data.AppendRecordBody): Promise<Data.AppendRecordResult>
  hasDataRecord(scope: Data.DataScope, name: string, key: string): Promise<{ found: boolean; record?: Data.DataRecord }>
  countDataRecords(body: Data.CountRecordsBody): Promise<{ count: number; skippedLines: number }>
  queryDataRecords(body: Data.QueryRecordsBody): Promise<Data.QueryRecordsResult>
  getDataState(scope: Data.DataScope, task: string): Promise<{ found: boolean; state?: Data.DataState }>
  setDataState(body: Data.SetStateBody): Promise<Data.DataState>
  listDataStateHistory(body: Data.ListStateHistoryBody): Promise<Data.StateHistory>
  upsertDataRow(body: Data.UpsertRowBody): Promise<{ created: boolean; row: Data.DataRow }>
  getDataRow(scope: Data.DataScope, table: string, key: string): Promise<{ found: boolean; row?: Data.DataRow }>
  deleteDataRow(body: Data.DeleteRowBody): Promise<{ deleted: boolean; row?: Data.DataRow }>
  queryDataRows(body: Data.QueryRowsBody): Promise<Data.QueryRowsResult>
  listDataRowHistory(body: Data.ListRowHistoryBody): Promise<Data.RowHistory>
  appendDataRecords(body: Data.AppendRecordsBody): Promise<{ items: Data.AppendRecordResult[] }>
  hasDataRecords(scope: Data.DataScope, name: string, keys: string[]): Promise<{ items: { found: boolean; record?: Data.DataRecord }[] }>
  upsertDataRows(body: Data.UpsertRowsBody): Promise<{ items: { created: boolean; row: Data.DataRow }[] }>
  getDataRows(scope: Data.DataScope, table: string, keys: string[]): Promise<{ items: { found: boolean; row?: Data.DataRow }[] }>
  deleteDataRows(body: Data.DeleteRowsBody): Promise<{ items: { deleted: boolean; row?: Data.DataRow }[] }>
  listRemoteSagas(projectId?: string): Promise<Record<string, unknown>>
  getRemoteSagaSummary(projectId: string, sagaId: string): Promise<Record<string, unknown>>
  getRemoteSagaFile(projectId: string, sagaId: string, kind: "goal" | "research" | "acceptance" | "progress"): Promise<Record<string, unknown>>
  listHagiTaskSources(): Promise<Record<string, unknown>>
  addHagiTaskSource(path?: string, displayName?: string): Promise<Record<string, unknown>>
  setHagiTaskSourceEnabled(sourceId: string, enabled: boolean): Promise<Record<string, unknown>>
  removeHagiTaskSource(sourceId: string): Promise<Record<string, unknown>>
  refreshHagiTaskSources(): Promise<Record<string, unknown>>
  updateHagiTaskSourceOrder(sourceIds: string[]): Promise<Record<string, unknown>>
  addHagiTaskSources(items: { path: string; displayName?: string }[]): Promise<HeroBatchResult[]>
  setHagiTaskSourcesEnabled(items: { sourceId: string; enabled: boolean }[]): Promise<HeroBatchResult[]>
  removeHagiTaskSources(sourceIds: string[]): Promise<HeroBatchResult[]>
  getCommunityGalleryIndex(refresh?: boolean): Promise<Record<string, unknown>>
  getCommunityGalleryDetail(taskId: string): Promise<Record<string, unknown>>
  installCommunityGalleryTask(taskId: string): Promise<Record<string, unknown>>
  upgradeCommunityGalleryTask(taskId: string): Promise<Record<string, unknown>>
  listCommunityPresets(): Promise<Record<string, unknown>>
  installCommunityPreset(body: Record<string, unknown>): Promise<Record<string, unknown>>
  setCommunityPresetEnabled(presetId: string, enabled: boolean): Promise<Record<string, unknown>>
  uninstallCommunityPreset(presetId: string): Promise<Record<string, unknown>>
  setCommunityPresetsEnabled(items: { presetId: string; enabled: boolean }[]): Promise<HeroBatchResult[]>
  uninstallCommunityPresets(presetIds: string[]): Promise<HeroBatchResult[]>
  refreshCommunityPresets(): Promise<{ refreshed: true }>
  correctProposalName(sessionId: string, newProposalName: string, correctionMethod?: string): Promise<Record<string, unknown>>
  updateSessionCessionId(sessionId: string): Promise<Record<string, unknown>>
  getDailyAchievements(): Promise<Record<string, unknown>>
  ingestAchievementEvent(body: Record<string, unknown>): Promise<Record<string, unknown>>
  getGlobalAchievements(): Promise<Record<string, unknown>>
  getUserPoints(): Promise<Record<string, unknown>>
  getAgentTemplateManifest(): Promise<Record<string, unknown>>
  getAgentTemplateTypeIndex(templateType: string, locale?: string): Promise<Record<string, unknown>>
  getAgentTemplateDetail(templateType: string, templateFileName: string): Promise<Record<string, unknown>>
  getCharacterTemplateManifest(): Promise<Record<string, unknown>>
  getCharacterTemplateDetail(templateFileName: string): Promise<Record<string, unknown>>
  getHistoricalTimeline(input: Record<string, unknown>): Promise<Record<string, unknown>>
  getHistoricalTimelineSamples(): Promise<Record<string, unknown>>
  getServerTime(): Promise<Record<string, unknown>>
  getGlobalCounters(): Promise<Record<string, unknown>>
  getConcurrencyStatus(): Promise<Record<string, unknown>>
  getConcurrencyLimit(): Promise<number>
  activateConcurrencyOverclock(): Promise<Record<string, unknown>>
  getDlcDebugState(dlcId?: string): Promise<Record<string, unknown>>
  updateDlcDebugState(body: { dlcId?: string; isDisabled?: boolean }): Promise<Record<string, unknown>>
  getDatabaseInfo(): Promise<Record<string, unknown>>
  getSaveCatalog(): Promise<Record<string, unknown>>
  activateSave(saveId: string): Promise<Record<string, unknown>>
  resetSystem(confirmation: string): Promise<Record<string, unknown>>
  cleanArchivedSessions(): Promise<Record<string, unknown>>
  getImageStorageOverview(): Promise<Record<string, unknown>>
  getMessageDatabaseOverview(): Promise<Record<string, unknown>>
  getFrontendConfig(): Promise<Record<string, unknown>>
  updateFrontendConfig(body: Record<string, unknown>): Promise<Record<string, unknown>>
  resetNotificationSettings(): Promise<Record<string, unknown>>
  getStandardPhrases(): Promise<Record<string, unknown>>
  updateStandardPhrases(body: Record<string, unknown>): Promise<Record<string, unknown>>
  listFavorites(catalogId: string, sessionId?: string): Promise<Record<string, unknown>>
  getFavorite(id: string, catalogId: string, sessionId?: string): Promise<Record<string, unknown>>
  createFavorite(body: Record<string, unknown>): Promise<Record<string, unknown>>
  updateFavorite(id: string, catalogId: string, sessionId: string | undefined, body: Record<string, unknown>): Promise<Record<string, unknown>>
  deleteFavorite(id: string, catalogId: string, sessionId?: string): Promise<{ deleted: true; id: string }>
  getQuickActionConfigs(): Promise<Record<string, unknown>>
  executeQuickAction(body: Record<string, unknown>): Promise<Record<string, unknown>>

  // Batch 4 parity extensions
  getDocsPresetIndex(): Promise<Record<string, unknown>>
  getDocsProviderPreset(presetType: string, providerFileName: string): Promise<Record<string, unknown>>
  streamInstallSkill(input: {
    id: string
    source: string
    skillSlug: string
    version?: string
    installTarget?: string
    skillBaseId?: string
  }): AsyncIterable<Record<string, unknown>>
  getVersionIndex(): Promise<Record<string, unknown>>
  validateChannelOrdering(channel: string): Promise<Record<string, unknown>>
  createDemoProject(): Promise<Record<string, unknown>>
  persistHagiInput(body: { content?: string; sourceContext?: string; timestamp?: string }): Promise<Record<string, unknown>>
  listSharedCustomAvatars(): Promise<unknown[]>
  /** The portrait of one avatar, or `undefined` when it has none. */
  getHeroAvatarPortrait(avatarId: string): Promise<HeroPortrait | undefined>
  deleteSharedCustomAvatar(avatarId: string): Promise<unknown[]>
  reorderSharedCustomAvatars(avatarIds: string[]): Promise<unknown[]>
  getHeroAvatarRotationSettings(): Promise<Record<string, unknown>>
  applyHeroAvatarRotation(body: Record<string, unknown>): Promise<unknown[]>
  getHeroAvatarCatalog(): Promise<Record<string, unknown>>
  setAvatarPluginEnablement(catalogKey: string, isEnabled: boolean): Promise<Record<string, unknown>>
  clearAgentCliIcon(id: string): Promise<{ id: string; cleared: true }>
  getSystemPromotes(): Promise<Record<string, unknown>>
  getVoiceReminderCatalog(): Promise<Record<string, unknown>>
  getChatProfile(): Promise<Record<string, unknown>>
  getSessionImages(sessionId: string): Promise<unknown[]>
  getImageInfo(sessionId: string, imageId: string): Promise<Record<string, unknown>>
  deleteImage(sessionId: string, imageId: string): Promise<boolean>
  getImageStorageFiles(query?: Record<string, unknown>): Promise<Record<string, unknown>>
  getImageStorageFileDetail(ownerId: string, imageId: string): Promise<Record<string, unknown>>
  deleteImageStorageFile(ownerId: string, imageId: string): Promise<Record<string, unknown>>
  deleteImageStorageFiles(query: Record<string, unknown>): Promise<Record<string, unknown>>
  getMessageDatabaseFiles(query?: Record<string, unknown>): Promise<Record<string, unknown>>
  getMessageDatabaseFileDetail(shardKey: string): Promise<Record<string, unknown>>
  validateMessageDatabaseFile(shardKey: string): Promise<Record<string, unknown>>
  deleteMessageDatabaseFile(shardKey: string): Promise<Record<string, unknown>>
  submitAdjutantReport(input: AdjutantReportInput): Promise<AdjutantReportView>
  listAdjutantReports(limit: number): Promise<AdjutantReportView[]>
}

const ADJUTANT_PACE_VALUES: Record<AdjutantPaceName, AdjutantPace> = {
  fast: AdjutantPace.FAST,
  ok: AdjutantPace.OK,
  slow: AdjutantPace.SLOW,
  stale: AdjutantPace.STALE,
}

function toAdjutantReport(report: ProtoAdjutantReport | undefined): AdjutantReportView {
  if (!report) {
    throw new CliOperationFailedError("The server returned no report.")
  }
  const time = (value: Parameters<typeof timestampDate>[0] | undefined) => (value ? timestampDate(value).toISOString() : null)
  return {
    id: report.id,
    createdAt: time(report.createdAt),
    changed: report.changed,
    needsUser: report.needsUser,
    quota: report.quota.map((item) => ({
      platform: item.platform,
      remainingPercent: item.remainingPercent,
      pace: ADJUTANT_PACES.find((name) => ADJUTANT_PACE_VALUES[name] === item.pace) ?? "stale",
    })),
    stillInEffect: report.stillInEffect,
    note: report.note,
    actions: report.actions.map((action) => ({ dutyId: action.dutyId, summary: action.summary, suggested: action.suggested, at: time(action.at) })),
  }
}

// One Connect client per call: the transport is cached per base URL, so the active runtime settings always apply.
const adjutantClient = () => createClient(AdjutantService, getGrpcTransport())
const projects = () => createClient(ProjectService, getGrpcTransport())
const projectPrompts = () => createClient(ProjectPromptService, getGrpcTransport())
const prompts = () => createClient(PromptsService, getGrpcTransport())
const pathReferences = () => createClient(PathReferenceService, getGrpcTransport())
const dataVault = () => createClient(DataVaultService, getGrpcTransport())
const sagas = () => createClient(SagaService, getGrpcTransport())
const sagaOverview = () => createClient(SagaOverviewService, getGrpcTransport())
const hagiTaskSources = () => createClient(HagiTaskSourcesService, getGrpcTransport())
const hagiTaskGallery = () => createClient(HagiTaskCommunityGalleryService, getGrpcTransport())
const communityPresets = () => createClient(CommunityPresetsService, getGrpcTransport())
const docsPresets = () => createClient(DocsPresetsService, getGrpcTransport())
const skillInstallStream = () => createClient(SkillInstallStreamService, getGrpcTransport())
const templates = () => createClient(TemplatesService, getGrpcTransport())
const favorites = () => createClient(FavoritesService, getGrpcTransport())
const frontendConfig = () => createClient(FrontendConfigService, getGrpcTransport())
const standardPhrases = () => createClient(StandardPhraseService, getGrpcTransport())
const quickActions = () => createClient(QuickActionsService, getGrpcTransport())
const appManagement = () => createClient(AppManagementService, getGrpcTransport())
const chatProfile = () => createClient(ChatProfileService, getGrpcTransport())
const sessionImages = () => createClient(ImagesService, getGrpcTransport())
const notifications = () => createClient(NotificationService, getGrpcTransport())
const hagiInput = () => createClient(HagiInputService, getGrpcTransport())
const achievements = () => createClient(HeroAchievementsService, getGrpcTransport())
const diagnostics = () => createClient(DiagnosticsService, getGrpcTransport())
const serverTime = () => createClient(TimeService, getGrpcTransport())
const vaults = () => createClient(VaultService, getGrpcTransport())
const cadenceTriggers = () => createClient(TriggerService, getGrpcTransport())
const cadenceFirings = () => createClient(FiringService, getGrpcTransport())
const cadenceTasks = () => createClient(HagiTaskDefinitionService, getGrpcTransport())
const cadenceDecider = () => createClient(DeciderService, getGrpcTransport())
const presetTasks = () => createClient(PresetTasksService, getGrpcTransport())
const heroes = () => createClient(HeroService, getGrpcTransport())
const heroSettings = () => createClient(HeroSettingsService, getGrpcTransport())
const heroModels = () => createClient(HeroSettingsV2Service, getGrpcTransport())
const heroScenarios = () => createClient(HeroScenariosService, getGrpcTransport())
const system = () => createClient(SystemService, getGrpcTransport())
const systemInfo = () => createClient(SystemInfoService, getGrpcTransport())
const instancePaths = () => createClient(InstancePathsService, getGrpcTransport())
const versions = () => createClient(VersionService, getGrpcTransport())
const versionInfo = () => createClient(VersionInfoService, getGrpcTransport())
const skills = () => createClient(SkillGalleryService, getGrpcTransport())
const statistics = () => createClient(StatisticsService, getGrpcTransport())
const sessions = () => createClient(SessionsService, getGrpcTransport())
const sessionMessaging = () => createClient(SessionMessagingService, getGrpcTransport())
const sessionTelemetry = () => createClient(SessionTelemetryService, getGrpcTransport())
const sessionProcessTree = () => createClient(SessionProcessTreeService, getGrpcTransport())
const sessionWorkspace = () => createClient(SessionWorkspaceService, getGrpcTransport())
const sessionProposal = () => createClient(SessionProposalService, getGrpcTransport())
const resourceLocks = () => createClient(ResourceLockService, getGrpcTransport())
const resourceLeases = () => createClient(ResourceService, getGrpcTransport())
const gitConfig = () => createClient(GitConfigService, getGrpcTransport())
const git = () => createClient(GitService, getGrpcTransport())
const openSpecHistory = () => createClient(OpenSpecHistoryService, getGrpcTransport())
const cadenceSchedule = () => createClient(ScheduleService, getGrpcTransport())
const loops = () => createClient(LoopService, getGrpcTransport())
const quotaDispatch = () => createClient(QuotaDispatchService, getGrpcTransport())
const sessionEvents = () => createClient(SessionEventService, getGrpcTransport())
const releaseNotes = () => createClient(ReleaseNotesService, getGrpcTransport())
const repositorySelections = () => createClient(RepositorySelectionService, getGrpcTransport())
const openspec = () => createClient(OpenSpecService, getGrpcTransport())
const magpie = () => createClient(MagpieService, getGrpcTransport())
const planningDirections = () => createClient(PlanningDirectionDefaultsService, getGrpcTransport())
const agentCliMetadata = () => createClient(AgentCliMetadataService, getGrpcTransport())
const backlog = () => createClient(BacklogService, getGrpcTransport())

// The request of each Backlog write, shared by its single call and its batch call.
const backlogRequests = {
  createBacklogMilestone: (input: CreateBacklogMilestoneInput) => ({
    actor: backlogActorToProto(input.actor),
    title: input.title,
    goal: input.goal,
    scopeNote: input.scopeNote,
    acceptance: input.acceptance,
    priority: input.priority,
    targetDate: input.targetDate ?? undefined,
    reason: input.reason ?? undefined,
  }),
  updateBacklogMilestone: (input: UpdateBacklogMilestoneInput) => ({
    actor: backlogActorToProto(input.actor),
    milestoneId: input.milestoneId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    title: input.title,
    goal: input.goal,
    scopeNote: input.scopeNote,
    acceptance: input.acceptance,
    priority: input.priority,
    ...backlogTargetDateToProto(input.targetDate),
    reason: input.reason ?? undefined,
  }),
  setBacklogMilestoneStatus: (input: SetBacklogMilestoneStatusInput) => ({
    actor: backlogActorToProto(input.actor),
    milestoneId: input.milestoneId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    status: input.status,
    reason: input.reason ?? undefined,
  }),
  archiveBacklogMilestone: (input: BacklogMilestoneArchiveInput) => ({
    actor: backlogActorToProto(input.actor),
    milestoneId: input.milestoneId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    reason: input.reason ?? undefined,
  }),
  unarchiveBacklogMilestone: (input: BacklogMilestoneArchiveInput) => ({
    actor: backlogActorToProto(input.actor),
    milestoneId: input.milestoneId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    reason: input.reason ?? undefined,
  }),
  createBacklogItem: (input: CreateBacklogItemInput) => ({
    actor: backlogActorToProto(input.actor),
    type: input.type,
    title: input.title,
    description: input.description,
    milestoneId: input.milestoneId ?? undefined,
    dueDate: input.dueDate ?? undefined,
    status: input.status ?? undefined,
    repos: input.repos,
    acceptance: input.acceptance,
    severity: input.severity ?? undefined,
    sourceKind: input.sourceKind ?? undefined,
    sourceReference: input.sourceReference ?? undefined,
    foundIn: backlogRefInputToProto(input.foundIn),
    reason: input.reason ?? undefined,
  }),
  updateBacklogItem: (input: UpdateBacklogItemInput) => ({
    actor: backlogActorToProto(input.actor),
    itemId: input.itemId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    title: input.title,
    description: input.description,
    ...backlogItemAcceptanceToProto(input.acceptance),
    ...backlogItemReposToProto(input.repos),
    ...backlogSeverityToProto(input.severity),
    milestoneId: input.milestoneId,
    unsetMilestone: input.unsetMilestone ?? false,
    ...backlogDueDateToProto(input.dueDate),
    reason: input.reason ?? undefined,
  }),
  rankBacklogItem: (input: RankBacklogItemInput) => ({
    actor: backlogActorToProto(input.actor),
    itemId: input.itemId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    top: input.top,
    beforeItemId: input.beforeItemId ?? undefined,
    reason: input.reason ?? undefined,
  }),
  setBacklogItemStatus: (input: SetBacklogItemStatusInput) => ({
    actor: backlogActorToProto(input.actor),
    itemId: input.itemId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    status: input.status,
    reason: input.reason ?? undefined,
  }),
  assignBacklogItem: (input: AssignBacklogItemInput) => ({
    actor: backlogActorToProto(input.actor),
    itemId: input.itemId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    responsible: input.responsible ? backlogResponsibleToProto(input.responsible) : undefined,
    reason: input.reason ?? undefined,
  }),
  claimBacklogItem: (input: ClaimBacklogItemInput) => ({ actor: backlogActorToProto(input.actor), itemId: input.itemId }),
  closeBacklogItem: (input: CloseBacklogItemInput) => ({
    actor: backlogActorToProto(input.actor),
    itemId: input.itemId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    outcome: input.outcome,
    note: input.note ?? "",
    reason: input.reason ?? undefined,
  }),
  reopenBacklogItem: (input: ReopenBacklogItemInput) => ({
    actor: backlogActorToProto(input.actor),
    itemId: input.itemId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    targetStatus: input.targetStatus ?? undefined,
    reason: input.reason ?? undefined,
  }),
  archiveBacklogItem: (input: BacklogItemArchiveInput) => ({
    actor: backlogActorToProto(input.actor),
    itemId: input.itemId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    reason: input.reason ?? undefined,
  }),
  unarchiveBacklogItem: (input: BacklogItemArchiveInput) => ({
    actor: backlogActorToProto(input.actor),
    itemId: input.itemId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    reason: input.reason ?? undefined,
  }),
  linkBacklogItem: (input: BacklogItemLinkInput) => ({
    actor: backlogActorToProto(input.actor),
    itemId: input.itemId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    kind: input.kind,
    id: input.id,
    reason: input.reason ?? undefined,
  }),
  unlinkBacklogItem: (input: BacklogItemLinkInput) => ({
    actor: backlogActorToProto(input.actor),
    itemId: input.itemId,
    expectedRevision: backlogRevisionToProto(input.expectedRevision),
    kind: input.kind,
    id: input.id,
    reason: input.reason ?? undefined,
  }),
}
const activityLedger = () => createClient(ActivityLedgerService, getGrpcTransport())

/** Every RPC answers `{ result }`; this returns that result as the DTO the facade promises. */
async function result<T>(schema: GenMessage<Message>, response: Promise<Message>): Promise<T> {
  return resultOf<T>(schema, await response)
}

/** Like `timestampFromDate`, but keeps the digits below a millisecond so a session time compares equal to itself. */
function preciseTimestamp(value: string): Timestamp {
  const digits = /\.(\d+)/.exec(value)?.[1] ?? ""
  const timestamp = timestampFromDate(new Date(value.replace(/\.\d+/, "")))
  timestamp.nanos = Number(digits.padEnd(9, "0"))
  return timestamp
}

/** The results of a batch response, in input order. */
async function resultList<T>(schema: GenMessage<Message>, response: Promise<Message>): Promise<T[]> {
  return protoToDto<{ result?: T[] }>(schema, await response).result ?? []
}

/** The `results` of a Hero batch response, in input order. */
async function heroResults(schema: GenMessage<Message>, response: Promise<Message>): Promise<HeroBatchResult[]> {
  return protoToDto<{ results?: HeroBatchResult[] }>(schema, await response).results ?? []
}

export type ProjectPatchInput = { id: string; name?: string; path?: string; description?: string; removeDescription?: boolean }

export type VaultPatchInput = { id: string; name?: string; type?: string; physicalPath?: string; gitUrl?: string }

/** A prompt batch result in the shape the batch runner prints: the file as its name, the new hash as its id. */
async function promptResults(schema: GenMessage<Message>, response: Promise<Message>): Promise<HeroBatchResult[]> {
  return (await heroResults(schema, response)).map((row) => {
    const { fileName, hash } = row as HeroBatchResult & { fileName?: string; hash?: string }
    return { ...row, name: fileName ?? "", id: hash ?? "" }
  })
}

/** Builds the entries of a batch request and names the one whose document does not fit the message. */
function numbered<T, R>(entries: T[], build: (entry: T) => R): R[] {
  return entries.map((entry, position) => {
    try {
      return build(entry)
    } catch (error) {
      throw new CliUsageError(`Item ${position + 1}: ${error instanceof Error ? error.message : String(error)}`)
    }
  })
}

/** Confirm and cancel answer with the firing's records directly, not under `result`. */
async function firingActionResult(firingId: string, schema: GenMessage<Message>, response: Promise<Message>): Promise<CadenceFiringActionResult> {
  const { records } = protoToDto<{ records?: CadenceFiringActionResult["records"] }>(schema, await response)
  return { firingId, records: records ?? [] }
}

/**
 * The time range and filters of the telemetry reads, in the request shape. Times are RFC 3339 text; an end status of
 * UNSPECIFIED means no end status filter.
 */
function telemetryRangeRequest(input: SessionTelemetryRangeInput) {
  return {
    from: timestampFromDate(new Date(input.from)),
    to: timestampFromDate(new Date(input.to)),
    agentCli: input.agentCli,
    model: input.model,
    hero: input.hero,
    endStatus: input.endStatus ?? SessionTelemetryEndStatus.UNSPECIFIED,
  }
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

async function unimplementedBackendCall<T>(message: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (error) {
    if (error instanceof ConnectError && error.code === Code.Unimplemented) {
      throw new CliOperationFailedError(message)
    }

    throw error
  }
}

/**
 * Runs one skill call. A backend that predates skill training answers UNIMPLEMENTED; that becomes a message that says so,
 * instead of the generic gRPC text. Every other failure passes through unchanged.
 */
export function heroSkillCall<T>(call: () => Promise<T>): Promise<T> {
  return unimplementedBackendCall("The backend is too old for hero skill training: it does not provide ListHeroSkills or TrainHeroSkills. Upgrade the backend and try again.", call)
}

/**
 * Runs one Skill Kit call. A backend that predates Skill Kits answers UNIMPLEMENTED; that becomes a message that says so,
 * instead of the generic gRPC text. Every other failure passes through unchanged.
 */
export function skillKitCall<T>(call: () => Promise<T>): Promise<T> {
  return unimplementedBackendCall("The backend is too old for Skill Kit management: it does not provide Skill Kit RPCs. Upgrade the backend and try again.", call)
}

/**
 * The facade over the backend's gRPC services (`hagicode.*.v1`, gRPC-Web under `/grpc`). Every method keeps the signature and
 * the DTO type the REST client had, so commands and formatters are unchanged. A failure is a `ConnectError`;
 * `normalizeCliError` maps it to the same exit codes the REST statuses had.
 */
export function createGrpcHagiApi(): HagiApi {
  return {
    getQuotaOverview: async (sessionIds) => result(GetDispatchOverviewResponseSchema, quotaDispatch().getDispatchOverview({ sessionIds })),
    updateQuotaSessionPolicies: async (body) =>
      result(UpdateSessionPoliciesResponseSchema, quotaDispatch().updateSessionPolicies({ body: dtoToProto(UpdateSessionPoliciesDtoSchema, body) })),
    sendQuotaCommand: async (body) => result(SendCommandResponseSchema, quotaDispatch().sendCommand({ body: dtoToProto(QuotaCommandRequestDtoSchema, body) })),
    endQuotaCommands: async (commandIds) =>
      result(EndCommandsResponseSchema, quotaDispatch().endCommands({ body: dtoToProto(EndCommandsDtoSchema, { commandIds }) })),
    updateQuotaAgentPolicy: async (body) =>
      result(UpdateAgentPolicyResponseSchema, quotaDispatch().updateAgentPolicy({ body: dtoToProto(UpdateAgentPolicyDtoSchema, body) })),
    previewQuotaCommand: async (body) => result(PreviewCommandResponseSchema, quotaDispatch().previewCommand({ body: dtoToProto(QuotaCommandRequestDtoSchema, body) })),
    listQuotaCommandTemplates: async () => result(ListCommandTemplatesResponseSchema, quotaDispatch().listCommandTemplates({})),
    saveQuotaCommandTemplate: async (body) =>
      result(SaveCommandTemplateResponseSchema, quotaDispatch().saveCommandTemplate({ body: dtoToProto(QuotaCommandTemplateDtoSchema, body) })),
    deleteQuotaCommandTemplate: async (id) => result(DeleteCommandTemplateResponseSchema, quotaDispatch().deleteCommandTemplate({ id })),
    listQuotaDispatchRecords: async (input) => result(ListDispatchRecordsResponseSchema, quotaDispatch().listDispatchRecords(input)),
    listQuotaResourceWaits: async () => result(ListResourceWaitsResponseSchema, quotaDispatch().listResourceWaits({})),
    listSessionEventTypes: async () => result(ListEventTypesResponseSchema, sessionEvents().listEventTypes({})),
    subscribeSessionEvent: async (body) => result(SubscribeResponseSchema, sessionEvents().subscribe({ body: dtoToProto(SubscribeEventDtoSchema, body) })),
    listSessionEventSubscriptions: async () => result(ListSubscriptionsResponseSchema, sessionEvents().listSubscriptions({})),
    unsubscribeSessionEvent: async (subscriptionId) => result(UnsubscribeResponseSchema, sessionEvents().unsubscribe({ subscriptionId })),
    emitSessionSignal: async (body) => result(EmitSignalResponseSchema, sessionEvents().emitSignal({ body: dtoToProto(EmitSignalDtoSchema, body) })),
    getSessionEventDelivery: async (deliveryId) => result(GetDeliveryResponseSchema, sessionEvents().getDelivery({ deliveryId })),
    reportCommit: async (body) => result(ReportCommitResponseSchema, sessionEvents().reportCommit({ body: dtoToProto(ReportCommitDtoSchema, body) })),
    announceRestart: async (body) => result(AnnounceRestartResponseSchema, sessionEvents().announceRestart({ body: dtoToProto(AnnounceRestartDtoSchema, body) })),
    listLoops: async (input) => result(ListLoopsResponseSchema, loops().listLoops({ projectId: input.projectId, includeArchived: input.includeArchived })),
    listLoopTemplates: async (projectId) => result(ListLoopTemplatesResponseSchema, loops().listLoopTemplates({ projectId })),
    getLoop: async (loopId) => result(GetLoopResponseSchema, loops().getLoop({ loopId })),
    createLoop: async (body) => result(CreateLoopResponseSchema, loops().createLoop({ body: dtoToProto(CreateLoopRequestDtoSchema, body) })),
    convertSessionToLoop: async (sessionId, body) =>
      result(ConvertSessionToLoopResponseSchema, loops().convertSessionToLoop({ sessionId, body: dtoToProto(CreateLoopRequestDtoSchema, body) })),
    updateLoopLedger: async (loopId, body) =>
      result(UpdateLoopLedgerResponseSchema, loops().updateLoopLedger({ loopId, body: dtoToProto(UpdateLoopLedgerRequestDtoSchema, body) })),
    updateLoopSettings: async (loopId, body) =>
      result(UpdateLoopSettingsResponseSchema, loops().updateLoopSettings({ loopId, body: dtoToProto(UpdateLoopSettingsRequestDtoSchema, body) })),
    setLoopEnabled: async (loopId, enabled) => result(SetLoopEnabledResponseSchema, loops().setLoopEnabled({ loopId, enabled })),
    stopLoopNow: async (loopId) => result(StopLoopNowResponseSchema, loops().stopLoopNow({ loopId })),
    wakeLoop: async (loopId, note) => result(WakeLoopResponseSchema, loops().wakeLoop({ loopId, note })),
    sleepLoop: async (loopId) => result(SleepLoopResponseSchema, loops().sleepLoop({ loopId })),
    runLoopNow: async (loopId) => result(RunLoopNowResponseSchema, loops().runLoopNow({ loopId })),
    pauseAllLoops: async () => result(PauseAllLoopsResponseSchema, loops().pauseAllLoops({})),
    archiveLoop: async (loopId) => result(ArchiveLoopResponseSchema, loops().archiveLoop({ loopId })),
    resolveLoopDecision: async (loopId, decisionId, resolution) =>
      result(ResolveLoopDecisionResponseSchema, loops().resolveLoopDecision({ loopId, decisionId, answer: resolution.answer, ignore: resolution.ignore })),
    createLoops: async (bodies) =>
      heroResults(CreateLoopsResponseSchema, loops().createLoops({ items: numbered(bodies, (body) => dtoToProto(CreateLoopRequestDtoSchema, body)) })),
    setLoopsEnabled: async (items) => heroResults(SetLoopsEnabledResponseSchema, loops().setLoopsEnabled({ items })),
    runLoopsNow: async (loopIds) => heroResults(RunLoopsNowResponseSchema, loops().runLoopsNow({ loopIds })),
    wakeLoops: async (items) => heroResults(WakeLoopsResponseSchema, loops().wakeLoops({ items })),
    sleepLoops: async (loopIds) => heroResults(SleepLoopsResponseSchema, loops().sleepLoops({ loopIds })),
    archiveLoops: async (loopIds) => heroResults(ArchiveLoopsResponseSchema, loops().archiveLoops({ loopIds })),
    resolveLoopDecisions: async (items) => heroResults(ResolveLoopDecisionsResponseSchema, loops().resolveLoopDecisions({ items })),
    setLoopNextRoundNote: async (loopId, note) => result(SetLoopNextRoundNoteResponseSchema, loops().setLoopNextRoundNote({ loopId, note })),
    listLoopRounds: async (loopId, page, pageSize) => result(ListLoopRoundsResponseSchema, loops().listLoopRounds({ loopId, page, pageSize })),
    getReleaseNotes: async () => protoToDto<ReleaseNotes>(GetReleaseNotesResponseSchema, await releaseNotes().getReleaseNotes({})),
    getRepositorySelectionHistory: async () => result(GetRepositorySelectionHistoryResponseSchema, repositorySelections().getRepositorySelectionHistory({})),
    recordRepositorySelections: async (input) => result(RecordRepositorySelectionsResponseSchema, repositorySelections().recordRepositorySelections(input)),
    importRepositorySelections: async (entries) =>
      result(ImportRepositorySelectionsResponseSchema, repositorySelections().importRepositorySelections(dtoToProto(ImportRepositorySelectionsRequestSchema, { entries }))),
    listUnreadSessions: async () => result(ListUnreadSessionsResponseSchema, sessions().listUnreadSessions({})),
    markSessionRead: async (sessionId) => {
      await sessions().markSessionRead({ sessionId })
    },
    setSessionPortraitVisibility: async (sessionId, visibility) =>
      result(SetSessionPortraitVisibilityResponseSchema, sessions().setSessionPortraitVisibility({ sessionId, visibility })),
    listSessions: async (input) => {
      const page = protoToDto<{ result: PCode_Application_Contracts_Dto_SessionListResponseDto; nextCursor?: string }>(
        ListSessionsResponseSchema,
        await sessions().listSessions({
          type: input.type,
          activeOnly: input.activeOnly,
          includeArchived: input.includeArchived,
          projectId: input.projectId,
          projectIds: input.projectIds ?? [],
          includeLoopSessions: input.includeLoopSessions,
          activeAfter: input.activeAfter ? preciseTimestamp(input.activeAfter) : undefined,
          activeBefore: input.activeBefore ? preciseTimestamp(input.activeBefore) : undefined,
          pageSize: input.limit,
          cursor: input.cursor,
        }),
      )
      return page.nextCursor ? { ...page.result, nextCursor: page.nextCursor } : page.result
    },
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
          fromMessageId: options.fromMessageId,
          beforeMessageId: options.beforeMessageId,
        }),
      ),
    getSessionContinuation: async (sessionId, input) =>
      result(
        GetSessionContinuationResponseSchema,
        sessionMessaging().getSessionContinuation({
          sessionId,
          targetKind: input.targetKind,
          locale: input.locale,
          nextSteps: input.nextSteps ?? [],
        }),
      ),
    getSessionTelemetry: async (sessionId) => protoToDto<SessionTelemetryReadDto>(GetSessionTelemetryResponseSchema, await sessionTelemetry().getSessionTelemetry({ sessionId })),
    listSessionTelemetry: async (input) =>
      protoToDto<SessionTelemetryListDto>(
        ListSessionTelemetryResponseSchema,
        await sessionTelemetry().listSessionTelemetry({
          ...telemetryRangeRequest(input),
          pageSize: input.pageSize ?? 0,
          continuationToken: input.continuationToken ?? "",
        }),
      ),
    exportSessionTelemetry: async (input) => {
      const collected: SessionTelemetryExportDto = { collectionStatus: "", records: [] }
      for await (const response of sessionTelemetry().exportSessionTelemetry({ ...telemetryRangeRequest(input), pageSize: 0, continuationToken: "" })) {
        const page = protoToDto<SessionTelemetryExportDto>(ExportSessionTelemetryResponseSchema, response)
        collected.collectionStatus = page.collectionStatus
        collected.records.push(...(page.records ?? []))
      }
      return collected
    },
    createProposalSession: async (requestBody) => result(OpenSessionResponseSchema, sessions().openSession({ body: dtoToProto(CreateSessionRequestSchema, requestBody) })),
    createChatSession: async (requestBody) => result(OpenChatSessionResponseSchema, sessions().openChatSession({ body: dtoToProto(CreateChatSessionRequestSchema, requestBody) })),
    createHagiTaskSession: async (requestBody) => result(StartHagiTaskSessionResponseSchema, sessions().startHagiTaskSession({ body: dtoToProto(CreateHagiTaskSessionRequestSchema, requestBody) })),
    listHagiTaskSchemas: async () => result(ListPresetTaskSchemasResponseSchema, presetTasks().listPresetTaskSchemas({})),
    getHagiTaskCatalog: async () => result(GetPresetTaskCatalogResponseSchema, presetTasks().getPresetTaskCatalog({})),
    checkHagiTaskRequirements: async (presetTaskId) =>
      result(CheckPresetTaskRequirementsResponseSchema, presetTasks().checkPresetTaskRequirements({ body: { presetTaskId } })),
    getHagiTaskSchema: async (presetTaskId) => result(GetPresetTaskSchemaResponseSchema, presetTasks().getPresetTaskSchema({ presetTaskId })),
    listHeroes: async () => result(ListHeroesResponseSchema, heroes().listHeroes({})),
    getHero: async (id) => result(GetHeroResponseSchema, heroes().getHero({ id })),
    createHero: async (body) => result(CreateHeroResponseSchema, heroes().createHero({ body: dtoToProto(CreateHeroDtoSchema, body) })),
    batchCreateHeroes: async (body) => result(BatchCreateHeroesResponseSchema, heroes().batchCreateHeroes({ body: dtoToProto(BatchCreateHeroDtoSchema, body) })),
    patchHero: async (patch) => result(UpdateHeroResponseSchema, heroes().updateHero({ patch })),
    createHeroes: async (items) => heroResults(BatchCreateHeroesResponseSchema, heroes().batchCreateHeroes({ items })),
    updateHeroes: async (items) => heroResults(UpdateHeroesResponseSchema, heroes().updateHeroes({ items })),
    deleteHeroes: async (refs) => heroResults(DeleteHeroesResponseSchema, heroes().deleteHeroes({ heroes: refs })),
    createHeroModels: async (items) =>
      heroResults(CreateHeroModelsResponseSchema, heroModels().createHeroModels({ items: numbered(items, (item) => dtoToProto(CreateHeroModelV2DtoSchema, item)) })),
    updateHeroModels: async (items) =>
      heroResults(
        UpdateHeroModelsResponseSchema,
        heroModels().updateHeroModels({ items: numbered(items, (item) => ({ modelId: item.modelId, body: dtoToProto(UpdateHeroModelV2DtoSchema, item.body) })) }),
      ),
    deleteHeroModels: async (items) => heroResults(DeleteHeroModelsResponseSchema, heroModels().deleteHeroModels({ items })),
    cloneHero: async (id) => result(CloneHeroResponseSchema, heroes().cloneHero({ id })),
    deleteHero: async (id) => {
      await heroes().deleteHero({ id })
    },
    listHeroEquipment: async () => heroEquipmentCatalog(await result(GetHeroSystemSettingsResponseSchema, system().getHeroSystemSettings({}))),
    listHeroSkills: async (heroId) => heroSkillCall(() => result(ListHeroSkillsResponseSchema, heroes().listHeroSkills({ id: heroId }))),
    trainHeroSkills: async (heroId, changes) =>
      heroSkillCall(() => result(TrainHeroSkillsResponseSchema, heroes().trainHeroSkills({ id: heroId, changes: changes.map((change) => ({ slug: change.slug, state: change.state })) }))),
    trainHeroesSkills: async (items) => heroResults(TrainHeroesSkillsResponseSchema, heroes().trainHeroesSkills({ items })),
    setSkillAvailabilities: async (items) => heroResults(SetSkillAvailabilitiesResponseSchema, skills().setSkillAvailabilities({ items })),
    setUserSkillsEnabled: async (items) => heroResults(SetUserSkillsEnabledResponseSchema, skills().setUserSkillsEnabled({ items })),
    addUserSkillBases: async (items) => heroResults(AddUserSkillBasesResponseSchema, skills().addUserSkillBases({ items })),
    removeUserSkillBases: async (baseIds) => heroResults(RemoveUserSkillBasesResponseSchema, skills().removeUserSkillBases({ baseIds })),
    rescanUserSkillBases: async (baseIds) => heroResults(RescanUserSkillBasesResponseSchema, skills().rescanUserSkillBases({ baseIds })),
    setUserSkillBasesExcludedFolders: async (items) =>
      heroResults(SetUserSkillBasesExcludedFoldersResponseSchema, skills().setUserSkillBasesExcludedFolders({ items })),
    setUserSkillBasesRoutingRules: async (items) => heroResults(SetUserSkillBasesRoutingRulesResponseSchema, skills().setUserSkillBasesRoutingRules({ items: numbered(items, (item) => dtoToProto(SetUserSkillBaseRoutingRulesRequestDtoSchema, item)) })),
    createSkillKits: async (items) => heroResults(CreateSkillKitsResponseSchema, skills().createSkillKits({ items })),
    renameSkillKits: async (items) => heroResults(RenameSkillKitsResponseSchema, skills().renameSkillKits({ items })),
    deleteSkillKits: async (items) => heroResults(DeleteSkillKitsResponseSchema, skills().deleteSkillKits({ items })),
    setSkillKitsBaseSkills: async (items) => heroResults(SetSkillKitsBaseSkillsResponseSchema, skills().setSkillKitsBaseSkills({ items })),
    setSkillKitsLoadForEveryHero: async (items) => heroResults(SetSkillKitsLoadForEveryHeroResponseSchema, skills().setSkillKitsLoadForEveryHero({ items })),
    putSkillKitFiles: async (items) => heroResults(PutSkillKitFilesResponseSchema, skills().putSkillKitFiles({ items })),
    deleteSkillKitFiles: async (items) => heroResults(DeleteSkillKitFilesResponseSchema, skills().deleteSkillKitFiles({ items })),
    changeSkillKitBaseSkills: async (kitId, mode, baseSkills) =>
      skillKitCall(() => result(SetSkillKitBaseSkillsResponseSchema, skills().setSkillKitBaseSkills({ kitId, change: { mode, baseSkills } }))),
    updateSession: async (sessionId, requestBody) => result(SaveSessionResponseSchema, sessions().saveSession({ sessionId, body: dtoToProto(UpdateSessionRequestSchema, requestBody) })),
    addSessionUserMetadata: async (sessionId, entries) => result(AddSessionUserMetadataResponseSchema, sessions().addSessionUserMetadata({ sessionId, entries })),
    deleteSessions: async (items) => resultList(DeleteSessionsResponseSchema, sessions().deleteSessions({ items })),
    archiveChats: async (ids) => resultList(ArchiveChatSessionsResponseSchema, sessions().archiveChatSessions({ items: ids.map((sessionId) => ({ sessionId })) })),
    markSessionsRead: async (ids) => resultList(MarkSessionsReadResponseSchema, sessions().markSessionsRead({ items: ids.map((sessionId) => ({ sessionId })) })),
    setSessionPortraitVisibilities: async (items) => resultList(SetSessionPortraitVisibilitiesResponseSchema, sessions().setSessionPortraitVisibilities({ items })),
    cancelPendingMessages: async (items) => resultList(CancelPendingMessagesResponseSchema, sessionMessaging().cancelPendingMessages({ items })),
    cancelScheduledMessages: async (items) => resultList(CancelScheduledMessagesResponseSchema, sessionMessaging().cancelScheduledMessages({ items })),
    deleteSession: async (sessionId, deleteFiles) => result(DeleteSessionResponseSchema, sessions().deleteSession({ sessionId, deleteFiles: deleteFiles ?? false })),
    sendMessage: async (sessionId, requestBody) =>
      result(PostSessionMessageResponseSchema, sessionMessaging().postSessionMessage({ sessionId, body: dtoToProto(PostMessageRequestSchema, requestBody) })),
    steerSession: async (sessionId, requestBody) => result(SteerSessionResponseSchema, sessionMessaging().steerSession({ sessionId, body: dtoToProto(SessionSteerRequestDtoSchema, requestBody) })),
    cancelSession: async (sessionId) => result(CancelSessionResponseSchema, sessionMessaging().cancelSession({ sessionId })),
    pauseSession: async (sessionId) => result(PauseSessionResponseSchema, sessionMessaging().pauseSession({ sessionId })),
    getSessionProcessingStatus: async (sessionId) => result(GetSessionProcessingStatusResponseSchema, sessionMessaging().getSessionProcessingStatus({ sessionId })),
    cancelPendingMessage: async (sessionId, queueIndex) => result(CancelPendingMessageResponseSchema, sessionMessaging().cancelPendingMessage({ sessionId, queueIndex })),
    cancelScheduledMessage: async (sessionId, scheduledMessageId) =>
      result(CancelScheduledMessageResponseSchema, sessionMessaging().cancelScheduledMessage({ sessionId, scheduledMessageId })),
    steerQueuedMessage: async (sessionId, queueIndex, executionMessageId) =>
      result(
        SteerQueuedMessageResponseSchema,
        sessionMessaging().steerQueuedMessage({
          sessionId,
          queueIndex,
          body: dtoToProto(QueuedMessageSteerRequestDtoSchema, { executionMessageId }),
        }),
      ),
    getSessionProcessTree: async (sessionId) => result(GetSessionProcessTreeResponseSchema, sessionProcessTree().getSessionProcessTree({ sessionId })),
    terminateSessionProcess: async (sessionId, pid, startedAtUtc, scope = "process") =>
      result(
        TerminateSessionProcessResponseSchema,
        sessionProcessTree().terminateSessionProcess(
          dtoToProto(TerminateSessionProcessRequestSchema, { sessionId, pid, startedAtUtc, scope }),
        ),
      ),
    getSessionChangedFiles: async (sessionId) => result(GetSessionChangedFilesResponseSchema, sessionWorkspace().getSessionChangedFiles({ sessionId })),
    getSessionFileDiff: async (sessionId, path, fullFile = false) => result(GetSessionFileDiffResponseSchema, sessionWorkspace().getSessionFileDiff({ sessionId, path, fullFile })),
    openSessionLocalPath: async (sessionId, path, mode) => {
      await result(OpenSessionLocalPathResponseSchema, sessionWorkspace().openSessionLocalPath({ sessionId, path, mode }))
    },
    getSessionOpenSpecFile: async (sessionId, relativePath) => result(GetSessionOpenSpecFileResponseSchema, sessionWorkspace().getSessionOpenSpecFile({ sessionId, relativePath })),
    optimizeProposal: async (sessionId, requestBody) =>
      result(OptimizeSessionProposalResponseSchema, sessionProposal().optimizeSessionProposal({ sessionId, body: dtoToProto(OptimizeProposalRequestSchema, requestBody) })),
    generateProposal: async (sessionId, requestBody) =>
      result(GenerateProposalResponseSchema, sessionProposal().generateProposal({ sessionId, body: dtoToProto(GenerateProposalRequestDtoSchema, requestBody) })),
    executeProposal: async (sessionId, requestBody) =>
      result(ExecuteProposalResponseSchema, sessionProposal().executeProposal({ sessionId, body: dtoToProto(ExecuteProposalRequestDtoSchema, requestBody ?? {}) })),
    archiveProposal: async (sessionId, requestBody) =>
      result(ArchiveSessionResponseSchema, sessionProposal().archiveSession({ sessionId, body: dtoToProto(ArchiveSessionRequestDtoSchema, requestBody ?? {}) })),
    completeProposal: async (sessionId) => result(CompleteSessionResponseSchema, sessionProposal().completeSession({ sessionId })),
    validateProposalStart: async (sessionId) => result(ValidateSessionStartResponseSchema, sessionProposal().validateSessionStart({ sessionId })),
    validateProposalExecute: async (sessionId) => result(ValidateSessionExecuteResponseSchema, sessionProposal().validateSessionExecute({ sessionId })),
    validateProposalArchive: async (sessionId) => result(ValidateSessionArchiveResponseSchema, sessionProposal().validateSessionArchive({ sessionId })),
    listUnlinkedOpenSpecChanges: async (projectId) => result(ListUnlinkedOpenSpecChangesResponseSchema, sessionProposal().listUnlinkedOpenSpecChanges({ projectId })),
    getUnlinkedOpenSpecChangeFile: async (projectId, changeName, filePath) =>
      result(GetUnlinkedOpenSpecChangeFileResponseSchema, sessionProposal().getUnlinkedOpenSpecChangeFile({ projectId, changeName, filePath })),
    importOpenSpecChanges: async (projectId, changeNames) => result(ImportOpenSpecChangesResponseSchema, sessionProposal().importOpenSpecChanges({ projectId, changeNames })),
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
    createProjects: async (items) =>
      heroResults(CreateProjectsResponseSchema, projects().createProjects({ items: numbered(items, (item) => dtoToProto(CreateProjectDtoSchema, item)) })),
    patchProject: async (patch) => result(UpdateProjectResponseSchema, projects().updateProject({ patch })),
    updateProjects: async (items) => heroResults(UpdateProjectsResponseSchema, projects().updateProjects({ items })),
    deleteProjects: async (ids) => heroResults(DeleteProjectsResponseSchema, projects().deleteProjects({ ids })),
    createProject: async (requestBody) => result(CreateProjectResponseSchema, projects().createProject({ body: dtoToProto(CreateProjectDtoSchema, requestBody) })),
    updateProject: async (id, requestBody) => result(UpdateProjectResponseSchema, projects().updateProject({ id, body: dtoToProto(UpdateProjectDtoSchema, requestBody) })),
    deleteProject: async (id) => {
      await projects().deleteProject({ id })
    },
    getMonoSpecsManagement: async (id) => result(GetMonoSpecsManagementResponseSchema, projects().getMonoSpecsManagement({ projectId: id })),
    getProjectRepository: async (projectId, repository) =>
      result(GetProjectRepositoryResponseSchema, projects().getProjectRepository({ projectId, repository: repository ?? "" })),
    updateProjectRepositoryManifest: async (projectId, repository, manifest) =>
      result(
        UpdateProjectRepositoryManifestResponseSchema,
        projects().updateProjectRepositoryManifest({
          projectId,
          repository: repository ?? "",
          body: dtoToProto(UpdateProjectRepositoryManifestDtoSchema, manifest),
        }),
      ),
    getOpenSpecOverview: async (projectId) =>
      protoToDto<{ sources?: OpenSpecSourceDto[] }>(GetOpenSpecOverviewResponseSchema, await openSpecHistory().getOpenSpecOverview({ projectId })).sources ?? [],
    listOpenSpecChangeHistory: async (input) => {
      const filters: Record<OpenSpecChangeStatus, OpenSpecChangeStatusFilter> = {
        all: OpenSpecChangeStatusFilter.ALL,
        active: OpenSpecChangeStatusFilter.ACTIVE,
        archived: OpenSpecChangeStatusFilter.ARCHIVED,
      }
      const response = await openSpecHistory().listOpenSpecChangeHistory({
        projectId: input.projectId,
        sourceId: input.sourceId,
        status: filters[input.status ?? "all"],
        ...(input.query !== undefined ? { query: input.query } : {}),
        ...(input.pageSize !== undefined ? { pageSize: input.pageSize } : {}),
        ...(input.pageToken !== undefined ? { pageToken: input.pageToken } : {}),
      })
      return protoToDto<OpenSpecChangeHistoryDto>(ListOpenSpecChangeHistoryResponseSchema, response)
    },
    getOpenSpecChangeFiles: async (input) =>
      protoToDto<OpenSpecChangeFilesDto>(
        GetOpenSpecChangeFilesResponseSchema,
        await openSpecHistory().getOpenSpecChangeFiles({
          projectId: input.projectId,
          sourceId: input.sourceId,
          changeName: input.changeName,
          isArchived: input.isArchived,
          ...(input.folderName !== undefined ? { folderName: input.folderName } : {}),
        }),
      ),
    listOpenSpecSpecs: async (projectId, sourceId) =>
      (protoToDto<{ specs?: OpenSpecSpecEntryDto[] }>(ListOpenSpecSpecsResponseSchema, await openSpecHistory().listOpenSpecSpecs({ projectId, sourceId }))).specs ?? [],
    getOpenSpecDocument: async (input) => {
      const scopes: Record<OpenSpecDocumentScopeName, OpenSpecDocumentScope> = {
        "active-change": OpenSpecDocumentScope.ACTIVE_CHANGE,
        "archived-change": OpenSpecDocumentScope.ARCHIVED_CHANGE,
        "main-spec": OpenSpecDocumentScope.MAIN_SPEC,
      }
      const response = await openSpecHistory().getOpenSpecDocument({
        projectId: input.projectId,
        sourceId: input.sourceId,
        scope: scopes[input.scope],
        name: input.name,
        relativePath: input.relativePath ?? "",
        ...(input.folderName !== undefined ? { folderName: input.folderName } : {}),
      })
      return protoToDto<{ document: OpenSpecDocumentDto }>(GetOpenSpecDocumentResponseSchema, response).document
    },
    listCadenceSchedule: async (input) =>
      result(
        ListScheduleResponseSchema,
        cadenceSchedule().listSchedule({
          projectId: input.projectId,
          from: timestampFromDate(new Date(input.from)),
          to: timestampFromDate(new Date(input.to)),
          ...(input.maxPerTrigger !== undefined ? { maxPerTrigger: input.maxPerTrigger } : {}),
        }),
      ),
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
    listCadenceTriggers: async (projectId) => result(ListTriggersResponseSchema, cadenceTriggers().listTriggers({ projectId })),
    getCadenceTrigger: async (projectId, id) => result(GetTriggerResponseSchema, cadenceTriggers().getTrigger({ projectId, id })),
    createCadenceTrigger: async (projectId, body) =>
      result(CreateTriggerResponseSchema, cadenceTriggers().createTrigger({ projectId, body: dtoToProto(TriggerSchema, body) })),
    updateCadenceTrigger: async (projectId, id, body) =>
      result(UpdateTriggerResponseSchema, cadenceTriggers().updateTrigger({ projectId, id, body: dtoToProto(TriggerSchema, body) })),
    deleteCadenceTrigger: async (projectId, id) => {
      await cadenceTriggers().deleteTrigger({ projectId, id })
    },
    setCadenceTriggerEnabled: async (projectId, id, enabled) =>
      result(SetTriggerEnabledResponseSchema, cadenceTriggers().setTriggerEnabled({ projectId, id, enabled })),
    bindCadenceTask: async (projectId, id, hagiTaskId, enabled) =>
      result(BindHagiTaskResponseSchema, cadenceTriggers().bindHagiTask({ projectId, id, hagiTaskId, enabled })),
    unbindCadenceTask: async (projectId, id, hagiTaskId) =>
      result(UnbindHagiTaskResponseSchema, cadenceTriggers().unbindHagiTask({ projectId, id, hagiTaskId })),
    listCadenceBindings: async (projectId, id) => result(ListBindingsResponseSchema, cadenceTriggers().listBindings({ projectId, id })),
    fireCadenceTrigger: async (projectId, id) => result(FireTriggerResponseSchema, cadenceTriggers().fireTrigger({ projectId, id })),
    createCadenceTriggers: async (projectId, bodies) =>
      resultList(
        CreateTriggersResponseSchema,
        cadenceTriggers().createTriggers({ items: numbered(bodies, (body) => ({ projectId, body: dtoToProto(TriggerSchema, body) })) }),
      ),
    updateCadenceTriggers: async (projectId, entries) =>
      resultList(
        UpdateTriggersResponseSchema,
        cadenceTriggers().updateTriggers({ items: numbered(entries, ({ id, body }) => ({ projectId, id, body: dtoToProto(TriggerSchema, body) })) }),
      ),
    deleteCadenceTriggers: async (projectId, ids) => (await cadenceTriggers().deleteTriggers({ items: ids.map((id) => ({ projectId, id })) })).ids,
    setCadenceTriggersEnabled: async (projectId, ids, enabled) =>
      resultList(SetTriggersEnabledResponseSchema, cadenceTriggers().setTriggersEnabled({ items: ids.map((id) => ({ projectId, id, enabled })) })),
    bindCadenceTasks: async (projectId, entries) =>
      resultList(BindHagiTasksResponseSchema, cadenceTriggers().bindHagiTasks({ items: entries.map((entry) => ({ projectId, ...entry })) })),
    unbindCadenceTasks: async (projectId, entries) =>
      resultList(UnbindHagiTasksResponseSchema, cadenceTriggers().unbindHagiTasks({ items: entries.map((entry) => ({ projectId, ...entry })) })),
    listCadenceFirings: async (input) =>
      result(
        ListFiringsResponseSchema,
        cadenceFirings().listFirings({
          projectId: input.projectId,
          triggerId: input.triggerId,
          hagiTaskId: input.hagiTaskId,
          outcome: input.outcome,
          from: input.from ? timestampFromDate(new Date(input.from)) : undefined,
          to: input.to ? timestampFromDate(new Date(input.to)) : undefined,
          pageSize: input.pageSize,
          continuationToken: input.continuationToken,
          confirmationState: input.confirmationState,
        }),
      ),
    confirmCadenceFiring: async (projectId, firingId) => firingActionResult(firingId, ConfirmFiringResponseSchema, cadenceFirings().confirmFiring({ projectId, firingId })),
    cancelCadenceFiring: async (projectId, firingId) => firingActionResult(firingId, CancelFiringResponseSchema, cadenceFirings().cancelFiring({ projectId, firingId })),
    listCadenceTasks: async (projectId) => result(ListHagiTaskDefinitionsResponseSchema, cadenceTasks().listHagiTaskDefinitions({ projectId })),
    getCadenceTask: async (projectId, id) => result(GetHagiTaskDefinitionResponseSchema, cadenceTasks().getHagiTaskDefinition({ projectId, id })),
    createCadenceTask: async (projectId, body) =>
      result(CreateHagiTaskDefinitionResponseSchema, cadenceTasks().createHagiTaskDefinition({ projectId, body: dtoToProto(HagiTaskDefinitionSchema, body) })),
    updateCadenceTask: async (projectId, id, body) =>
      result(UpdateHagiTaskDefinitionResponseSchema, cadenceTasks().updateHagiTaskDefinition({ projectId, id, body: dtoToProto(HagiTaskDefinitionSchema, body) })),
    deleteCadenceTask: async (projectId, id) => {
      await cadenceTasks().deleteHagiTaskDefinition({ projectId, id })
    },
    createCadenceTasks: async (projectId, bodies) =>
      resultList(
        CreateHagiTaskDefinitionsResponseSchema,
        cadenceTasks().createHagiTaskDefinitions({ items: numbered(bodies, (body) => ({ projectId, body: dtoToProto(HagiTaskDefinitionSchema, body) })) }),
      ),
    updateCadenceTasks: async (projectId, entries) =>
      resultList(
        UpdateHagiTaskDefinitionsResponseSchema,
        cadenceTasks().updateHagiTaskDefinitions({ items: numbered(entries, ({ id, body }) => ({ projectId, id, body: dtoToProto(HagiTaskDefinitionSchema, body) })) }),
      ),
    deleteCadenceTasks: async (projectId, ids) => (await cadenceTasks().deleteHagiTaskDefinitions({ items: ids.map((id) => ({ projectId, id })) })).ids,
    runCadenceTask: async (projectId, id) =>
      result(RunHagiTaskDefinitionOnceResponseSchema, cadenceTasks().runHagiTaskDefinitionOnce({ projectId, id })),
    cadenceDeciderFire: async (input) =>
      result(FireResponseSchema, cadenceDecider().fire({ triggerId: input.triggerId, hagiTaskId: input.hagiTaskId, sessionId: input.sessionId })),
    listVaults: async () => result(ListVaultsResponseSchema, vaults().listVaults({})),
    createVault: async (requestBody) => result(CreateVaultResponseSchema, vaults().createVault({ body: dtoToProto(CreateVaultRequestDtoSchema, requestBody) })),
    updateVault: async (id, requestBody) => result(UpdateVaultResponseSchema, vaults().updateVault({ id, body: dtoToProto(UpdateVaultRequestDtoSchema, requestBody) })),
    deleteVault: async (id, deleteLocalFiles) => result(DeleteVaultResponseSchema, vaults().deleteVault({ id, deleteLocalFiles: deleteLocalFiles ?? false })),
    createVaults: async (items) =>
      heroResults(CreateVaultsResponseSchema, vaults().createVaults({ items: numbered(items, (item) => dtoToProto(CreateVaultRequestDtoSchema, item)) })),
    patchVault: async (patch) => result(UpdateVaultResponseSchema, vaults().updateVault({ patch })),
    updateVaults: async (items) => heroResults(UpdateVaultsResponseSchema, vaults().updateVaults({ items })),
    deleteVaults: async (items) => heroResults(DeleteVaultsResponseSchema, vaults().deleteVaults({ items })),
    listVaultFiles: async (id, path) => result(GetVaultFilesResponseSchema, vaults().getVaultFiles({ id, path })),
    previewVaultFile: async (id, path) => result(GetVaultFilePreviewResponseSchema, vaults().getVaultFilePreview({ id, path })),
    archiveChat: async (sessionId) => result(ArchiveChatSessionResponseSchema, sessions().archiveChatSession({ sessionId })),
    listLocalSkills: async (options = {}) =>
      result(
        GetLocalSkillsResponseSchema,
        skills().getLocalSkills({
          ...(options.projectId ? { projectId: options.projectId } : {}),
          ...(options.skillKitId ? { skillKitId: options.skillKitId } : {}),
        }),
      ),
    getBuiltInSkillDetail: async (slug) => result(GetBuiltInSkillDetailResponseSchema, skills().getBuiltInSkillDetail({ slug })),
    listUserSkillBases: async () => result(ListUserSkillBasesResponseSchema, skills().listUserSkillBases({})),
    addUserSkillBase: async (path, label) =>
      result(AddUserSkillBaseResponseSchema, skills().addUserSkillBase({ body: dtoToProto(AddUserSkillBaseRequestDtoSchema, { path, ...(label ? { label } : {}) }) })),
    removeUserSkillBase: async (baseId) => result(RemoveUserSkillBaseResponseSchema, skills().removeUserSkillBase({ baseId })),
    rescanUserSkillBase: async (baseId) => result(RescanUserSkillBaseResponseSchema, skills().rescanUserSkillBase({ baseId })),
    setUserSkillBaseExcludedFolders: async (baseId, folders) =>
      result(
        SetUserSkillBaseExcludedFoldersResponseSchema,
        skills().setUserSkillBaseExcludedFolders({
          body: dtoToProto(SetUserSkillBaseExcludedFoldersRequestDtoSchema, { baseId, folders }),
        }),
      ),
    setUserSkillBaseRoutingRules: async (baseId, rules) =>
      result(
        SetUserSkillBaseRoutingRulesResponseSchema,
        skills().setUserSkillBaseRoutingRules({
          body: dtoToProto(SetUserSkillBaseRoutingRulesRequestDtoSchema, { baseId, rules }),
        }),
      ),
    setUserSkillEnabled: async (baseId, skillSlug, enabled) =>
      result(
        SetUserSkillEnabledResponseSchema,
        skills().setUserSkillEnabled({
          body: dtoToProto(SetUserSkillEnabledRequestDtoSchema, { baseId, skillSlug, enabled }),
        }),
      ),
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
    listSkillKits: async () => skillKitCall(() => result(ListSkillKitsResponseSchema, skills().listSkillKits({}))),
    createSkillKit: async (name) => skillKitCall(() => result(CreateSkillKitResponseSchema, skills().createSkillKit({ body: dtoToProto(CreateSkillKitRequestDtoSchema, { name }) }))),
    renameSkillKit: async (kitId, name) =>
      skillKitCall(() => result(RenameSkillKitResponseSchema, skills().renameSkillKit({ kitId, body: dtoToProto(RenameSkillKitRequestDtoSchema, { name }) }))),
    deleteSkillKit: async (kitId, confirmedBoundHeroCount) =>
      skillKitCall(async () => {
        await skills().deleteSkillKit(confirmedBoundHeroCount !== undefined ? { kitId, confirmedBoundHeroCount } : { kitId })
      }),
    putSkillKitFile: async (kitId, name, content) =>
      skillKitCall(() =>
        result(
          PutSkillKitFileResponseSchema,
          skills().putSkillKitFile({
            kitId,
            body: dtoToProto(PutSkillKitFileRequestDtoSchema, { name, content: Buffer.from(content).toString("base64") }),
          }),
        ),
      ),
    getSkillKitFile: async (kitId, name) =>
      skillKitCall(async () => {
        const file = await result<{ name: string; content: string }>(GetSkillKitFileResponseSchema, skills().getSkillKitFile({ kitId, name }))
        return { name: file.name, content: new Uint8Array(Buffer.from(file.content ?? "", "base64")) }
      }),
    deleteSkillKitFile: async (kitId, name) =>
      skillKitCall(() => result(DeleteSkillKitFileResponseSchema, skills().deleteSkillKitFile({ kitId, name }))),
    setSkillKitLoadsForEveryHero: async (kitId, loadsForEveryHero) =>
      skillKitCall(() =>
        result(
          SetSkillKitLoadsForEveryHeroResponseSchema,
          skills().setSkillKitLoadsForEveryHero({
            kitId,
            body: dtoToProto(SetSkillKitLoadsForEveryHeroRequestDtoSchema, { loadsForEveryHero }),
          }),
        ),
      ),
    setSkillKitBaseSkills: async (kitId, baseSkills) =>
      skillKitCall(() =>
        result(
          SetSkillKitBaseSkillsResponseSchema,
          skills().setSkillKitBaseSkills({
            kitId,
            body: dtoToProto(SetSkillKitBaseSkillsRequestDtoSchema, { baseSkills }),
          }),
        ),
      ),
    listSkillKitSkills: async (kitIds) => skillKitCall(() => result(ListSkillKitSkillsResponseSchema, skills().listSkillKitSkills({ kitIds: kitIds ?? [] }))),
    getEvolutionSettings: async () => skillKitCall(() => result(GetEvolutionSettingsResponseSchema, skills().getEvolutionSettings({}))),
    setEvolutionSettings: async (settings) =>
      skillKitCall(() => result(SetEvolutionSettingsResponseSchema, skills().setEvolutionSettings({ body: dtoToProto(EvolutionSettingsDtoSchema, settings) }))),
    acquireLock: async (input) => {
      const response = await resourceLocks().acquireLock({
        lockId: input.lockId,
        ownerId: input.ownerId,
        leaseSeconds: input.leaseSeconds,
        label: input.label,
        sessionId: input.sessionId,
        callback: input.callback,
      })
      return { ...mapLockStatus(response.result!), ...(response.callbackRegistered ? { callbackRegistered: true } : {}) }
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

    acquireResourceLease: async (input) => {
      const response = await resourceLeases().acquireLease({
        projectId: input.projectId,
        claims: input.claims.map((claim) => ({ name: claim.name, scope: claim.scope ?? "", workingDirectory: claim.workingDirectory })),
        kind: input.kind,
        sessionId: input.sessionId,
        label: input.label,
        leaseSeconds: input.leaseSeconds,
        queueAliveSeconds: input.queueAliveSeconds,
        queueTimeoutSeconds: input.queueTimeoutSeconds,
        fingerprint: input.fingerprint,
        variant: input.variant,
        amounts: toWireAmounts(input.amounts),
        callback: input.callback,
      })
      return {
        ...mapResourceLeaseView(response),
        priorRun: mapPriorRun(response.priorRun),
        ...(response.callbackRegistered ? { callbackRegistered: true } : {}),
      }
    },
    getResourceLease: async (input, signal) => {
      const response = await resourceLeases().getLease(
        { leaseId: input.leaseId, resourceKeys: input.resourceKeys, waitSeconds: input.waitSeconds },
        { signal },
      )
      return mapResourceLeaseView(response)
    },
    renewResourceLease: async (input, signal) => {
      const response = await resourceLeases().renewLease(
        {
          leaseId: input.leaseId,
          resourceKeys: input.resourceKeys,
          memoryCurrentBytes: input.memoryCurrentBytes === undefined ? undefined : BigInt(Math.trunc(input.memoryCurrentBytes)),
        },
        { signal },
      )
      return mapResourceLease(response.lease!)
    },
    releaseResourceLease: async (input) => {
      const response = await resourceLeases().releaseLease({ leaseId: input.leaseId, resourceKeys: input.resourceKeys })
      return mapResourceLease(response.lease!)
    },
    completeResourceRun: async (input) => {
      const response = await resourceLeases().completeRun({
        leaseId: input.leaseId,
        projectId: input.projectId,
        resourceName: input.resourceName,
        variant: input.variant,
        fingerprint: input.fingerprint,
        queueMs: BigInt(Math.trunc(input.queueMs)),
        runMs: BigInt(Math.trunc(input.runMs)),
        memoryPeakBytes: input.memoryPeakBytes === undefined ? undefined : BigInt(Math.trunc(input.memoryPeakBytes)),
        cpuSeconds: input.cpuSeconds,
        vramPeakBytes: input.vramPeakBytes === undefined ? undefined : BigInt(Math.trunc(input.vramPeakBytes)),
        exitCode: input.exitCode,
        oomKilled: input.oomKilled ?? false,
        leaseLost: input.leaseLost ?? false,
        resultFiles: (input.resultFiles ?? []).map((file) => ({ kind: file.kind, name: file.name, content: file.content })),
      })
      return { priorRun: mapPriorRun(response.priorRun), missingRequiredFields: [...response.missingRequiredFields] }
    },
    listResources: async (input = {}) =>
      mapResourceList(await resourceLeases().listResources({ projectId: input.projectId, workingDirectory: input.workingDirectory })),
    getResource: async (input) => {
      const response = await resourceLeases().getResource({
        name: input.name,
        projectId: input.projectId,
        workingDirectory: input.workingDirectory,
        variant: input.variant,
      })
      return mapResourceDefinition(response.resource!)
    },
    registerResource: async (input) => {
      const response = await resourceLeases().registerResource({
        name: input.name,
        type: input.type,
        scope: input.scope,
        request: toWireAmounts(input.request),
        pin: input.pin ?? false,
        concurrency: input.concurrency ?? 0,
        perHour: input.perHour ?? 0,
        reportFields: (input.reportFields ?? []).map((field) => ({ name: field.name, description: field.description, required: field.required })),
        parsers: (input.parsers ?? []).map((parser) => ({ kind: parser.kind, path: parser.path })),
        displayName: input.displayName ?? "",
        description: input.description ?? "",
        tags: input.tags ?? [],
      })
      return mapResourceDefinition(response.resource!)
    },
    getResourceSchedulerSnapshot: async () => {
      const response = await resourceLeases().getSchedulerSnapshot({})
      return mapSchedulerSnapshot(response.snapshot!)
    },
    reportResourceRun: async (input) => {
      const response = await resourceLeases().reportRun({ leaseId: input.leaseId, fields: { ...input.fields } })
      return { reportFields: mapReportFields(response.reportFields), missingRequiredFields: [...response.missingRequiredFields] }
    },
    listResourceRuns: async (input) =>
      mapRunList(
        await resourceLeases().listRuns({
          resourceName: input.resourceName,
          projectId: input.projectId,
          variant: input.variant,
          limit: input.limit,
        }),
      ),

    getBacklogBrief: async (actor) => backlogResult(backlog().getBacklogBrief({ actor: backlogActorToProto(actor) }), mapBacklogBrief),
    listBacklogItems: async (input = {}) => {
      const response = await backlog().listBacklogItems({
        milestoneId: input.milestoneId ?? undefined,
        status: input.status ?? undefined,
        ...backlogOwnerFilterToProto(input.owner),
        archive: backlogArchiveFilterToProto(input.archive),
        dueFrom: input.dueFrom ?? undefined,
        dueTo: input.dueTo ?? undefined,
        overdueOnly: input.overdueOnly ?? false,
      })
      return response.result.map(mapBacklogItem)
    },
    getBacklogItem: async (itemId) => backlogResult(backlog().getBacklogItem({ itemId }), mapBacklogItemDetail),
    listBacklogItemsByReference: async (kind, id) => {
      const response = await backlog().listBacklogItemsByReference({ kind, id })
      return response.result.map(mapBacklogReferenceMatch)
    },
    listBacklogMilestones: async (includeArchived = false) => {
      const response = await backlog().listBacklogMilestones({ includeArchived })
      return response.result.map(mapBacklogMilestone)
    },
    getBacklogSettings: async () => backlogResult(backlog().getBacklogSettings({}), mapBacklogSettings),
    listBacklogFeed: async (input) => {
      const response = await backlog().listBacklogFeed({
        who: input.who,
        actor: input.actor ? backlogActorToProto(input.actor) : undefined,
        targetKind: input.targetKind ?? undefined,
        targetId: input.targetId ?? undefined,
        limit: backlogFeedLimitToProto(input.limit),
      })
      return response.result.map(mapBacklogEvent)
    },
    checkBacklog: async () => backlogResult(backlog().checkBacklog({}), mapBacklogCheckReport),

    createBacklogMilestone: async (input) =>
      backlogResult(
        backlog().createBacklogMilestone(backlogRequests.createBacklogMilestone(input)),
        mapBacklogMilestoneWrite,
      ),
    updateBacklogMilestone: async (input) =>
      backlogResult(
        backlog().updateBacklogMilestone(backlogRequests.updateBacklogMilestone(input)),
        mapBacklogMilestoneWrite,
      ),
    setBacklogMilestoneStatus: async (input) =>
      backlogResult(
        backlog().setBacklogMilestoneStatus(backlogRequests.setBacklogMilestoneStatus(input)),
        mapBacklogMilestoneWrite,
      ),
    archiveBacklogMilestone: async (input) =>
      backlogResult(
        backlog().archiveBacklogMilestone(backlogRequests.archiveBacklogMilestone(input)),
        mapBacklogMilestoneWrite,
      ),
    unarchiveBacklogMilestone: async (input) =>
      backlogResult(
        backlog().unarchiveBacklogMilestone(backlogRequests.unarchiveBacklogMilestone(input)),
        mapBacklogMilestoneWrite,
      ),

    createBacklogItem: async (input) =>
      backlogResult(
        backlog().createBacklogItem(backlogRequests.createBacklogItem(input)),
        mapBacklogItemWrite,
      ),
    updateBacklogItem: async (input) =>
      backlogResult(
        backlog().updateBacklogItem(backlogRequests.updateBacklogItem(input)),
        mapBacklogItemWrite,
      ),
    rankBacklogItem: async (input) =>
      backlogResult(
        backlog().rankBacklogItem(backlogRequests.rankBacklogItem(input)),
        mapBacklogItemWrite,
      ),
    setBacklogItemStatus: async (input) =>
      backlogResult(
        backlog().setBacklogItemStatus(backlogRequests.setBacklogItemStatus(input)),
        mapBacklogItemWrite,
      ),
    assignBacklogItem: async (input) =>
      backlogResult(
        backlog().assignBacklogItem(backlogRequests.assignBacklogItem(input)),
        mapBacklogItemWrite,
      ),
    claimBacklogItem: async (input) => backlogResult(backlog().claimBacklogItem(backlogRequests.claimBacklogItem(input)), mapBacklogClaim),
    closeBacklogItem: async (input) =>
      backlogResult(
        backlog().closeBacklogItem(backlogRequests.closeBacklogItem(input)),
        mapBacklogItemWrite,
      ),
    reopenBacklogItem: async (input) =>
      backlogResult(
        backlog().reopenBacklogItem(backlogRequests.reopenBacklogItem(input)),
        mapBacklogItemWrite,
      ),
    archiveBacklogItem: async (input) =>
      backlogResult(
        backlog().archiveBacklogItem(backlogRequests.archiveBacklogItem(input)),
        mapBacklogItemWrite,
      ),
    unarchiveBacklogItem: async (input) =>
      backlogResult(
        backlog().unarchiveBacklogItem(backlogRequests.unarchiveBacklogItem(input)),
        mapBacklogItemWrite,
      ),
    linkBacklogItem: async (input) =>
      backlogResult(
        backlog().linkBacklogItem(backlogRequests.linkBacklogItem(input)),
        mapBacklogItemWrite,
      ),
    unlinkBacklogItem: async (input) =>
      backlogResult(
        backlog().unlinkBacklogItem(backlogRequests.unlinkBacklogItem(input)),
        mapBacklogItemWrite,
      ),
    // Batch writes: one call, all or nothing; results come back in input order.
    createBacklogMilestones: async (inputs) => (await backlog().createBacklogMilestones({ items: inputs.map(backlogRequests.createBacklogMilestone) })).result.map(mapBacklogMilestoneWrite),
    updateBacklogMilestones: async (inputs) => (await backlog().updateBacklogMilestones({ items: inputs.map(backlogRequests.updateBacklogMilestone) })).result.map(mapBacklogMilestoneWrite),
    setBacklogMilestoneStatuses: async (inputs) => (await backlog().setBacklogMilestoneStatuses({ items: inputs.map(backlogRequests.setBacklogMilestoneStatus) })).result.map(mapBacklogMilestoneWrite),
    archiveBacklogMilestones: async (inputs) => (await backlog().archiveBacklogMilestones({ items: inputs.map(backlogRequests.archiveBacklogMilestone) })).result.map(mapBacklogMilestoneWrite),
    unarchiveBacklogMilestones: async (inputs) => (await backlog().unarchiveBacklogMilestones({ items: inputs.map(backlogRequests.unarchiveBacklogMilestone) })).result.map(mapBacklogMilestoneWrite),
    createBacklogItems: async (inputs) => (await backlog().createBacklogItems({ items: inputs.map(backlogRequests.createBacklogItem) })).result.map(mapBacklogItemWrite),
    updateBacklogItems: async (inputs) => (await backlog().updateBacklogItems({ items: inputs.map(backlogRequests.updateBacklogItem) })).result.map(mapBacklogItemWrite),
    rankBacklogItems: async (inputs) => (await backlog().rankBacklogItems({ items: inputs.map(backlogRequests.rankBacklogItem) })).result.map(mapBacklogItemWrite),
    setBacklogItemStatuses: async (inputs) => (await backlog().setBacklogItemStatuses({ items: inputs.map(backlogRequests.setBacklogItemStatus) })).result.map(mapBacklogItemWrite),
    assignBacklogItems: async (inputs) => (await backlog().assignBacklogItems({ items: inputs.map(backlogRequests.assignBacklogItem) })).result.map(mapBacklogItemWrite),
    claimBacklogItems: async (inputs) => (await backlog().claimBacklogItems({ items: inputs.map(backlogRequests.claimBacklogItem) })).result.map(mapBacklogClaim),
    closeBacklogItems: async (inputs) => (await backlog().closeBacklogItems({ items: inputs.map(backlogRequests.closeBacklogItem) })).result.map(mapBacklogItemWrite),
    reopenBacklogItems: async (inputs) => (await backlog().reopenBacklogItems({ items: inputs.map(backlogRequests.reopenBacklogItem) })).result.map(mapBacklogItemWrite),
    archiveBacklogItems: async (inputs) => (await backlog().archiveBacklogItems({ items: inputs.map(backlogRequests.archiveBacklogItem) })).result.map(mapBacklogItemWrite),
    unarchiveBacklogItems: async (inputs) => (await backlog().unarchiveBacklogItems({ items: inputs.map(backlogRequests.unarchiveBacklogItem) })).result.map(mapBacklogItemWrite),
    linkBacklogItems: async (inputs) => (await backlog().linkBacklogItems({ items: inputs.map(backlogRequests.linkBacklogItem) })).result.map(mapBacklogItemWrite),
    unlinkBacklogItems: async (inputs) => (await backlog().unlinkBacklogItems({ items: inputs.map(backlogRequests.unlinkBacklogItem) })).result.map(mapBacklogItemWrite),

    adoptBacklogProposal: async (input) =>
      backlogResult(
        backlog().adoptBacklogProposal({
          actor: backlogActorToProto(input.actor),
          proposalId: input.proposalId,
          milestoneId: input.milestoneId ?? undefined,
          reason: input.reason ?? undefined,
        }),
        mapBacklogItem,
      ),
    handBacklogItemToAgent: async (input) =>
      backlogResult(
        backlog().handBacklogItemToAgent({
          actor: backlogActorToProto(input.actor),
          itemId: input.itemId,
          expectedRevision: backlogRevisionToProto(input.expectedRevision),
          target: input.target,
          projectId: input.projectId,
          reason: input.reason ?? undefined,
        }),
        mapBacklogHandToAgentWrite,
      ),

    updateBacklogSettings: async (input) =>
      backlogResult(
        backlog().updateBacklogSettings({
          actor: backlogActorToProto(input.actor),
          expectedRevision: backlogRevisionToProto(input.expectedRevision),
          dueSoonDays: input.dueSoonDays,
          defaultDefinitionOfDone: input.defaultDefinitionOfDone,
          reason: input.reason ?? undefined,
        }),
        mapBacklogSettingsWrite,
      ),

    validateProjectBranch: async (projectId, branchName, repositoryPath) =>
      result(ValidateProjectBranchResponseSchema, projects().validateProjectBranch({ projectId, branchName, ...(repositoryPath ? { repositoryPath } : {}) })),
    validateProjectPath: async (path) => result(ValidateProjectPathResponseSchema, projects().validateProjectPath({ path })),
    scanGitRepositories: async (rootPath, maxDepth = 3, excludeHidden = true) =>
      result(ScanGitRepositoriesResponseSchema, projects().scanGitRepositories({ body: dtoToProto(ScanGitReposRequestDtoSchema, { rootPath, maxDepth, excludeHidden }) })),
    getProjectVaults: async (projectId) => result(GetProjectVaultsResponseSchema, projects().getProjectVaults({ projectId })),
    getProjectGitWatchStatus: async (projectId) => result(GetProjectGitWatchStatusResponseSchema, projects().getProjectGitWatchStatus({ projectId })),
    listOpenSpecChanges: async (input) =>
      result(ListOpenSpecChangesResponseSchema, openspec().listOpenSpecChanges({ ...(input.projectId ? { projectId: input.projectId } : {}), ...(input.projectPath ? { projectPath: input.projectPath } : {}) })),
    countUnlinkedOpenSpecChanges: async (projectId) => result(CountUnlinkedOpenSpecChangesResponseSchema, sessionProposal().countUnlinkedOpenSpecChanges({ projectId })),
    switchStoppedSessionAgent: async (sessionId, heroId) =>
      result(SwitchStoppedAgentResponseSchema, sessions().switchStoppedAgent({ sessionId, body: dtoToProto(SwitchStoppedSessionAgentRequestSchema, { heroId }) })),
    getTokenMonitorHistory: async (input) =>
      result(
        GetTokenMonitorHistoryResponseSchema,
        statistics().getTokenMonitorHistory(dtoToProto(GetTokenMonitorHistoryRequestSchema, { from: input.from, to: input.to, pageSize: input.pageSize, pageToken: input.pageToken })),
      ),
    getTokenMonitorHourlyUsage: async (input) =>
      result(GetTokenMonitorHourlyUsageResponseSchema, statistics().getTokenMonitorHourlyUsage(dtoToProto(GetTokenMonitorHourlyUsageRequestSchema, { from: input.from, to: input.to }))),
    getTokenMonitorTimeOfDayRates: async () => result(GetTokenMonitorTimeOfDayRatesResponseSchema, statistics().getTokenMonitorTimeOfDayRates({})),
    listActivities: async (input) => {
      const response = await activityLedger().listActivities({
        actor: input.actor,
        action: input.action,
        sessionId: input.sessionId,
        since: input.since ? timestampFromDate(new Date(input.since)) : undefined,
        limit: input.limit,
      })
      const lists = protoToDto<{ userEntries: ActivityEntryDto[]; agentEntries: ActivityEntryDto[] }>(ListActivitiesResponseSchema, response)
      return { user: lists.userEntries, agent: lists.agentEntries }
    },
    getHeroBattleReport: async (date) => result(GetHeroBattleReportResponseSchema, statistics().getHeroBattleReport(date ? { date } : {})),
    getGitConfig: async () => result(GetGitConfigResponseSchema, gitConfig().getGitConfig({})),
    updateGitConfig: async (body) => result(UpdateGitConfigResponseSchema, gitConfig().updateGitConfig({ body: dtoToProto(GitConfigUpdateRequestDtoSchema, body) })),
    getGitStatus: async (input) =>
      result(
        GetGitStatusResponseSchema,
        git().getGitStatus({
          ...(input.projectId ? { projectId: input.projectId } : {}),
          ...(input.repositoryPath ? { repositoryPath: input.repositoryPath } : {}),
          forceRefresh: input.forceRefresh ?? false,
        }),
      ),
    getGitBranch: async (projectId) => result(GetGitBranchResponseSchema, git().getGitBranch({ projectId })),
    getGitChangedFiles: async (input) =>
      result(GetGitChangedFilesResponseSchema, git().getGitChangedFiles({ projectId: input.projectId, repositoryPath: input.repositoryPath ?? "" })),
    getRecentChangedRemotes: async () => result(GetRecentChangedRemotesResponseSchema, git().getRecentChangedRemotes({})),
    stageGitFile: async (input) =>
      result(
        StageGitFileResponseSchema,
        git().stageGitFile({
          ...(input.projectId ? { projectId: input.projectId } : {}),
          ...(input.repositoryPath ? { repositoryPath: input.repositoryPath } : {}),
          filePath: input.filePath,
        }),
      ),
    unstageGitFile: async (input) =>
      result(
        UnstageGitFileResponseSchema,
        git().unstageGitFile({
          ...(input.projectId ? { projectId: input.projectId } : {}),
          ...(input.repositoryPath ? { repositoryPath: input.repositoryPath } : {}),
          filePath: input.filePath,
        }),
      ),
    stageAllGitFiles: async (input) =>
      result(
        StageAllGitFilesResponseSchema,
        git().stageAllGitFiles({
          ...(input.projectId ? { projectId: input.projectId } : {}),
          ...(input.repositoryPath ? { repositoryPath: input.repositoryPath } : {}),
        }),
      ),
    unstageAllGitFiles: async (input) =>
      result(
        UnstageAllGitFilesResponseSchema,
        git().unstageAllGitFiles({
          ...(input.projectId ? { projectId: input.projectId } : {}),
          ...(input.repositoryPath ? { repositoryPath: input.repositoryPath } : {}),
        }),
      ),
    commitGit: async (input) =>
      result(
        CommitGitResponseSchema,
        git().commitGit({
          ...(input.projectId ? { projectId: input.projectId } : {}),
          ...(input.repositoryPath ? { repositoryPath: input.repositoryPath } : {}),
          body: { message: input.message, skipCi: input.skipCi ?? false },
        }),
      ),
    pushGit: async (input) =>
      result(
        PushGitResponseSchema,
        git().pushGit({
          ...(input.projectId ? { projectId: input.projectId } : {}),
          ...(input.repositoryPath ? { repositoryPath: input.repositoryPath } : {}),
        }),
      ),
    pullGit: async (input) =>
      result(
        PullGitResponseSchema,
        git().pullGit({
          ...(input.projectId ? { projectId: input.projectId } : {}),
          ...(input.repositoryPath ? { repositoryPath: input.repositoryPath } : {}),
        }),
      ),
    rebaseGit: async (input) =>
      result(
        RebaseGitResponseSchema,
        git().rebaseGit({
          ...(input.projectId ? { projectId: input.projectId } : {}),
          ...(input.repositoryPath ? { repositoryPath: input.repositoryPath } : {}),
        }),
      ),
    pushGitBatch: async (input) =>
      result(PushGitBatchResponseSchema, git().pushGitBatch({ body: dtoToProto(GitBatchOperationRequestDtoSchema, input) })),
    pullGitBatch: async (input) =>
      result(PullGitBatchResponseSchema, git().pullGitBatch({ body: dtoToProto(GitBatchOperationRequestDtoSchema, input) })),
    rebaseGitBatch: async (input) =>
      result(RebaseGitBatchResponseSchema, git().rebaseGitBatch({ body: dtoToProto(GitBatchOperationRequestDtoSchema, input) })),
    getMagpieConfiguration: async () => result(GetMagpieConfigurationResponseSchema, magpie().getMagpieConfiguration({})),
    saveMagpieConfiguration: async (body) =>
      result(SaveMagpieConfigurationResponseSchema, magpie().saveMagpieConfiguration({ body: dtoToProto(SaveMagpieServiceConfigurationDtoSchema, body) })),
    testMagpieConnection: async () => result(TestMagpieConnectionResponseSchema, magpie().testMagpieConnection({})),
    getMagpieStatus: async () => result(GetMagpieStatusResponseSchema, magpie().getMagpieStatus({})),
    getMagpieCatalog: async () => result(GetMagpieCatalogResponseSchema, magpie().getMagpieCatalog({})),
    refreshMagpieCatalog: async (executorId, body) =>
      result(RefreshMagpieCatalogResponseSchema, magpie().refreshMagpieCatalog({ executorId, body: dtoToProto(RefreshMagpieModelCatalogDtoSchema, body) })),
    listPlanningDirections: async (locale) =>
      protoToDto<{ directions: PlanningDirection[] }>(ListPlanningDirectionsResponseSchema, await planningDirections().listPlanningDirections({ locale: locale ?? "" })).directions,
    getPlanningDirectionDefaults: async () => result(GetPlanningDirectionDefaultsResponseSchema, planningDirections().getPlanningDirectionDefaults({})),
    updatePlanningDirectionDefaults: async (body) =>
      result(
        UpdatePlanningDirectionDefaultsResponseSchema,
        planningDirections().updatePlanningDirectionDefaults({ body: dtoToProto(ProposalPlanningDirectionDefaultsDtoSchema, body) }),
      ),
    getAgentCliMetadata: async () => protoToDto<Record<string, unknown>>(GetAgentCliMetadataResponseSchema, await agentCliMetadata().getAgentCliMetadata({})),
    getHeroRealtimeDashboard: async (limit) =>
      result(GetHeroRealtimeDashboardResponseSchema, heroes().getHeroRealtimeDashboard(limit === undefined ? {} : { limit })),
    updateHeroAgentCliEnablement: async (id, isEnabled) => {
      await heroSettings().updateAgentCliEnablement({ id, body: dtoToProto(UpdateHeroAgentCliEnablementDtoSchema, { isEnabled }) })
      return { id, isEnabled }
    },
    createHeroModel: async (body) => result(CreateHeroModelResponseSchema, heroSettings().createHeroModel({ body: dtoToProto(CreateHeroModelDtoSchema, body) })),
    updateHeroModel: async (modelId, body) => result(UpdateHeroModelResponseSchema, heroSettings().updateHeroModel({ modelId, body: dtoToProto(UpdateHeroModelDtoSchema, body) })),
    syncHeroModel: async (modelId, body) => result(SyncHeroModelResponseSchema, heroSettings().syncHeroModel({ modelId, body: dtoToProto(SyncHeroModelDtoSchema, body) })),
    deleteHeroModel: async (modelId, agentCliId) => result(DeleteHeroModelResponseSchema, heroSettings().deleteHeroModel({ modelId, agentCliId })),
    getSpecialEmergencyTeam: async () => result(GetSpecialEmergencyTeamResponseSchema, heroSettings().getSpecialEmergencyTeam({})),
    updateSpecialEmergencyTeam: async (body) =>
      result(UpdateSpecialEmergencyTeamResponseSchema, heroSettings().updateSpecialEmergencyTeam({ body: dtoToProto(UpdateHeroSpecialEmergencyTeamDtoSchema, body) })),
    getDefaultHero: async () => result(GetDefaultHeroResponseSchema, heroSettings().getDefaultHero({})),
    setDefaultHero: async (heroId) => {
      await heroSettings().setDefaultHero({ body: dtoToProto(UpdateDefaultHeroDtoSchema, { ...(heroId ? { heroId } : {}) }) })
      return { heroId: heroId ?? null }
    },
    listHeroScenarios: async () => result(ListHeroScenariosResponseSchema, heroScenarios().listHeroScenarios({})),
    listScenarioSelectableHeroes: async () => result(ListScenarioSelectableHeroesResponseSchema, heroScenarios().listScenarioSelectableHeroes({})),
    saveHeroScenarioRoster: async (scriptKey, body) =>
      result(SaveHeroScenarioRosterResponseSchema, heroScenarios().saveHeroScenarioRoster({ scriptKey, body: dtoToProto(SaveHeroScenarioRosterDtoSchema, body) })),
    listHeroScenarioFavorites: async () => result(ListHeroScenarioFavoritesResponseSchema, heroScenarios().listHeroScenarioFavorites({})),
    getHeroScenarioFavorite: async (id) => result(GetHeroScenarioFavoriteResponseSchema, heroScenarios().getHeroScenarioFavorite({ id })),
    createHeroScenarioFavorite: async (name, expectedLive) =>
      result(
        CreateHeroScenarioFavoriteResponseSchema,
        heroScenarios().createHeroScenarioFavorite({ name, ...(expectedLive ? { expectedLive: dtoToProto(HeroScenarioFavoriteLiveVersionsDtoSchema, expectedLive) } : {}) }),
      ),
    renameHeroScenarioFavorite: async (id, name, expectedVersion) =>
      result(RenameHeroScenarioFavoriteResponseSchema, heroScenarios().renameHeroScenarioFavorite({ id, name, expectedVersion })),
    updateHeroScenarioFavorite: async (id, expectedVersion, expectedLive) =>
      result(
        UpdateHeroScenarioFavoriteResponseSchema,
        heroScenarios().updateHeroScenarioFavorite({ id, expectedVersion, ...(expectedLive ? { expectedLive: dtoToProto(HeroScenarioFavoriteLiveVersionsDtoSchema, expectedLive) } : {}) }),
      ),
    deleteHeroScenarioFavorite: async (id, expectedVersion) => result(DeleteHeroScenarioFavoriteResponseSchema, heroScenarios().deleteHeroScenarioFavorite({ id, expectedVersion })),
    applyHeroScenarioFavorite: async (id, expectedVersion, expectedLive) =>
      result(
        ApplyHeroScenarioFavoriteResponseSchema,
        heroScenarios().applyHeroScenarioFavorite({ id, expectedVersion, ...(expectedLive ? { expectedLive: dtoToProto(HeroScenarioFavoriteLiveVersionsDtoSchema, expectedLive) } : {}) }),
      ),
    getSystemInfo: async () => protoToDto<Record<string, unknown>>(GetSystemInfoResponseSchema, await systemInfo().getSystemInfo({})),
    getInstancePaths: async () =>
      unimplementedBackendCall(
        "The backend is too old for instance paths: it does not provide GetInstancePaths. Upgrade the backend and try again.",
        async () => protoToDto<Record<string, unknown>>(GetInstancePathsResponseSchema, await instancePaths().getInstancePaths({})),
      ),
    getVersionInfo: async () => result(GetVersionInfoResponseSchema, versionInfo().getVersionInfo({})),
    getLatestVersion: async (channel) => result(GetLatestVersionResponseSchema, versions().getLatestVersion(channel ? { channel } : {})),
    getAvailableChannels: async () => result(GetAvailableChannelsResponseSchema, versions().getAvailableChannels({})),
    getVersionsForChannel: async (channel) => result(GetVersionsForChannelResponseSchema, versions().getVersionsForChannel(channel ? { channel } : {})),
    getContainerSettings: async () => result(GetContainerSettingsResponseSchema, system().getContainerSettings({})),
    getDeploymentInfo: async () => result(GetDeploymentInfoResponseSchema, system().getDeploymentInfo({})),

    getPathReferenceCandidates: async () => result(GetPathReferenceCandidatesResponseSchema, pathReferences().getPathReferenceCandidates({})),
    getProjectStandardWords: async (projectId, refresh = false) =>
      result(GetProjectStandardWordsResponseSchema, projects().getProjectStandardWords({ projectId, refresh })),
    getProjectStandardWordsManagement: async (projectId) =>
      result(GetProjectStandardWordsManagementResponseSchema, projects().getProjectStandardWordsManagement({ projectId })),
    saveProjectStandardWordsManagement: async (projectId, body) =>
      result(
        SaveProjectStandardWordsManagementResponseSchema,
        projects().saveProjectStandardWordsManagement({ projectId, body: dtoToProto(SaveProjectStandardWordsManagementRequestDtoSchema, body) }),
      ),
    getProjectTextFiles: async (projectId, path) =>
      result(GetProjectTextFilesResponseSchema, projectPrompts().getProjectTextFiles({ projectId, ...(path ? { path } : {}) })),
    getPromptLibrary: async (projectId) => result(GetPromptLibraryResponseSchema, projectPrompts().getPromptLibrary({ projectId })),
    saveProjectPrompt: async (projectId, fileName, body) =>
      result(SavePromptResponseSchema, projectPrompts().savePrompt({ projectId, fileName, body: dtoToProto(SaveProjectPromptRequestDtoSchema, body) })),
    deleteProjectPrompt: async (projectId, fileName, expectedHash) =>
      result(DeletePromptResponseSchema, projectPrompts().deletePrompt({ projectId, fileName, ...(expectedHash ? { expectedHash } : {}) })),
    saveProjectPrompts: async (projectId, items) =>
      promptResults(
        SavePromptsResponseSchema,
        projectPrompts().savePrompts({ projectId, items: numbered(items, ({ fileName, ...body }) => ({ fileName, body: dtoToProto(SaveProjectPromptRequestDtoSchema, body) })) }),
      ),
    deleteProjectPrompts: async (projectId, items) => promptResults(DeletePromptsResponseSchema, projectPrompts().deletePrompts({ projectId, items })),
    saveProjectPromptCollections: async (projectId, body) =>
      result(
        SavePromptCollectionsResponseSchema,
        projectPrompts().savePromptCollections({ projectId, body: dtoToProto(ReplaceProjectPromptCollectionsRequestDtoSchema, body) }),
      ),
    syncProjectPromptLibrary: async (projectId) => result(SyncPromptLibraryResponseSchema, projectPrompts().syncPromptLibrary({ projectId })),
    listGlobalPrompts: async (tag) => result(ListPromptsResponseSchema, prompts().listPrompts(tag ? { tag } : {})),
    refreshPromptImages: async (body) =>
      result(RefreshPromptImagesResponseSchema, prompts().refreshPromptImages({ body: dtoToProto(PromptImageRefreshRequestSchema, body) })),
    listDataSets: async (scope) => result(ListDatasetsResponseSchema, dataVault().listDatasets({ scope })),
    appendDataRecords: async (body) => result(AppendRecordsResponseSchema, dataVault().appendRecords(body)),
    hasDataRecords: async (scope, name, keys) => result(HasRecordsResponseSchema, dataVault().hasRecords({ scope, name, keys })),
    upsertDataRows: async (body) => result(UpsertRowsResponseSchema, dataVault().upsertRows(body)),
    getDataRows: async (scope, table, keys) => result(GetRowsResponseSchema, dataVault().getRows({ scope, table, keys })),
    deleteDataRows: async (body) => result(DeleteRowsResponseSchema, dataVault().deleteRows(body)),
    appendDataRecord: async (body) => result(AppendRecordResponseSchema, dataVault().appendRecord(body)),
    hasDataRecord: async (scope, name, key) => result(HasRecordResponseSchema, dataVault().hasRecord({ scope, name, key })),
    countDataRecords: async (body) => result(CountRecordsResponseSchema, dataVault().countRecords(body)),
    queryDataRecords: async (body) => result(QueryRecordsResponseSchema, dataVault().queryRecords(body)),
    getDataState: async (scope, task) => result(GetStateResponseSchema, dataVault().getState({ scope, task })),
    setDataState: async (body) => result(SetStateResponseSchema, dataVault().setState(body)),
    listDataStateHistory: async (body) => result(ListStateHistoryResponseSchema, dataVault().listStateHistory(body)),
    upsertDataRow: async (body) => result(UpsertRowResponseSchema, dataVault().upsertRow(body)),
    getDataRow: async (scope, table, key) => result(GetRowResponseSchema, dataVault().getRow({ scope, table, key })),
    deleteDataRow: async (body) => result(DeleteRowResponseSchema, dataVault().deleteRow(body)),
    queryDataRows: async (body) => result(QueryRowsResponseSchema, dataVault().queryRows(body)),
    listDataRowHistory: async (body) => result(ListRowHistoryResponseSchema, dataVault().listRowHistory(body)),
    listRemoteSagas: async (projectId) =>
      protoToDto<Record<string, unknown>>(ListSagasResponseSchema, await sagaOverview().listSagas(projectId ? { projectId } : {})),
    getRemoteSagaSummary: async (projectId, sagaId) => result(GetSagaSummaryResponseSchema, sagas().getSagaSummary({ projectId, sagaId })),
    getRemoteSagaFile: async (projectId, sagaId, kind) => {
      const kindMap: Record<"goal" | "research" | "acceptance" | "progress", SagaFileKind> = {
        goal: SagaFileKind.GOAL,
        research: SagaFileKind.RESEARCH,
        acceptance: SagaFileKind.ACCEPTANCE,
        progress: SagaFileKind.PROGRESS,
      }
      return result(GetSagaFileResponseSchema, sagas().getSagaFile({ projectId, sagaId, kind: kindMap[kind] }))
    },
    listHagiTaskSources: async () => result(ListHagiTaskSourcesResponseSchema, hagiTaskSources().listHagiTaskSources({})),
    addHagiTaskSource: async (path, displayName) =>
      result(AddHagiTaskSourceResponseSchema, hagiTaskSources().addHagiTaskSource({ body: dtoToProto(AddHagiTaskSourceRequestDtoSchema, { path, displayName }) })),
    setHagiTaskSourceEnabled: async (sourceId, enabled) =>
      result(
        SetHagiTaskSourceEnabledResponseSchema,
        hagiTaskSources().setHagiTaskSourceEnabled({ sourceId, body: dtoToProto(HagiTaskSourceEnabledRequestDtoSchema, { enabled }) }),
      ),
    removeHagiTaskSource: async (sourceId) => result(RemoveHagiTaskSourceResponseSchema, hagiTaskSources().removeHagiTaskSource({ sourceId })),
    refreshHagiTaskSources: async () => result(RefreshHagiTaskSourcesResponseSchema, hagiTaskSources().refreshHagiTaskSources({})),
    updateHagiTaskSourceOrder: async (sourceIds) =>
      result(
        UpdateHagiTaskSourceOrderResponseSchema,
        hagiTaskSources().updateHagiTaskSourceOrder({ body: dtoToProto(HagiTaskSourceOrderRequestDtoSchema, { sourceIds }) }),
      ),
    getCommunityGalleryIndex: async (refresh = false) => result(GetCommunityGalleryIndexResponseSchema, hagiTaskGallery().getCommunityGalleryIndex({ refresh })),
    getCommunityGalleryDetail: async (taskId) => result(GetCommunityGalleryDetailResponseSchema, hagiTaskGallery().getCommunityGalleryDetail({ taskId })),
    installCommunityGalleryTask: async (taskId) =>
      result(InstallCommunityGalleryTaskResponseSchema, hagiTaskGallery().installCommunityGalleryTask({ taskId })),
    upgradeCommunityGalleryTask: async (taskId) =>
      result(UpgradeCommunityGalleryTaskResponseSchema, hagiTaskGallery().upgradeCommunityGalleryTask({ taskId })),
    addHagiTaskSources: async (items) =>
      heroResults(AddHagiTaskSourcesResponseSchema, hagiTaskSources().addHagiTaskSources({ items: numbered(items, (item) => dtoToProto(AddHagiTaskSourceRequestDtoSchema, item)) })),
    setHagiTaskSourcesEnabled: async (items) => heroResults(SetHagiTaskSourcesEnabledResponseSchema, hagiTaskSources().setHagiTaskSourcesEnabled({ items })),
    removeHagiTaskSources: async (sourceIds) => heroResults(RemoveHagiTaskSourcesResponseSchema, hagiTaskSources().removeHagiTaskSources({ sourceIds })),
    setCommunityPresetsEnabled: async (items) => heroResults(SetCommunityPresetsEnabledResponseSchema, communityPresets().setCommunityPresetsEnabled({ items })),
    uninstallCommunityPresets: async (presetIds) => heroResults(UninstallCommunityPresetsResponseSchema, communityPresets().uninstallCommunityPresets({ presetIds })),
    listCommunityPresets: async () => result(ListCommunityPresetsResponseSchema, communityPresets().listCommunityPresets({})),
    installCommunityPreset: async (body) =>
      result(InstallCommunityPresetResponseSchema, communityPresets().installCommunityPreset({ body: dtoToProto(CommunityPresetInstallRequestDtoSchema, body) })),
    setCommunityPresetEnabled: async (presetId, enabled) =>
      result(
        SetCommunityPresetEnabledResponseSchema,
        communityPresets().setCommunityPresetEnabled({ presetId, body: dtoToProto(CommunityPresetEnabledRequestDtoSchema, { enabled }) }),
      ),
    uninstallCommunityPreset: async (presetId) => result(UninstallCommunityPresetResponseSchema, communityPresets().uninstallCommunityPreset({ presetId })),
    refreshCommunityPresets: async () => {
      await communityPresets().refreshCommunityPresets({})
      return { refreshed: true }
    },
    correctProposalName: async (sessionId, newProposalName, correctionMethod = "cli") =>
      result(
        CorrectProposalNameResponseSchema,
        sessionWorkspace().correctProposalName({
          sessionId,
          body: dtoToProto(CorrectProposalNameRequestDtoSchema, { newProposalName, correctionMethod }),
        }),
      ),
    updateSessionCessionId: async (sessionId) => result(UpdateCessionIdResponseSchema, sessionWorkspace().updateCessionId({ sessionId })),
    getDailyAchievements: async () => result(GetDailyAchievementsResponseSchema, achievements().getDailyAchievements({})),
    ingestAchievementEvent: async (body) =>
      result(IngestAchievementEventResponseSchema, achievements().ingestAchievementEvent({ body: dtoToProto(AchievementEventRequestDtoSchema, body) })),
    getGlobalAchievements: async () => result(GetGlobalAchievementsResponseSchema, achievements().getGlobalAchievements({})),
    getUserPoints: async () => result(GetUserPointsResponseSchema, achievements().getUserPoints({})),
    getAgentTemplateManifest: async () => result(GetAgentTemplateManifestResponseSchema, templates().getAgentTemplateManifest({})),
    getAgentTemplateTypeIndex: async (templateType, locale) =>
      result(GetAgentTemplateTypeIndexResponseSchema, templates().getAgentTemplateTypeIndex({ templateType, ...(locale ? { locale } : {}) })),
    getAgentTemplateDetail: async (templateType, templateFileName) =>
      result(GetAgentTemplateDetailResponseSchema, templates().getAgentTemplateDetail({ templateType, templateFileName })),
    getCharacterTemplateManifest: async () => result(GetCharacterTemplateManifestResponseSchema, templates().getCharacterTemplateManifest({})),
    getCharacterTemplateDetail: async (templateFileName) =>
      result(GetCharacterTemplateDetailResponseSchema, templates().getCharacterTemplateDetail({ templateFileName })),
    getHistoricalTimeline: async (input) =>
      result(GetHistoricalTimelineResponseSchema, statistics().getHistoricalTimeline(dtoToProto(GetHistoricalTimelineRequestSchema, input))),
    getHistoricalTimelineSamples: async () => result(GetHistoricalTimelineSamplesResponseSchema, statistics().getHistoricalTimelineSamples({})),
    getServerTime: async () => result(GetServerTimeResponseSchema, serverTime().getServerTime({})),
    getGlobalCounters: async () => result(GetGlobalCountersResponseSchema, diagnostics().getGlobalCounters({})),
    getConcurrencyStatus: async () => result(GetConcurrencyStatusResponseSchema, diagnostics().getConcurrencyStatus({})),
    getConcurrencyLimit: async () => result(GetConcurrencyLimitResponseSchema, diagnostics().getConcurrencyLimit({})),
    activateConcurrencyOverclock: async () => result(ActivateConcurrencyOverclockResponseSchema, diagnostics().activateConcurrencyOverclock({})),
    getDlcDebugState: async (dlcId) => result(GetDlcDebugStateResponseSchema, diagnostics().getDlcDebugState(dlcId ? { dlcId } : {})),
    updateDlcDebugState: async (body) =>
      result(UpdateDlcDebugStateResponseSchema, diagnostics().updateDlcDebugState({ body: dtoToProto(UpdateDlcDebugStateRequestDtoSchema, body) })),
    getDatabaseInfo: async () => result(GetDatabaseInfoResponseSchema, appManagement().getDatabaseInfo({})),
    getSaveCatalog: async () => result(GetSaveCatalogResponseSchema, appManagement().getSaveCatalog({})),
    activateSave: async (saveId) =>
      result(ActivateSaveResponseSchema, appManagement().activateSave({ body: dtoToProto(ActivateSaveRequestDtoSchema, { saveId }) })),
    resetSystem: async (confirmation) =>
      result(ResetSystemResponseSchema, appManagement().resetSystem({ body: dtoToProto(SystemResetRequestDtoSchema, { confirmation }) })),
    cleanArchivedSessions: async () => result(CleanArchivedSessionsResponseSchema, appManagement().cleanArchivedSessions({})),
    getImageStorageOverview: async () => result(GetImageStorageOverviewResponseSchema, appManagement().getImageStorageOverview({})),
    getMessageDatabaseOverview: async () => result(GetMessageDatabaseOverviewResponseSchema, appManagement().getMessageDatabaseOverview({})),
    getFrontendConfig: async () => result(GetFrontendConfigResponseSchema, frontendConfig().getFrontendConfig({})),
    updateFrontendConfig: async (body) =>
      result(UpdateFrontendConfigResponseSchema, frontendConfig().updateFrontendConfig({ body: dtoToProto(UpdateFrontendConfigRequestDtoSchema, body) })),
    resetNotificationSettings: async () => result(ResetNotificationSettingsResponseSchema, frontendConfig().resetNotificationSettings({})),
    getStandardPhrases: async () => result(GetStandardPhrasesResponseSchema, standardPhrases().getStandardPhrases({})),
    updateStandardPhrases: async (body) =>
      result(UpdateStandardPhrasesResponseSchema, standardPhrases().updateStandardPhrases({ body: dtoToProto(StandardPhraseConfigurationDtoSchema, body) })),
    listFavorites: async (catalogId, sessionId) =>
      result(ListFavoritesResponseSchema, favorites().listFavorites({ catalogId, ...(sessionId ? { sessionId } : {}) })),
    getFavorite: async (id, catalogId, sessionId) =>
      result(GetFavoriteResponseSchema, favorites().getFavorite({ id, catalogId, ...(sessionId ? { sessionId } : {}) })),
    createFavorite: async (body) =>
      result(CreateFavoriteResponseSchema, favorites().createFavorite({ body: dtoToProto(CreateFavoriteRequestDtoSchema, body) })),
    updateFavorite: async (id, catalogId, sessionId, body) =>
      result(
        UpdateFavoriteResponseSchema,
        favorites().updateFavorite({ id, catalogId, ...(sessionId ? { sessionId } : {}), body: dtoToProto(UpdateFavoriteRequestDtoSchema, body) }),
      ),
    deleteFavorite: async (id, catalogId, sessionId) => {
      await favorites().deleteFavorite({ id, catalogId, ...(sessionId ? { sessionId } : {}) })
      return { deleted: true, id }
    },
    createFavorites: async (items) =>
      heroResults(CreateFavoritesResponseSchema, favorites().createFavorites({ items: numbered(items, (item) => dtoToProto(CreateFavoriteRequestDtoSchema, item)) })),
    updateFavorites: async (items) =>
      heroResults(
        UpdateFavoritesResponseSchema,
        favorites().updateFavorites({ items: numbered(items, ({ body, ...item }) => ({ ...item, body: dtoToProto(UpdateFavoriteRequestDtoSchema, body) })) }),
      ),
    deleteFavorites: async (items) => heroResults(DeleteFavoritesResponseSchema, favorites().deleteFavorites({ items })),
    getQuickActionConfigs: async () => result(GetQuickActionConfigsResponseSchema, quickActions().getQuickActionConfigs({})),
    executeQuickAction: async (body) =>
      result(ExecuteQuickActionResponseSchema, quickActions().executeQuickAction({ body: dtoToProto(QuickActionCommandDtoSchema, body) })),

    getDocsPresetIndex: async () => result(GetDocsPresetIndexResponseSchema, docsPresets().getDocsPresetIndex({})),
    getDocsProviderPreset: async (presetType, providerFileName) =>
      result(GetDocsProviderPresetResponseSchema, docsPresets().getDocsProviderPreset({ presetType, providerFileName })),
    streamInstallSkill: async function* (input) {
      for await (const event of skillInstallStream().streamInstallSkill(input)) {
        yield protoToDto<{ result?: Record<string, unknown> }>(StreamInstallSkillResponseSchema, event).result ?? {}
      }
    },
    getVersionIndex: async () => result(GetVersionIndexResponseSchema, versions().getVersionIndex({})),
    validateChannelOrdering: async (channel) =>
      result(ValidateChannelOrderingResponseSchema, versions().validateChannelOrdering({ channel })),
    createDemoProject: async () => result(CreateDemoProjectResponseSchema, projects().createDemoProject({})),
    persistHagiInput: async (body) =>
      result(
        PersistHagiInputResponseSchema,
        hagiInput().persistHagiInput({
          body: dtoToProto(HagiInputMessageRequestDtoSchema, {
            ...body,
            timestamp: body.timestamp ?? new Date().toISOString(),
          }),
        }),
      ),
    getHeroAvatarPortrait: async (avatarId) => result(GetHeroAvatarPortraitResponseSchema, heroSettings().getHeroAvatarPortrait({ avatarId })),
    listSharedCustomAvatars: async () => result(ListSharedCustomAvatarsResponseSchema, heroes().listSharedCustomAvatars({})),
    deleteSharedCustomAvatar: async (avatarId) => result(DeleteSharedCustomAvatarResponseSchema, heroes().deleteSharedCustomAvatar({ avatarId })),
    reorderSharedCustomAvatars: async (avatarIds) =>
      result(
        ReorderSharedCustomAvatarsResponseSchema,
        heroes().reorderSharedCustomAvatars({ body: dtoToProto(ReorderSharedCustomAvatarsDtoSchema, { avatarIds }) }),
      ),
    getHeroAvatarRotationSettings: async () => result(GetHeroAvatarRotationSettingsResponseSchema, heroes().getHeroAvatarRotationSettings({})),
    applyHeroAvatarRotation: async (body) =>
      result(ApplyHeroAvatarRotationResponseSchema, heroes().applyHeroAvatarRotation({ body: dtoToProto(ApplyHeroAvatarRotationDtoSchema, body) })),
    getHeroAvatarCatalog: async () => result(GetHeroAvatarCatalogResponseSchema, heroSettings().getHeroAvatarCatalog({})),
    setAvatarPluginEnablement: async (catalogKey, isEnabled) =>
      result(
        SetAvatarPluginEnablementResponseSchema,
        heroSettings().setAvatarPluginEnablement({ body: dtoToProto(HeroAvatarPluginEnablementRequestDtoSchema, { catalogKey, isEnabled }) }),
      ),
    clearAgentCliIcon: async (id) => {
      await heroSettings().clearAgentCliIcon({ id })
      return { id, cleared: true }
    },
    getSystemPromotes: async () => result(GetPromotesResponseSchema, system().getPromotes({})),
    getVoiceReminderCatalog: async () => result(GetVoiceReminderCatalogResponseSchema, notifications().getVoiceReminderCatalog({})),
    getChatProfile: async () => result(GetChatProfileResponseSchema, chatProfile().getChatProfile({})),
    getSessionImages: async (sessionId) => result(GetSessionImagesResponseSchema, sessionImages().getSessionImages({ sessionId })),
    getImageInfo: async (sessionId, imageId) => result(GetImageInfoResponseSchema, sessionImages().getImageInfo({ sessionId, imageId })),
    deleteImage: async (sessionId, imageId) => result(DeleteImageResponseSchema, sessionImages().deleteImage({ sessionId, imageId })),
    getImageStorageFiles: async (query = { skipCount: 0, maxResultCount: 50 }) =>
      result(GetImageStorageFilesResponseSchema, appManagement().getImageStorageFiles({ query: dtoToProto(ImageStorageFileQueryRequestDtoSchema, query) })),
    getImageStorageFileDetail: async (ownerId, imageId) =>
      result(GetImageStorageFileDetailResponseSchema, appManagement().getImageStorageFileDetail({ ownerId, imageId })),
    deleteImageStorageFile: async (ownerId, imageId) =>
      result(DeleteImageStorageFileResponseSchema, appManagement().deleteImageStorageFile({ ownerId, imageId })),
    deleteImageStorageFiles: async (query) =>
      result(DeleteImageStorageFilesResponseSchema, appManagement().deleteImageStorageFiles({ body: dtoToProto(ImageStorageFileQueryRequestDtoSchema, query) })),
    getMessageDatabaseFiles: async (query = { skipCount: 0, maxResultCount: 50 }) =>
      result(
        GetMessageDatabaseFilesResponseSchema,
        appManagement().getMessageDatabaseFiles({ query: dtoToProto(MessageDatabaseFileQueryRequestDtoSchema, query) }),
      ),
    getMessageDatabaseFileDetail: async (shardKey) =>
      result(GetMessageDatabaseFileDetailResponseSchema, appManagement().getMessageDatabaseFileDetail({ shardKey })),
    validateMessageDatabaseFile: async (shardKey) =>
      result(ValidateMessageDatabaseFileResponseSchema, appManagement().validateMessageDatabaseFile({ shardKey })),
    deleteMessageDatabaseFile: async (shardKey) =>
      result(DeleteMessageDatabaseFileResponseSchema, appManagement().deleteMessageDatabaseFile({ shardKey })),
    submitAdjutantReport: async (input) => {
      const request = { ...input, quota: input.quota.map((item) => ({ ...item, pace: ADJUTANT_PACE_VALUES[item.pace] })) }
      return toAdjutantReport((await adjutantClient().submitAdjutantReport(request)).report)
    },
    listAdjutantReports: async (limit) => (await adjutantClient().listAdjutantReports({ limit })).reports.map(toAdjutantReport),
  }
}
