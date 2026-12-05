/**
 * The one minimum Node.js major of the CLI. `engines.node` in package.json, the Vite build target and the run-time guard
 * are all derived from this value, and `tests/release/node-version-contract.test.ts` fails when they disagree.
 * Keep this file free of imports: the guard runs before any other module of the CLI loads.
 */
export const CLI_MIN_NODE_MAJOR = 24;

/** The value `engines.node` must hold in package.json. */
export const CLI_MIN_NODE_ENGINE = `>=${CLI_MIN_NODE_MAJOR}.0.0`;

/** The Vite build target that matches the minimum, so the emitted syntax is one the minimum Node parses. */
export const CLI_NODE_TARGET = `node${CLI_MIN_NODE_MAJOR}`;

/** Exit code for a Node.js older than the minimum. It is in the 30s block of the CLI exit-code table. */
export const NODE_VERSION_EXIT_CODE = 37;

export type NodeVersionCheck =
  | { supported: true }
  | { supported: false; exitCode: number; message: string };

/** Compares a `process.versions.node` string such as `24.18.0` with the minimum. An unreadable version is refused. */
export function checkNodeVersion(detectedVersion: string, minMajor: number = CLI_MIN_NODE_MAJOR): NodeVersionCheck {
  const major = Number.parseInt(detectedVersion.split('.')[0] ?? '', 10);
  if (Number.isFinite(major) && major >= minMajor) {
    return { supported: true };
  }

  return {
    supported: false,
    exitCode: NODE_VERSION_EXIT_CODE,
    message:
      `hagi requires Node.js >= ${minMajor}.0.0, but Node.js ${detectedVersion} was detected. ` +
      `Install Node.js ${minMajor} or newer, then run hagi again.`,
  };
}
