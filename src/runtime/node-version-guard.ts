import { checkNodeVersion } from './node-version';

export type NodeVersionGuardIo = {
  stderr: (text: string) => void;
  exit: (code: number) => never | void;
};

const processIo: NodeVersionGuardIo = {
  stderr: text => {
    process.stderr.write(text);
  },
  exit: code => {
    process.exit(code);
  },
};

/**
 * Stops the CLI before any command runs when Node is older than the minimum: one message on standard error with the
 * detected and required versions, then the defined exit code. No stack trace is printed.
 */
export function enforceNodeVersion(detectedVersion: string = process.versions.node, io: NodeVersionGuardIo = processIo): void {
  const result = checkNodeVersion(detectedVersion);
  if (!result.supported) {
    io.stderr(`${result.message}\n`);
    io.exit(result.exitCode);
  }
}

// Runs when the CLI entry imports this module. The entry imports it first, so no application module has loaded yet.
enforceNodeVersion();
