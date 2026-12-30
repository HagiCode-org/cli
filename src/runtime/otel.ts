import { randomBytes } from "node:crypto"
import { CLI_CLIENT_MARKER } from "./version"

/**
 * Optional OpenTelemetry reporting. It is off unless `HAGI_OTLP_ENDPOINT` is set. One span per command is sent as
 * OTLP/HTTP JSON; it carries the command path, exit code and duration, never arguments, output or error text.
 */
export const OTLP_ENDPOINT_ENV_VAR = "HAGI_OTLP_ENDPOINT"
export const OTLP_HEADERS_ENV_VAR = "HAGI_OTLP_HEADERS"
const EXPORT_TIMEOUT_MS = 1500

export type CommandSpan = {
  traceId: string
  spanId: string
  endpoint: string
  headers: Record<string, string>
  startedAtMs: number
  command?: string
}

let active: CommandSpan | undefined

/** Parses `name=value,name=value`; only the first `=` separates, so Base64 padding stays in the value. */
export function parseOtlpHeaders(value: string | undefined): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const pair of (value ?? "").split(",")) {
    const separator = pair.indexOf("=")
    if (separator > 0) {
      headers[pair.slice(0, separator).trim()] = pair.slice(separator + 1).trim()
    }
  }
  return headers
}

export function startCommandSpan(env: NodeJS.ProcessEnv = process.env): CommandSpan | undefined {
  const endpoint = env[OTLP_ENDPOINT_ENV_VAR]?.trim().replace(/\/+$/, "")
  active = endpoint
    ? {
        traceId: randomBytes(16).toString("hex"),
        spanId: randomBytes(8).toString("hex"),
        endpoint,
        headers: parseOtlpHeaders(env[OTLP_HEADERS_ENV_VAR]),
        startedAtMs: Date.now(),
      }
    : undefined
  return active
}

/** The W3C `traceparent` value that puts backend spans under the running command, when reporting is on. */
export function getTraceparent(): string | undefined {
  return active ? `00-${active.traceId}-${active.spanId}-01` : undefined
}

/** Sends the span of a command that ran. Failures are ignored: reporting must not change a command's result. */
export async function endCommandSpan(span: CommandSpan | undefined, exitCode: number): Promise<void> {
  active = undefined
  if (!span?.command) {
    return
  }

  const nanos = (ms: number) => `${ms}000000`
  const body = {
    resourceSpans: [
      {
        resource: {
          attributes: [
            { key: "service.name", value: { stringValue: "hagicode-cli" } },
            { key: "service.version", value: { stringValue: CLI_CLIENT_MARKER.replace(/^cli\//, "") } },
          ],
        },
        scopeSpans: [
          {
            scope: { name: "hagi" },
            spans: [
              {
                traceId: span.traceId,
                spanId: span.spanId,
                name: `hagi ${span.command}`,
                kind: 3,
                startTimeUnixNano: nanos(span.startedAtMs),
                endTimeUnixNano: nanos(Date.now()),
                attributes: [
                  { key: "cli.command", value: { stringValue: span.command } },
                  { key: "cli.exit_code", value: { intValue: exitCode } },
                ],
                status: { code: exitCode === 0 ? 1 : 2 },
              },
            ],
          },
        ],
      },
    ],
  }

  try {
    await fetch(`${span.endpoint}/v1/traces`, {
      method: "POST",
      headers: { ...span.headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(EXPORT_TIMEOUT_MS),
    })
  } catch {
    // Unreachable or slow collector.
  }
}
