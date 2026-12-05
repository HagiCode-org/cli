#!/usr/bin/env node

// Keep this the first import: it refuses a Node older than the minimum before any application module loads.
import './runtime/node-version-guard';
import { runCli } from './main';
import { EXIT_CODES } from './runtime/errors';

runCli()
  .then(exitCode => {
    if (exitCode !== 0) {
      process.exitCode = exitCode;
    }
  })
  .catch(error => {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exitCode = EXIT_CODES.UNKNOWN;
  });
