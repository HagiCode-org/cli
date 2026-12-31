import { Code, ConnectError } from "@connectrpc/connect"
import { ErrorDetailSchema } from "../generated/grpc/hagicode/common/v1/error_detail_pb"
import { NODE_VERSION_EXIT_CODE } from "./node-version"

export const EXIT_CODES = {
  /** A Saga write or check was refused, or a check failed; the reasons are printed and nothing was changed. */
  REFUSED: 1,
  USAGE: 2,
  SAGA_RESOURCE_CONFLICT: 4,
  HTTP_BAD_REQUEST: 20,
  HTTP_UNAUTHORIZED: 21,
  HTTP_FORBIDDEN: 23,
  HTTP_NOT_FOUND: 24,
  HTTP_CONFLICT: 29,
  OPERATION_FAILED: 30,
  /** A `--wait` ran out of time before the session status settled. */
  WAIT_TIMEOUT: 31,
  /** A resource lock command learned that the owner no longer holds the lock (expired, taken back, stale epoch, requisitioned). */
  LOCK_LOST: 32,
  /** `resource run` or `resource acquire` with `--callback` was queued: nothing ran and nothing is held; the session is woken later. */
  CALLBACK_QUEUED: 33,
  /** `usage limits` could not read a usable quota figure (plain read, or after a wait's retries). Nothing is known, so nothing is claimed. */
  QUOTA_UNKNOWN: 34,
  /** `answer` refused the answer: the CLI or the backend rejected it (unknown option, too many values, too long, invalid...). The reason is printed. */
  QUESTION_INVALID_ANSWER: 35,
  /** `answer` found the question already answered, or closed (cancelled). Nothing was changed by this call. */
  QUESTION_ALREADY_ANSWERED: 36,
  /** The Node.js running the CLI is older than the minimum. Printed by the entry guard before any command runs. */
  NODE_VERSION_UNSUPPORTED: NODE_VERSION_EXIT_CODE,
  /** `data has`, `data table get` or `data state get` found nothing. */
  DATA_NOT_FOUND: 38,
  /** `data append --fail-on-duplicate` found the key already recorded. Nothing was written. */
  DATA_DUPLICATE: 39,
  HTTP_CLIENT_ERROR: 40,
  HTTP_SERVER_ERROR: 50,
  TRANSPORT: 60,
  UNKNOWN: 70,
} as const

export type CliErrorPayload = {
  exitCode: number
  message: string
  status?: number
  errorCode?: string
  correlationId?: string
  details?: unknown
}

export class CliUsageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CliUsageError"
  }
}

/**
 * The backend answered with a result that says the operation did not happen, although the HTTP call succeeded.
 * The message is the backend's user-facing message.
 */
export class CliOperationFailedError extends Error {
  /** Structured values for `--json` (for example the object a refused write found stored). Not printed in text mode. */
  details?: unknown

  constructor(message: string, options: { details?: unknown } = {}) {
    super(message)
    this.name = "CliOperationFailedError"
    this.details = options.details
  }
}

export class SagaResourceConflictError extends Error {
  constructor(conflicts: string[]) {
    super(`Saga resources conflict with existing files: ${conflicts.join(", ")}. Re-run with --force to replace them.`)
    this.name = "SagaResourceConflictError"
  }
}

/**
 * A Saga write or check refused to act (ownership, token, gate or failed check). Exit code 1; `reasons` lists every
 * failed rule. `reported` is set when the command already printed the outcome and reasons, so they are not printed twice.
 */
export class CliSagaRefusalError extends Error {
  readonly reasons: string[]
  /** Extra result fields a refused command still reports, such as the method drift of `check`. */
  readonly details: Record<string, unknown>
  reported: boolean

  constructor(reasons: string[], options: { reported?: boolean; details?: Record<string, unknown> } = {}) {
    super(reasons.join("; "))
    this.name = "CliSagaRefusalError"
    this.reasons = reasons
    this.details = options.details ?? {}
    this.reported = options.reported ?? false
  }
}

/**
 * `commit apply` finished with the result block `## Commits Incomplete`: a commit failed, files were left uncommitted, a check
 * of the commits failed, or a requested push did not happen. The block is printed first, so `reported` is set; exit code 30.
 */
export class CliCommitIncompleteError extends Error {
  reported: boolean

  constructor(message: string, options: { reported?: boolean } = {}) {
    super(message)
    this.name = "CliCommitIncompleteError"
    this.reported = options.reported ?? false
  }
}

/** `usage limits` read no usable quota figure. The payload is printed first; this sets exit code 34. Low quota is not an error. */
export class CliQuotaUnknownError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CliQuotaUnknownError"
  }
}

