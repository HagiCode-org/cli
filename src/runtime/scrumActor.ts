import { CliUsageError } from './errors';
import type { HagiApi } from './hagiApi';
import { SESSION_ID_ENV } from './lockOwner';
import type { ScrumActorInput, ScrumActorKind } from './scrumMapping';

/** The actor flags every `hagi scrum` command that reads or writes as someone takes. */
export type ScrumActorOptions = {
  actor?: string;
  session?: string;
  agent?: string;
};

/** The ID of the human operator. The CLI never invents a user ID; `local` is the single-user default from goal.md. */
export const SCRUM_HUMAN_ID = 'local';

/** The agent ID when the agent's name cannot be known: no `--agent`, and the session's executor could not be read (goal.md section 13). */
export const SCRUM_FALLBACK_AGENT_ID = 'agent';

/** A short agent name: lowercase letters, digits, dot, dash or underscore, starting with a letter or digit. */
const AGENT_NAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/**
 * The short agent name of each executor type. The keys are the backend's AIProviderType values, which a session reports as
 * `chatExecutorType` or in its stage executor map. A type not listed here becomes its lowercased name without the `Cli` suffix.
 */
const EXECUTOR_AGENT_NAMES: ReadonlyMap<string, string> = new Map([
  ['ClaudeCodeCli', 'claude'],
  ['CodexCli', 'codex'],
  ['GitHubCopilot', 'copilot'],
  ['CodebuddyCli', 'codebuddy'],
  ['OpenCodeCli', 'opencode'],
  ['IFlowCli', 'iflow'],
  ['HermesCli', 'hermes'],
  ['QoderCli', 'qoder'],
  ['KiroCli', 'kiro'],
  ['KimiCli', 'kimi'],
  ['GeminiCli', 'gemini'],
  ['DeepAgentsCli', 'deepagents'],
]);

function clean(value: string | undefined | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function parseActorKind(raw: string | undefined): ScrumActorKind | undefined {
  if (raw === undefined) {
    return undefined;
  }

  const value = raw.trim();
  if (value !== 'human' && value !== 'agent') {
    throw new CliUsageError('--actor must be human or agent.');
  }

  return value;
}

/** `--agent <name>`, lowercased. A blank value counts as not given. */
export function parseAgentName(raw: string | undefined): string | undefined {
  const value = clean(raw);
  if (value === undefined) {
    return undefined;
  }

  const name = value.toLowerCase();
  if (!AGENT_NAME_PATTERN.test(name)) {
    throw new CliUsageError('--agent must be a short name such as claude or codex (letters, digits, dot, dash or underscore).');
  }

  return name;
}

/** The short agent name for one executor type, e.g. `ClaudeCodeCli` gives `claude`. Undefined when the type gives no usable name. */
export function agentNameOfExecutor(executorType: string | null | undefined): string | undefined {
  const value = clean(executorType);
  if (value === undefined) {
    return undefined;
  }

  const known = EXECUTOR_AGENT_NAMES.get(value);
  if (known !== undefined) {
    return known;
  }

  const short = value.replace(/Cli$/, '').toLowerCase();
  return AGENT_NAME_PATTERN.test(short) ? short : undefined;
}

/** The executor fields of a session: its chat executor, or else the first stage executor it has. */
export type SessionExecutorFields = {
  chatExecutorType?: string | null;
  stageExecutorMap?: Record<string, { providerType?: string | null } | null | undefined> | null;
};

export function agentNameOfSession(session: SessionExecutorFields): string | undefined {
  const chat = agentNameOfExecutor(session.chatExecutorType);
  if (chat !== undefined) {
    return chat;
  }

  for (const stage of Object.values(session.stageExecutorMap ?? {})) {
    const name = agentNameOfExecutor(stage?.providerType);
    if (name !== undefined) {
      return name;
    }
  }

  return undefined;
}

/**
 * Reads the agent name of a session from its executor: one `GetSession` read. Any failure (the session is unknown, the backend
 * is down, the executor is not known) gives undefined, so the caller falls back to `agent` and the write still goes ahead.
 */
export async function lookupAgentName(api: Pick<HagiApi, 'getSession'>, sessionId: string): Promise<string | undefined> {
  try {
    return agentNameOfSession(await api.getSession(sessionId));
  } catch {
    return undefined;
  }
}

/**
 * The caller of a Scrum command, following goal.md sections 10 and 13:
 * - `--actor human` is the human `local`; `--session` is recorded as declared but does not make it an agent.
 * - `--agent <name>` makes the caller that agent, and implies an agent when `--actor` is not given.
 * - `--actor agent` needs a session (`--session`, or else `HAGI_SESSION_ID`) or an `--agent` name; without either the command
 *   stops before any call.
 * - With no `--actor`, a session (flag or `HAGI_SESSION_ID`) makes the caller an agent in that session; with none, a human.
 *
 * An agent's `id` is its agent name (`--agent`, or the name derived by {@link resolveScrumCaller}), and its session goes in
 * `session`. Until the name is derived, an agent's id is {@link SCRUM_FALLBACK_AGENT_ID}.
 */
export function resolveScrumActor(options: ScrumActorOptions, env: NodeJS.ProcessEnv): ScrumActorInput {
  const kind = parseActorKind(options.actor);
  const flagSession = clean(options.session);
  const envSession = clean(env[SESSION_ID_ENV]);
  const agentName = parseAgentName(options.agent);

  if (kind === 'human') {
    if (agentName !== undefined) {
      throw new CliUsageError('--agent names an agent, so it cannot be combined with --actor human.');
    }

    return { kind: 'human', id: SCRUM_HUMAN_ID, session: flagSession ?? null };
  }

  const session = flagSession ?? envSession;
  if (kind === 'agent' && !session && !agentName) {
    throw new CliUsageError(
      `--actor agent needs a session. Pass --session <session-id>, or set ${SESSION_ID_ENV} (or name the agent with --agent <name>).`,
    );
  }

  if (kind === undefined && !session && !agentName) {
    return { kind: 'human', id: SCRUM_HUMAN_ID, session: null };
  }

  return { kind: 'agent', id: agentName ?? SCRUM_FALLBACK_AGENT_ID, session: session ?? null };
}

/**
 * The caller as the backend will see it. An agent without `--agent` takes its name from the executor of its session, read with
 * one `GetSession` call. A failed read keeps `agent`; it never fails the command. Usage errors are raised before any call.
 */
export async function resolveScrumCaller(
  api: Pick<HagiApi, 'getSession'>,
  options: ScrumActorOptions,
  env: NodeJS.ProcessEnv,
): Promise<ScrumActorInput> {
  const actor = resolveScrumActor(options, env);
  if (actor.kind !== 'agent' || actor.session === null || actor.session === undefined || parseAgentName(options.agent) !== undefined) {
    return actor;
  }

  const name = await lookupAgentName(api, actor.session);
  return name === undefined ? actor : { ...actor, id: name };
}
