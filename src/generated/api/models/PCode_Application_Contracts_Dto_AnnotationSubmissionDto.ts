/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Request DTO for submitting proposal-wide annotation input
 */
export type PCode_Application_Contracts_Dto_AnnotationSubmissionDto = {
  /**
   * Session ID for the proposal
   */
  sessionId: string
  /**
   * Submission timestamp
   */
  submittedAt: string
  /**
   * Proposal-wide instruction for the revision round; required and non-blank
   */
  globalPrompt?: string | null
}
