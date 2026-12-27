import { CliUsageError } from "./errors"

export const LOCK_OWNER_ENV = "HAGI_LOCK_OWNER"
export const SESSION_ID_ENV = "HAGI_SESSION_ID"

function clean(value: string | undefined | null): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

/**
 * The owner ID of a lock command: `--owner`, else `HAGI_LOCK_OWNER`, else `HAGI_SESSION_ID`. With none of them the command
 * stops before any network call. The CLI never invents or stores an ID: a stored one would be shared by every agent on the
 * machine and merge them into one owner.
 */
export function resolveLockOwner(flag: string | undefined, env: NodeJS.ProcessEnv): string {
  const owner = clean(flag) ?? clean(env[LOCK_OWNER_ENV]) ?? clean(env[SESSION_ID_ENV])
  if (!owner) {
    throw new CliUsageError(`No lock owner. Pass your own session ID as --owner <session-id>, or set ${LOCK_OWNER_ENV} (or ${SESSION_ID_ENV}). ` + "The CLI does not invent an owner ID.")
  }

  return owner
}

/**
 * The session ID a command acts on: `--session`, else `HAGI_SESSION_ID`. Blank values count as missing. With neither the
 * command stops before any backend or file access.
 */
export function resolveSessionId(flag: string | undefined, env: NodeJS.ProcessEnv): string {
  const sessionId = clean(flag) ?? clean(env[SESSION_ID_ENV])
  if (!sessionId) {
    throw new CliUsageError(`No session ID. Pass --session <session-id>, or set ${SESSION_ID_ENV}.`)
  }

  return sessionId
}

/**
 * The session a lock request is made from, when the CLI runs inside one. The backend shows it on that session while the
 * request is queued, tells it when the lock is requisitioned, and frees the lock when the session is archived.
 */
export function currentSessionId(env: NodeJS.ProcessEnv): string | undefined {
  return clean(env[SESSION_ID_ENV])
}

/**
 * The session a `--callback` request asks the backend to wake: `HAGI_SESSION_ID` only, because the CLI must run inside that
 * session. Without it the command stops before any backend call.
 */
export function requireCallbackSession(env: NodeJS.ProcessEnv): string {
  const sessionId = clean(env[SESSION_ID_ENV])
  if (!sessionId) {
    throw new CliUsageError(`--callback wakes a HagiCode session, so it needs ${SESSION_ID_ENV}. Outside a session, wait without --callback.`)
  }

  return sessionId
}

export type LockAddress = {
  lockId?: string
  server?: string
  game?: string
}

/** The lock a command targets: `--lock-id`, or `--server` and `--game` joined as `<server>/<game>`. Not both forms. */
export function resolveLockId(address: LockAddress): string {
  const lockId = clean(address.lockId)
  const server = clean(address.server)
  const game = clean(address.game)

  if (lockId && (server || game)) {
    throw new CliUsageError("Use either --lock-id or the pair --server and --game, not both.")
  }

  if (lockId) {
    return lockId
  }

  if (server && game) {
    return `${server}/${game}`
  }

  if (server || game) {
    throw new CliUsageError("--server and --game must be given together.")
  }

  throw new CliUsageError("A lock is required: pass --lock-id <id>, or --server <name> and --game <name>.")
}