/**
 * A lookup found nothing the command needed, for example no pending question in a session. Exit code 24, the existing
 * not-found code, without an HTTP status in the message.
 */
export class CliNotFoundError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CliNotFoundError"
  }
}

/**
 * An `answer` call did not get every answer accepted. `exitCode` is the code of the first item, in question order, that was
 * not accepted (see `questionAnswers.ts`). The per-item outcomes are printed before this error is thrown.
 */
export class CliQuestionAnswerError extends Error {
  readonly exitCode: number

  constructor(message: string, exitCode: number) {
    super(message)
    this.name = "CliQuestionAnswerError"
    this.exitCode = exitCode
  }
}

/**
 * A command that ends with its own exit code: a `resource run` refusal (message printed) or the pass-through of the command it ran
 * (`reported`, empty message, nothing printed again).
 */
export class CliCommandExitError extends Error {
  readonly exitCode: number
  readonly reported: boolean

  constructor(message: string, exitCode: number, options: { reported?: boolean } = {}) {
    super(message)
    this.name = "CliCommandExitError"
    this.exitCode = exitCode
    this.reported = options.reported ?? false
  }
}

/**
 * A `--wait` read ended at the timeout while the session was still running. Exit code 31 tells a script that the
 * session did not settle; it is not a success and not an HTTP failure.
 */
export class CliWaitTimeoutError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CliWaitTimeoutError"
  }
}

/**
 * A lock command learned that the owner does not (or no longer) hold the lock. Exit code 32 tells a script or a watcher to
 * stop using the resource. `reported` is set when the command already printed the reason itself, so it is not printed twice.
 */
export class CliLockLostError extends Error {
  errorCode?: string
  reported: boolean

  constructor(message: string, options: { errorCode?: string; reported?: boolean } = {}) {
    super(message)
    this.name = "CliLockLostError"
    this.errorCode = options.errorCode
    this.reported = options.reported ?? false
  }
}

export class CliHttpError extends Error {
  status: number
  details?: unknown

  constructor(status: number, message: string, details?: unknown) {
    super(message)
    this.name = "CliHttpError"
    this.status = status
    this.details = details
  }
}

function asErrorObject(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined
  }

  return value as Record<string, unknown>
}

function readStringProperty(source: unknown, key: string): string | undefined {
  const record = asErrorObject(source)
  const value = record?.[key]
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}

function inferTransportError(message: string): boolean {
  return (
    message.includes("fetch failed") ||
    message.includes("ECONNREFUSED") ||
    message.includes("ENOTFOUND") ||
    message.includes("ECONNRESET") ||
    message.includes("ETIMEDOUT") ||
    message.includes("EHOSTUNREACH") ||
    message.includes("EAI_AGAIN") ||
    message.includes("Failed to parse URL") ||
    message.includes("Invalid URL")
  )
}

export function mapExitCodeFromStatus(status?: number): number {
  switch (status) {
    case 400:
      return EXIT_CODES.HTTP_BAD_REQUEST
    case 401:
      return EXIT_CODES.HTTP_UNAUTHORIZED
    case 403:
      return EXIT_CODES.HTTP_FORBIDDEN
    case 404:
      return EXIT_CODES.HTTP_NOT_FOUND
    case 409:
      return EXIT_CODES.HTTP_CONFLICT
    default:
      if (status && status >= 400 && status < 500) {
        return EXIT_CODES.HTTP_CLIENT_ERROR
      }

      if (status && status >= 500) {
        return EXIT_CODES.HTTP_SERVER_ERROR
      }

      return EXIT_CODES.UNKNOWN
  }
}

/**
 * HTTP-equivalent status of a gRPC code. The CLI exit codes and the `status=` text stay what they were on REST, so scripts
 * that branch on them keep working. The table matches the one the web client uses.
 */
const STATUS_BY_CODE: Partial<Record<Code, number>> = {
  [Code.InvalidArgument]: 400,
  [Code.OutOfRange]: 400,
  [Code.Unauthenticated]: 401,
  [Code.PermissionDenied]: 403,
  [Code.NotFound]: 404,
  [Code.AlreadyExists]: 409,
  [Code.FailedPrecondition]: 409,
  [Code.Aborted]: 409,
  [Code.Unimplemented]: 501,
  [Code.Internal]: 500,
  [Code.Unknown]: 500,
  [Code.DataLoss]: 500,
  [Code.Unavailable]: 503,
  [Code.DeadlineExceeded]: 504,
}

// ResourceExhausted is 429 unless the server says a message was too large, which REST reported as 413.
const TOO_LARGE_PATTERN = /exceeds?\s+the\s+maximum|too\s+large|payload\s+too\s+large/i

