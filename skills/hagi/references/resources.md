# Shared resources: `hagi agent resource`

`hagi agent resource` queues work for a resource that several agents share on one machine: a Domain Test in one working tree, a
build that uses a lot of memory, or a paid API with a rate limit. A command runs under a resource with `run`. A longer hold is
taken with `acquire` and given back with `release`. Definitions are listed with `list` and `show`, added with `register`, and the
outcome of a run is described with `report` and `history`.

Use `hagi agent lock` instead when you only need to take turns on a named resource with no command to run, for example a game
server. Read [`resource-lock.md`](resource-lock.md) for that protocol. A lock and a resource are separate namespaces: a lock with the
same name as a resource does not exclude it.

## Commands at a glance

| Command | What it does |
| --- | --- |
| `hagi agent resource run <name> [options] -- <command>` | Queues for the resource, runs the command in a scope with a heartbeat, records the run, releases. |
| `hagi agent resource acquire <name> [options]` | Waits for the resource, prints the lease ID, and holds it until `release`. Runs no command. |
| `hagi agent resource release <leaseId>` | Gives a lease back. The holder that `acquire` started exits 0. |
| `hagi agent resource report <leaseId> key=value ...` | Fills in the report fields of a lease. |
| `hagi agent resource list` | Lists the definitions that apply to this working tree. |
| `hagi agent resource show <name>` | Shows one definition, its report fields, its suggested memory and its run-time estimate. |
| `hagi agent resource register <name> [options]` | Adds a project resource to `.hagicode/resources.yaml`, or a host or global resource to the server. |
| `hagi agent resource history <name>` | Lists the finished runs of a resource, newest first. |

Every command takes `--json` where the output is data. `run` does not: its stdout belongs to the command it runs.

## Definitions

A resource is defined in one of two places:

- A project file, `.hagicode/resources.yaml` in the git top level of the repository. It holds directory and project resources only.
  `register` writes it. Commit the file to share it with other checkouts.
- A system file, kept by the server for the machine (`host`) or for everyone (`global`). Hand-written system files are read-only to
  the CLI. A registration made with `register --system` is pending until someone confirms it on the web page.

```yaml
version: 1
resources:
  domain-test:
    type: exclusive
    scope: directory
    request:
      memory: 8GiB
      cpu: 4
    pin: false
    displayName: Domain tests
    description: One run of the domain tests per working tree.
    tags: [test]
    report:
      agent:
        - name: purpose
          description: what this run is for
          required: true
      parsers:
        - kind: trx
          path: "**/TestResults/*.trx"
```

- `type`: `exclusive` (one holder at a time) or `rate` (a `concurrency` limit and a `perHour` limit, `0` for none).
- `scope`: `directory` (one per working tree, the default for a name with no definition), `project`, `host` or `global`.
- `request`: the amounts a run asks for by default. Memory is a size such as `8GiB`; other pools are counts.
- `pin`: `true` keeps the request as written even when history suggests another memory.
- `report.agent`: the fields the applicant reports. Declaring any field replaces the default three (`purpose`, `scope`, `verdict`).
- `report.parsers`: result files to collect after a run: `trx` or `junit`, and the glob they match.
- `displayName`, `description`, `tags`: optional display text. It helps to find a resource and takes no part in scheduling; a claim
  still uses the name. A display name has at most 64 characters on one line, a description 500, and there are at most 10 tags of 32
  characters without commas. A server without these keys ignores the whole file that has them.

A project file cannot set pool sizes or commands. A name with no definition is a directory resource with no amounts.

### Registering

```
hagi agent resource register domain-test --request memory=8GiB,cpu=4 --required-field purpose=what this run is for --field failed-cases=failed cases and why --parser trx=**/TestResults/*.trx
hagi agent resource register openai-api --system --type rate --scope global --concurrency 4 --per-hour 600
```

- Without `--system`, the entry goes into the project file. It applies at once. A name the file already defines is refused, and the
  file's comments and other entries are kept.
