#!/usr/bin/env node
// Verifies that the single-file build (dist-single/hagi) behaves exactly like the multi-file build (dist/cli.js).
//
// The single file is copied alone into an empty directory (no node_modules, no resources) and run directly. dist/cli.js
// is run directly from its package layout. Both use the Node.js that runs this script (it is first on PATH for the
// `#!/usr/bin/env node` line). Each step runs against a stub gRPC-Web backend, so the outputs are deterministic. A step
// passes when its stdout is byte-identical and its exit code is equal. Any difference exits 1 and names the step and
// the Node.js version.
import { execFile } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distEntry = path.join(packageRoot, 'dist', 'cli.js');
const singleFile = path.join(packageRoot, 'dist-single', 'hagi');
const SHEBANG = '#!/usr/bin/env node';
const COMMAND_TIMEOUT_MS = 120_000;

const log = message => process.stdout.write(`${message}\n`);
const fail = message => {
  process.stderr.write(`verify-single-file: FAIL ${message}\n`);
  process.exitCode = 1;
};

/** gRPC-Web frame: one flag byte (0x00 data, 0x80 trailers), a 4-byte big-endian length, then the payload. */
function grpcWebFrame(flag, payload) {
  const header = Buffer.alloc(5);
  header.writeUInt8(flag, 0);
  header.writeUInt32BE(payload.length, 1);
  return Buffer.concat([header, payload]);
}

/**
 * A protobuf message with one empty submessage in field 1 (`0a 00`). Every stubbed reply uses it: the aggregated-data
 * reply that `project list` reads has `result = 1`, and an empty `result` is a valid, empty project list.
 */
const EMPTY_RESULT_MESSAGE = Buffer.from([0x0a, 0x00]);

/**
 * Stub backend: every gRPC-Web call gets the empty result above and grpc-status 0, so `project list` succeeds with no projects.
 * The response bytes never depend on the request, so both builds see the same backend.
 */
function startStubBackend() {
  const server = http.createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      response.writeHead(200, { 'content-type': 'application/grpc-web+proto' });
      response.end(Buffer.concat([grpcWebFrame(0x00, EMPTY_RESULT_MESSAGE), grpcWebFrame(0x80, Buffer.from('grpc-status: 0\r\n'))]));
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

/**
 * The fixed command list. Steps run in order within each build; a step with `resetProject` starts from an empty project
 * directory, so the second `saga init` checks the unchanged path against the same state in both builds.
 */
function steps(stubUrl, projectDirectory) {
  return [
    { name: 'help', args: ['--help'] },
    { name: 'unknown command', args: ['no-such-command'] },
    { name: 'project list --json (stub backend)', args: ['project', 'list', '--json', '--base-url', stubUrl] },
    { name: 'project list --json (no base URL)', args: ['project', 'list', '--json'] },
    { name: 'project list --json (refused connection)', args: ['project', 'list', '--json', '--base-url', 'http://127.0.0.1:9'] },
    { name: 'saga method goal', args: ['saga', 'method', 'goal'] },
    { name: 'saga init (fresh project)', args: ['saga', 'init', '--path', projectDirectory], resetProject: true },
    { name: 'saga init (existing project)', args: ['saga', 'init', '--path', projectDirectory] },
  ];
}

function runEntry(entry, args, { cwd, env }) {
  return new Promise(resolve => {
    execFile(
      entry,
      args,
      { cwd, env, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, timeout: COMMAND_TIMEOUT_MS },
      (error, stdout, stderr) => {
        const status = error ? (typeof error.code === 'number' ? error.code : null) : 0;
        resolve({ stdout, stderr, status, signal: error?.signal ?? null });
      },
    );
  });
}

function firstDifference(left, right) {
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    if (left[index] !== right[index]) {
      return index;
    }
  }
  return length;
}

function describeStatus(result) {
  return result.signal ? `signal ${result.signal}` : `exit ${result.status}`;
}

