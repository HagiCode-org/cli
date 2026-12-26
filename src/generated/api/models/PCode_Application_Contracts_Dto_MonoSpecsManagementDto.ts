/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { PCode_Application_Contracts_Dto_MonoSpecsManagementMetadataEntryDto } from "./PCode_Application_Contracts_Dto_MonoSpecsManagementMetadataEntryDto"
import type { PCode_Application_Contracts_Dto_MonoSpecsManagementRepositoryDto } from "./PCode_Application_Contracts_Dto_MonoSpecsManagementRepositoryDto"
export type PCode_Application_Contracts_Dto_MonoSpecsManagementDto = {
  version?: string | null
  repoDirectory?: string | null
  configPath?: string | null
  commitWhenArchive?: boolean
  yamlPreview?: string | null
  repositories?: Array<PCode_Application_Contracts_Dto_MonoSpecsManagementRepositoryDto> | null
  metadata?: Array<PCode_Application_Contracts_Dto_MonoSpecsManagementMetadataEntryDto> | null
  openSpecNotices?: Array<{ code?: string | null; path?: string | null }> | null
}