export function mapStatusFromGrpcCode(error: ConnectError): number {
  if (error.code === Code.ResourceExhausted) {
    return TOO_LARGE_PATTERN.test(error.rawMessage) ? 413 : 429
  }

  return STATUS_BY_CODE[error.code] ?? 500
}

/**
 * True when the call never got an answer from a gRPC server: the socket failed or the URL is unusable. A status the server
 * sent on purpose (a business `Unavailable`, for example) has no underlying cause and is not a transport failure.
 */
function isTransportFailure(error: ConnectError): boolean {
  if (error.code !== Code.Unavailable && error.code !== Code.Unknown && error.code !== Code.Internal && error.code !== Code.Aborted) {
    return false
  }

  return error.cause instanceof Error || inferTransportError(error.rawMessage)
}

/** A backend failure read from a `ConnectError`, in the shape the REST error body had. */
export type BackendFailure = {
  status: number
  message: string
  /** Stable business code the server attached to the failure, when it sent one. */
  code?: string
  /** `{ error, code?, ...values }`: the message plus the structured values of the failure (validation errors, diagnostics). */
  body: Record<string, unknown>
}

/**
 * Reads a gRPC status failure as the old REST error body: the message under `error`, the business code under `code` and the
 * structured values the server packed into the status details beside them. Returns undefined for anything that is not an
 * answer from the backend (another error type, a cancelled call, a failed connection).
 */
export function readBackendFailure(error: unknown): BackendFailure | undefined {
  if (!(error instanceof ConnectError) || error.code === Code.Canceled || isTransportFailure(error)) {
    return undefined
  }

  const [detail] = error.findDetails(ErrorDetailSchema)
  const code = detail && detail.code.length > 0 ? detail.code : undefined
  const data = (detail?.data ?? {}) as Record<string, unknown>
  const message = error.rawMessage.trim() || `The backend rejected the request (${Code[error.code]}).`

  return {
    status: mapStatusFromGrpcCode(error),
    message,
    code,
    body: { error: message, ...(code ? { code } : {}), ...data },
  }
}

/** The backend cannot wake the session named for a callback: it does not exist or is archived. No lock is involved. */
const SESSION_UNAVAILABLE_CODES = new Set(["PCode.Lock.SessionUnavailable", "PCode.Resource.SessionUnavailable"])

/**
 * Lock commands read a backend `FailedPrecondition` (not the holder, expired, stale epoch, requisitioned) as a lost lock.
 * Returns the error to throw instead, or undefined when the failure is of another kind.
 */
export function toLockLostError(error: unknown): CliLockLostError | undefined {
  if (!(error instanceof ConnectError) || error.code !== Code.FailedPrecondition) {
    return undefined
  }

  const failure = readBackendFailure(error)
  if (failure?.code !== undefined && SESSION_UNAVAILABLE_CODES.has(failure.code)) {
    return undefined
  }

  return new CliLockLostError(failure?.message ?? error.rawMessage, { errorCode: failure?.code })
}

/**
 * True for a failure that proves nothing about the lock: the backend could not be reached or did not answer in time.
 * Lock waits and heartbeats retry these; only a backend answer can show a lost lock.
 */
export function isTransientLockFailure(error: unknown): boolean {
  if (error instanceof ConnectError) {
    return error.code === Code.Unavailable || error.code === Code.DeadlineExceeded || (error.code !== Code.Canceled && readBackendFailure(error) === undefined)
  }

  return error instanceof Error && inferTransportError(error.message)
}

export type CliErrorContext = {
  /** Base URL the failed invocation resolved to, named in connection failures. */
  baseUrl?: string
}

function normalizeTransportError(message: string, context: CliErrorContext): CliErrorPayload {
  const target = context.baseUrl ?? "the configured backend"
  return {
    exitCode: EXIT_CODES.TRANSPORT,
    message: /Failed to parse URL|Invalid URL/i.test(message)
      ? `Invalid HagiCode backend base URL: ${target}`
      : `Cannot reach HagiCode backend at ${target}. Check that the backend is running and the base URL is correct.`,
  }
}