- With `--system`, the server takes the entry as pending. It says so, and it takes part in scheduling only after someone confirms it on
  the web page. The CLI has no command to confirm a registration.
- `--request` takes `pool=amount` and can be repeated or comma-separated. `--field` and `--required-field` take `name=description`.
- `--type` (`exclusive` or `rate`), `--scope`, `--concurrency` and `--per-hour` set the same fields as the YAML above. `--pin` sets `pin: true`.
  `--parser` takes `trx=<glob>` or `junit=<glob>`.
- `--display-name`, `--description` and `--tag` (repeatable or comma-separated) set the display text.

## `run`

```
hagi agent resource run <name> [--with <name>]... [--memory <amount>] [--cpu <count>] [--scope <scope>] [--variant <name>] [--timeout <seconds> | --callback] -- <command> [args...]
```

- `--with <name>`: take this resource too. All resources of one run are granted together or not at all. Repeatable.
- `--memory`, `--cpu`: the amounts this run asks for. Sizes are powers of 1024: `8GiB`, `512MiB`, or plain bytes. Only what you type is
  sent. The server takes the amount from the command line first, then from history, then from the definition. `pin` keeps the
  definition's amount.
- `--scope`: the scope of `<name>` (`directory`, `project`, `host` or `global`). Without it the definition's scope applies.
- `--variant`: a group inside the resource. History and estimates are kept per variant, for example `nightly` and `quick`.
- `--timeout <seconds>`: give up waiting in the queue after this many seconds. The command does not run and the exit code is `31`.
- `--callback`: do not wait in the queue; see [Callback](#callback-end-your-turn-instead-of-waiting).

The exit code is the command's exit code, unchanged. The CLI's own messages go to stderr, so stdout is clean for piping.

### What a run does

1. Resolves the working tree: `git rev-parse --show-toplevel`, or the physical path outside git. The directory is hashed into the
   resource key, so two working trees never queue for each other.
2. Asks for the lease with every resource and amount in one request. If something is busy, it prints the queue position, the holder's
   label and, when history has enough samples, the estimated run time (p50 and p90).
3. On grant, prints the lease ID and the report fields to stderr. Keep the lease ID: `report` needs it.
4. Waits for any leftover scope of the same resource to finish. Then computes the code state fingerprint, starts the command in a
   scope, and renews the lease at the interval the server suggests. The server's suggestion is a third of the lease length: 30 seconds
   for the default 90-second lease.
5. Samples the GPU memory of the run's processes during the command, when `nvidia-smi` is available. Without it, VRAM is marked
   `unmeasured` and nothing is sent for it.
6. When the command ends, collects result files (below), records the run, and releases the lease. Release always happens, even when
   recording fails.
7. Prints the report fields that are still missing, if any. A missing required field never fails the run; add it with `report`.
8. Prints one summary line to stderr:

   ```
   hagi-resource: domain-test exit=0 queued=0.0s ran=12.3s peak=512MiB oom=no vram=unmeasured results=2 lease=res-…
   ```

   Values that were not measured print `unmeasured`, never `0`.

If an earlier successful run of the same resource, variant and code state exists, one line with its lease, exit code, run time and
completion time is printed before the command starts. The command still runs. The code state is read before the queue, but the run
records the state it starts with.

### Result files

With `report.parsers` in the definition, the run collects files that match a parser glob under the working tree and were modified
after the run started. At most 5 files are sent, each at most 2 MiB; the others are listed on stderr as not sent. The CLI does not
parse them. The server parses them with XML parsing that does not read document type definitions.

### Limits and measurement

The scope copies the memory and CPU limits of the calling process's own cgroup (`memory.max`, `memory.high`, `memory.swap.max`,
`cpu.max`). A limit that is `max` is not set. The scope runs with `OOMPolicy=continue`, so the wrapper survives a kill and can still
record `oom_kill`. A command killed by the kernel out-of-memory killer exits non-zero and the summary shows `oom=yes`.