function checkSingleFileShape() {
  const bytes = readFileSync(singleFile);
  const text = bytes.toString('utf8');
  const lines = text.split('\n');
  if (lines[0] !== SHEBANG) {
    return `first line is ${JSON.stringify(lines[0])}, expected ${JSON.stringify(SHEBANG)}`;
  }
  const shebangLines = lines.filter(line => line.startsWith('#!')).length;
  if (shebangLines !== 1) {
    return `the file has ${shebangLines} shebang lines, expected exactly one`;
  }
  if ((statSync(singleFile).mode & 0o111) === 0) {
    return 'the file is not executable';
  }
  return undefined;
}

async function main() {
  const nodeVersion = process.version;
  for (const required of [distEntry, singleFile]) {
    if (!existsSync(required)) {
      fail(`${nodeVersion}: ${path.relative(packageRoot, required)} is missing; run pnpm run build and pnpm run build:single first`);
      return;
    }
  }

  const shapeProblem = checkSingleFileShape();
  if (shapeProblem) {
    fail(`${nodeVersion}: shape check: ${shapeProblem}`);
    return;
  }

  const work = mkdtempSync(path.join(os.tmpdir(), 'hagi-verify-single-'));
  const stub = await startStubBackend();
  try {
    const { port } = stub.address();
    const stubUrl = `http://127.0.0.1:${port}`;

    const home = path.join(work, 'home');
    const singleBin = path.join(work, 'single-bin');
    const emptyCwd = path.join(work, 'cwd');
    const projectDirectory = path.join(work, 'project');
    mkdirSync(home, { recursive: true });
    mkdirSync(singleBin, { recursive: true });
    mkdirSync(emptyCwd, { recursive: true });
    cpSync(singleFile, path.join(singleBin, 'hagi'));
    chmodSync(path.join(singleBin, 'hagi'), 0o755);
    if (readdirSync(singleBin).join(',') !== 'hagi' || existsSync(path.join(singleBin, 'node_modules'))) {
      throw new Error('the single-file directory must hold only the hagi file');
    }

    const env = {
      PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ''}`,
      HOME: home,
      XDG_CONFIG_HOME: home,
      LANG: 'C.UTF-8',
      LC_ALL: 'C.UTF-8',
      TZ: 'UTC',
      NO_COLOR: '1',
    };
    const builds = {
      dist: path.join(distEntry),
      single: path.join(singleBin, 'hagi'),
    };
    const commandList = steps(stubUrl, projectDirectory);

    const results = { dist: [], single: [] };
    for (const build of ['dist', 'single']) {
      for (const step of commandList) {
        if (step.resetProject) {
          rmSync(projectDirectory, { recursive: true, force: true });
          mkdirSync(projectDirectory, { recursive: true });
        }
        results[build].push(await runEntry(builds[build], step.args, { cwd: emptyCwd, env }));
      }
    }

    let failures = 0;
    commandList.forEach((step, index) => {
      const dist = results.dist[index];
      const single = results.single[index];
      if (dist.status !== single.status || dist.signal !== single.signal) {
        failures += 1;
        fail(
          `${nodeVersion}: step "${step.name}" exit codes differ: dist ${describeStatus(dist)}, single file ${describeStatus(single)}`,
        );
        return;
      }
      if (!dist.stdout.equals(single.stdout)) {
        failures += 1;
        const at = firstDifference(dist.stdout, single.stdout);
        fail(
          `${nodeVersion}: step "${step.name}" stdout differs: dist ${dist.stdout.length} bytes, single file ${single.stdout.length} bytes, first difference at byte ${at}`,
        );
        return;
      }
      log(`ok   ${nodeVersion} ${step.name} (${describeStatus(single)}, ${single.stdout.length} bytes)`);
    });

    if (failures === 0) {
      log(`verify-single-file: ${commandList.length} steps match on ${nodeVersion}`);
    } else {
      process.exitCode = 1;
    }
  } finally {
    await new Promise(resolve => stub.close(resolve));
    rmSync(work, { recursive: true, force: true });
  }
}

await main();