export function normalizeCliError(error: unknown, context: CliErrorContext = {}): CliErrorPayload {
  if (error instanceof CliUsageError) {
    return {
      exitCode: EXIT_CODES.USAGE,
      message: error.message,
    }
  }

  if (error instanceof CliOperationFailedError) {
    return {
      exitCode: EXIT_CODES.OPERATION_FAILED,
      message: error.message,
      details: error.details,
    }
  }

  if (error instanceof SagaResourceConflictError) {
    return {
      exitCode: EXIT_CODES.SAGA_RESOURCE_CONFLICT,
      message: error.message,
    }
  }

  if (error instanceof CliCommitIncompleteError) {
    return {
      exitCode: EXIT_CODES.OPERATION_FAILED,
      message: error.message,
    }
  }

  if (error instanceof CliSagaRefusalError) {
    return {
      exitCode: EXIT_CODES.REFUSED,
      message: [error.reasons.length > 1 ? "Refused:" : "Refused.", ...error.reasons.map((reason) => `  - ${reason}`)].join("\n"),
      details: { errors: error.reasons },
    }
  }

  if (error instanceof CliQuotaUnknownError) {
    return {
      exitCode: EXIT_CODES.QUOTA_UNKNOWN,
      message: error.message,
    }
  }

  if (error instanceof CliWaitTimeoutError) {
    return {
      exitCode: EXIT_CODES.WAIT_TIMEOUT,
      message: error.message,
    }
  }

  if (error instanceof CliNotFoundError) {
    return {
      exitCode: EXIT_CODES.HTTP_NOT_FOUND,
      message: error.message,
    }
  }

  if (error instanceof CliCommandExitError) {
    return {
      exitCode: error.exitCode,
      message: error.message,
    }
  }

  if (error instanceof CliQuestionAnswerError) {
    return {
      exitCode: error.exitCode,
      message: error.message,
    }
  }

  if (error instanceof CliLockLostError) {
    return {
      exitCode: EXIT_CODES.LOCK_LOST,
      message: error.message,
      errorCode: error.errorCode,
    }
  }

  if (error instanceof CliHttpError) {
    return {
      exitCode: mapExitCodeFromStatus(error.status),
      status: error.status,
      message: error.message,
      details: error.details,
    }
  }

  if (error instanceof ConnectError) {
    const failure = readBackendFailure(error)
    if (failure) {
      const fieldLines = readFieldErrorLines(failure.body)

      return {
        exitCode: mapExitCodeFromStatus(failure.status),
        status: failure.status,
        message: fieldLines.length > 0 ? [failure.message, ...fieldLines].join("\n") : failure.message,
        errorCode: readStringProperty(failure.body, "errorCode") ?? failure.code,
        correlationId: readStringProperty(failure.body, "correlationId"),
        details: failure.body,
      }
    }

    if (error.code === Code.Canceled) {
      return { exitCode: EXIT_CODES.UNKNOWN, message: "The request was cancelled." }
    }

    return normalizeTransportError(error.rawMessage, context)
  }

  if (error instanceof Error) {
    if (!inferTransportError(error.message)) {
      return {
        exitCode: EXIT_CODES.UNKNOWN,
        message: error.message,
      }
    }

    return normalizeTransportError(error.message, context)
  }

  return {
    exitCode: EXIT_CODES.UNKNOWN,
    message: String(error),
  }
}

/**
 * Field-level problems from a backend validation body (`details.errors[]` with string `field` and `message`).
 * Entries of any other shape are skipped, and a body without a usable `errors` array yields no lines.
 */
function readValidationLines(details: unknown): string[] {
  const errors = asErrorObject(details)?.errors
  if (!Array.isArray(errors)) {
    return []
  }

  return errors.flatMap((entry) => {
    const field = readStringProperty(entry, "field")
    const message = readStringProperty(entry, "message")
    return field && message ? [`  - ${field}: ${message}`] : []
  })
}

/**
 * MonoSpecs field errors (`fieldErrors[]` with string `field` and `message`) appended to the error message.
 * The body itself stays in `details`, so JSON output keeps the full backend payload.
 */
function readFieldErrorLines(details: unknown): string[] {
  const fieldErrors = asErrorObject(details)?.fieldErrors
  if (!Array.isArray(fieldErrors)) {
    return []
  }

  return fieldErrors.flatMap((entry) => {
    const field = readStringProperty(entry, "field")
    const message = readStringProperty(entry, "message")
    return field && message ? [`  - ${field}: ${message}`] : []
  })
}

export function renderCliError(payload: CliErrorPayload, options: { json?: boolean } = {}): string {
  if (options.json) {
    return `${JSON.stringify(
      {
        error: {
          message: payload.message,
          status: payload.status,
          exitCode: payload.exitCode,
          errorCode: payload.errorCode,
          correlationId: payload.correlationId,
          details: payload.details,
        },
      },
      null,
      2,
    )}\n`
  }

  const metadata = [
    payload.status ? `status=${payload.status}` : undefined,
    payload.errorCode ? `errorCode=${payload.errorCode}` : undefined,
    payload.correlationId ? `correlationId=${payload.correlationId}` : undefined,
  ].filter(Boolean)

  const suffix = metadata.length > 0 ? ` (${metadata.join(", ")})` : ""
  return [`${payload.message}${suffix}`, ...readValidationLines(payload.details)].join("\n") + "\n"
}