When the server sends a memory cap factor, the scope's `MemoryMax` is the smaller of the parent's cap and the requested memory times
that factor. A parent with no cap gets just that product. The factor is off by default, so the parent's limits apply unchanged.

On a platform without a user systemd (Windows, macOS, or a container without one), the command runs directly. Only the queue and run
times are recorded, and memory, CPU, VRAM and OOM are `unmeasured`.

Test and build tools that keep a resident process outlive the scope and skew the measurement. See rule 6.

## `acquire` and `release`

`acquire` is for a hold that outlives one command, for example a test environment that other steps use later:

```
hagi agent resource acquire domain-test --timeout 900
hagi agent resource release res-0123456789abcdef0123456789abcdef
```

- `acquire` waits in the queue (printing the position), then prints the lease ID on stderr and keeps renewing the lease until the
  lease ends. Run it in the background and watch its output; do not start it in the foreground.
- The queue wait ends after `--timeout` seconds (900 by default, at most 86400) with exit `31`; nothing is held then.
- `--json` prints the lease and its guidance as JSON on stdout at grant. The stderr lines are unchanged.
- `release <leaseId>` gives the lease back. On the machine of the holder, `release` waits (at most 5 seconds) until the holder has
  exited `0`, so the background command is over before your turn ends. A release from another machine reaches the holder at its next
  renewal. A lease that is already gone is not an error: `release` says so and exits `0`.
- Release before your final reply, and do not stop the holder yourself. A background command that ends after the reply starts
  another turn.
- A holder that is killed by a signal does not release its lease. The lease ends on its own when renewals stop, after about 90 seconds,
  and `release` gives it back at once. A queue entry left by a stopped holder expires on its own too.
- If the lease is lost (the server revoked it or no longer knows it), the holder stops with exit `32` and says so. Stop using the
  resource.

## Callback: end your turn instead of waiting

In a HagiCode session, `run` and `acquire` can leave a queued request with the backend and wake the session later. Use it when the
wait may be long.

```
hagi agent resource run domain-test --callback -- npm test
hagi agent resource acquire domain-test --callback
```

- It needs `HAGI_SESSION_ID` and cannot be combined with `--timeout`.
- If the resource is free, the command behaves as it does without the flag.
- If it is busy, the command exits `33` at once: nothing ran and nothing is held. **End your turn.** Do not run it again, sleep or
  poll. The session pauses when the run ends and is woken on its turn.
- After waking, run the same command again, with the same resources and `--callback`, from the same working tree. It takes over the
  lease that was granted to you. You have 10 minutes from the start of the woken run; after that the lease expires and the next
  waiter gets it. If you no longer need the resource, give it back with `hagi agent resource release <leaseId>`, using the lease ID
  in the wake message.
- **Never pass `--callback` from a sub-agent.** Sub-agents share the parent's `HAGI_SESSION_ID`, so the wake would reach the parent
  session.

## `report`

```
hagi agent resource report <leaseId> purpose=regression failed-cases=login tests, timing
```

- Each argument is `key=value`; the key ends at the first `=`, so the value may contain `=`.
- A later value for the same key replaces the earlier one. Reports may arrive before or after the run ends.
- A name the resource does not declare is refused, and the message lists the fields the resource accepts. Use one of those names.
- Missing required fields are printed after the report. They never fail anything.

The fields to fill in are printed on grant and by `show`.

## `list`, `show`, `history`

- `list` shows the definitions that apply here, with origin, status, scope and request, and with `--tag <tag>` only those with one of the given tags. Invalid project or system files are named.
- `show <name>` shows one definition: its report fields, its suggested memory with the number of samples, and its run-time estimate.
  The estimate row appears only when history has at least 5 valid runs.
- `history <name>` lists the finished runs (newest first) with queue time, run time, peak memory, VRAM, OOM and lease-lost flags, and
  any report. Memory suggestions come from the last 50 valid runs: the 95th percentile times 1.2, rounded up, once there are 5 samples.

## Exit codes

| Code | Meaning |
| --- | --- |
| the command's own code | The command ran and exited with it. |
| `2` | Usage error: a bad name, amount, scope or option, `--callback` with `--timeout` or without `HAGI_SESSION_ID`, or a `report` argument that is not `key=value`. Nothing ran. |
| `30` | A nested run asked for a resource its outer run does not hold, the interrupt came while a run waited, or the backend is too old to register `--callback`. Nothing ran. |
| `31` | `--timeout` ran out while queued (`run` or `acquire`). Nothing ran. |
| `32` | The queue entry was dropped while waiting, or an `acquire` holder lost its lease. Nothing ran, or the hold ended. |
| `33` | `--callback` was queued. Nothing ran; end your turn and run the same command again when woken. A command run by `run` can exit `33` itself; only the callback case prints `callback registered`. |
| `60` | The backend could not be reached and the resource is not allowed to run offline (see Offline below). Nothing ran. |
| `127` | The command could not be started (program not found). |
| `130` | An `acquire` holder was stopped by a signal. The lease is not released; it expires unless renewed. |

A command killed by a signal exits with `128` plus the signal number.

## Nested runs

A command started by `resource run` inherits its lease in `HAGI_RESOURCE_LEASE_ID` and its keys in `HAGI_RESOURCE_KEYS`. A
`resource run` inside it for resources that outer lease holds runs directly, without a new lease and without a second record. A
nested run for a resource the outer run does not hold exits `30`: a run may use what it already holds, never add a new resource.

## Offline

Only the first request of a `run` is covered by the offline rule. If the backend cannot be reached at that point:

- A host or global resource is refused with exit `60`.
- A built-in name (`domain-test`, `test`, `build`) or a name the local cache marks as local runs with a warning, without a lease and
  without a record.
- Any other name is refused with exit `60`, because an offline CLI cannot tell it apart from a remote resource.

`acquire` and `release` need the backend and do not run offline. The cache is in `$XDG_STATE_HOME/hagi/resource-cache.json`
(default `~/.local/state/hagi/`). It is updated after each successful request.

## Code state fingerprint

The fingerprint is SHA-256 over the commit ID (`HEAD`), the diff against `HEAD`, the staged diff when there is no commit, and the content
hash of every untracked file (`git ls-files --others --exclude-standard`). Equal fingerprints mean the same code state. Outside git,
it is SHA-256 over the relative path, size and modification time of each file, skipping `.git` and `node_modules`. A tree over 20 000
files gets a fingerprint no other run can share, so it never reports a false match.

## Rules for agents

1. Run tests, builds and other competing work through `resource run`, not as bare commands, so the queue sees them. Do not also take a
   `hagi agent lock` for the same work: locks and resources do not exclude each other.
2. A queued run blocks. When it may wait a long time, pass `--callback` and end your turn, or start it in the background and watch
   the output rather than waiting in the foreground. Do not start the same resource again while its run is queued.
3. Do not run a command for a resource that a `resource run` is already using in the same working tree, unless it is a nested call
   inside that run.
4. Read the summary line. `lease-lost` means the run continued without its hold; say so when you report the result.
5. A `60`, `32` or `130` is not a test failure. Report it, and do not treat the command as having run.
6. Test and build commands turn off resident node reuse, so no process outlives the run. Use `-nodeReuse:false` for MSBuild (or run
   `dotnet build-server shutdown` after the build), `--no-daemon` for Gradle, and no Docker container that outlives the command. A process
   that stays resident runs outside the task scope, so the measured memory and CPU of that run are lower than the real use.
7. Report what the run found with `report`, using the fields printed at grant. Fill in every required field. A run whose required field
   is still missing is still valid, but say which field is missing.
8. Ask for only the memory the run needs. Leave `--memory` out to use history, which learns from the runs that finished.
9. Do not register a resource just to get a queue. Use `register` only when the user asked for a resource definition, and say whether
   a host or global registration is pending until it is confirmed on the web page.
