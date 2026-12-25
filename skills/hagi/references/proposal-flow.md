# Proposal Flow

Treat the proposal lifecycle as explicit, non-interactive backend actions.
One CLI command maps to one backend action.
Do not imply hidden chaining between `create`, `optimize-description`, `generate`, `annotate`, `execute`, `archive`, and `complete`.

## Configuration first

Confirm the backend target before discussing proposal commands:

- `--base-url <url>` or `HAGI_API_BASE_URL`
- `--token <token>` or `HAGI_API_TOKEN`
- `--lang <lang>` or `HAGI_API_LANG`
- `--json` for automation and machine-readable output

## Explicit lifecycle sequence

Use this order when explaining or validating proposal flows:

1. `proposal list`
2. `proposal create`
3. `proposal optimize-description` (optional)
4. `proposal generate`
5. `proposal annotate` (optional review loop)
6. `proposal execute`
7. `proposal archive`
8. `proposal complete`
9. `proposal send` for follow-up conversation on the active session

`proposal status` sets the session status directly and is not part of the sequence above.

Which stage each command starts, and what it leaves behind, is in [`openspec-workflow.md`](openspec-workflow.md).

Between two lifecycle commands, follow the run with `hagi proposal get --session-id <id> --wait --json` and wait until the status settles. A returned command only accepts the request. Read [`openspec-workflow.md`](openspec-workflow.md#who-drives-each-step) for what each status means.

After `proposal execute` settles and the code changes are still uncommitted, a Super Commit can commit them. Start it only when the user asks; see [`super-commit.md`](super-commit.md).

The CLI may suggest a next command, but it does not call later lifecycle APIs automatically.

## Repository scope

Every proposal names the repositories it may edit (writable) and the repositories it may only read (read-only). Both lists are always present, and an empty list is written as `none`.

1. Run `project repositories` for the proposal's project first:

   ```bash
   hagi project repositories --id <project-id> --json
   ```

   Every `path` in that output (for example `repos/cli`) is a candidate. The human-readable output prints the same paths in its Path column.

2. Begin `--chief-complaint` with a `Repository scope` section. Its `Writable repositories:` and `Read-only repositories:` lists hold paths taken from step 1, one `- ` entry per line. An empty list is written as `- none`. The chief complaint text follows after a blank line.

3. Run `proposal create` with that chief complaint.

The scope is a text convention inside the chief complaint, not a structured field the CLI sends. `proposal create` has no scope flags: do not invent `--writable-repo` or `--readonly-repo`.

Where the scope comes from, in this order:

- The user's request names the writable and read-only repositories. Check each path against the step 1 list.
- Otherwise, the session's own repository scope, when the session states one. Name that scope with the action and its target before running `proposal create`.
- Otherwise, ask the user and show the step 1 repositories as the choices. Wait for the answer.

Rules:

- A path that is not in the step 1 list is asked about, never corrected or guessed.
- Never widen the writable list as a precaution, and never leave the `Repository scope` section out.
- When the project lists no repositories, the project root `.` is the only candidate: write `- .` as the writable entry and `- none` for read-only. Ask the user only if the request implies something else.

Worked example. The project has three repositories, and the user asks for a change to the CLI that only reads the core API:

```json
{
  "projectId": "proj-1",
  "name": "HagiCode",
  "isMonoSpecs": true,
  "hasError": false,
  "repositories": [
    { "name": "cli", "path": "repos/cli", "displayName": "CLI", "type": "library", "branch": "main", "isValidGitRepo": true },
    { "name": "hagicode-core", "path": "repos/hagicode-core", "displayName": "Core", "type": "backend", "branch": "main", "isValidGitRepo": true },
    { "name": "web", "path": "repos/web", "displayName": "Web", "type": "frontend", "branch": "main", "isValidGitRepo": true }
  ]
}
```

```bash
hagi proposal create \
  --project-id proj-1 \
  --chief-complaint "Repository scope
Writable repositories:
- repos/cli
Read-only repositories:
- repos/hagicode-core

Add CLI completion for session workflows" \
  --default-title \
  --json
```

When the change touches only one repository and reads nothing else, the read-only list is written as `none`:

```bash
hagi proposal create \
  --project-id proj-1 \
  --chief-complaint "Repository scope
Writable repositories:
- repos/web
Read-only repositories:
- none

Tighten the settings page copy" \
  --default-title \
  --json
```

## Published package examples

List sessions:

```bash
hagi proposal list --json
```

Create a proposal session. The chief complaint begins with the `Repository scope` section; see [Repository scope](#repository-scope):

```bash
hagi proposal create \
  --project-id <project-id> \
  --chief-complaint "Repository scope
Writable repositories:
- repos/cli
Read-only repositories:
- none

Add CLI completion for session workflows" \
  --default-title \
  --json
```

Optimize the description explicitly:

```bash
hagi proposal optimize-description \
  --session-id <session-id> \
  --description "Improve the proposal framing" \
  --optimization-direction "Focus on implementation risk" \
  --json
```

Generate the proposal body:

```bash
hagi proposal generate \
  --session-id <session-id> \
  --enable-explore-mode \
  --json
```

Submit a revision request from a file or stdin:

```bash
hagi proposal annotate --session-id <session-id> --input annotations.json
cat annotations.json | hagi proposal annotate --session-id <session-id> --input - --json
```

The input is a JSON object with one proposal-wide instruction:

```json
{"globalPrompt": "Split the task into smaller steps before planning again."}
```

- `globalPrompt` is required and must not be blank.
- `files` may be omitted or an empty array. A non-empty `files` is a usage error: the command accepts only `globalPrompt`, so file or line annotations are not sent.
- `submittedAt` is optional; the command stamps the current time when it is missing or blank.

Execute, archive, complete, or continue the session:

```bash
hagi proposal execute --session-id <session-id> --json
hagi proposal archive --session-id <session-id> --hero-id <hero-id>
hagi proposal status --session-id <session-id> --status Reviewing
hagi proposal complete --session-id <session-id>
hagi proposal send --session-id <session-id> --content "Please continue"
```

## Session metadata

`proposal create` accepts `--metadata key=value` (repeatable) and `--metadata-json <file|->` (a JSON object of string values; `-` reads stdin). Use them to mark the sessions of one orchestrated run: a master marker on the orchestrator and worker markers on each proposal, so the run can find its sessions again.

```bash
MASTER_ID=$(hagi chat create --title "Batch master" --project-id <project-id> --metadata role=master --metadata batch=2026-11-07 --json | json_field '.session.sessionId')

hagi proposal create \
  --project-id <project-id> \
  --chief-complaint "Repository scope
Writable repositories:
- repos/web
Read-only repositories:
- none

Tighten the settings page copy" \
  --default-title \
  --metadata role=worker \
  --metadata master="$MASTER_ID" \
  --json
```

- Keys: 1 to 64 characters matching `^[a-z][a-z0-9._-]{0,63}$`. Values: 1 to 512 characters with no control characters. At most 16 entries. The backend checks these and its message is shown as it is.
- Each key appears once across both options. A repeat, a missing `=`, or a non-string JSON value exits `2` with no request sent.
- Metadata is write-once and visible to every reader of the session. Do not put secrets in it.
- The output `session` object carries `userMetadata` when the session has entries. Read it to confirm the markers were stored.

## Skipping optimization

`proposal create --skip-optimization` skips the background AI description optimization. The session goes straight to `Drafting`, the stage a successful optimization reaches, and the submitted title and description are kept as they are. Only the submitter can know whether the text is final, and the backend does not check it, so the flag is an assertion you make.

A skipped session gets no proposal name from optimization, so the flag must come with `--proposal-name <name>`. Choose the name yourself: it becomes the proposal's folder name under `openspec/changes`, and the backend checks its format and that no other proposal uses it. `--proposal-name` without `--skip-optimization` is a usage error, since optimization already writes the name in that case.

**The default is to omit the flag.** When you are unsure whether the text is optimized, create the proposal without `--skip-optimization`.

| Situation | Decision | Why |
| --- | --- | --- |
| The title and description were already produced by an optimization step, a reviewed brief, or an approved spec, and are complete and structured | Skip | An AI rewrite would add cost and could change approved wording |
| The text is final and must reach the proposal unchanged (for example, repositories and permissions are spelled out and must not be reinterpreted) | Skip | The submitter owns the wording |
| The submission is a raw idea, a one-line request, rough notes, or an unedited chat excerpt | Do not skip | Optimization turns it into a usable description |
| The title is missing, a placeholder, or does not match the description | Do not skip | Optimization generates the title and proposal name |
| The text is not in the intended proposal content language, or mixes languages | Do not skip | Optimization normalizes the content language |
| The agent is unsure whether the text counts as optimized | Do not skip | The default path is safe and the flag is an explicit assertion |

Skip only when every check passes: the text is already optimized and complete, the title is final, the language is the intended one, and the scope is final. Any doubt means the default path.

Example of a skip, where the text came out of a reviewed optimization and is final:

```bash
hagi proposal create \
  --project-id <project-id> \
  --chief-complaint "Repository scope
Writable repositories:
- repos/cli
Read-only repositories:
- none

Support --skip-optimization on proposal create. Document the flag next to the command." \
  --title "Skip optimization on proposal create" \
  --skip-optimization \
  --proposal-name "skip-optimization-on-create" \
  --json
```

Example of not skipping, where the input is a raw idea that still needs optimization:

```bash
hagi proposal create \
  --project-id <project-id> \
  --chief-complaint "Repository scope
Writable repositories:
- repos/cli
Read-only repositories:
- none

make the cli faster" \
  --default-title \
  --json
```

After a skipped create, the next step is `hagi proposal generate --session-id <session-id> --proposal-content-language <language>`. The CLI does not start generation on its own.

## Revision flow

A message sent into an existing proposal session during review is feedback on the proposal, not a lifecycle command. Handle it in this order. The lifecycle rules above still apply: nothing here starts `execute`, `archive` or `complete` on its own.

### 1. Classify

Classify the message as exactly one of:

- **Modification**: asks for a change, for example "make section 2 shorter" or "split this task".
- **Question**: asks about the proposal without asking for a change. Answer it and modify no OpenSpec file.
- **Approval**: approves the proposal, for example "Approve and execute". Modify no OpenSpec file. Run `hagi proposal execute --session-id <session-id> --json` only when the message asks to execute. A plain approval without that request is answered, and the execute step is left to the user.

### 2. Locate the target (modifications only)

The change folder is `openspec/changes/<proposal-name>/`. A file path in a quote is relative to that folder.

1. **Quote first.** A quotation block has the form `> text (file:Lx-y)` or `> text (file:Lx)`. Open `file` and read lines `x` to `y`. Lines can move after an edit, so when the quoted text is not on those lines, search for the quoted text in the same file.
2. **Fuzzy match second.** Without a quote, or when the quote no longer matches, match the wording of the message against the OpenSpec files of the change (`proposal.md`, `design.md`, `tasks.md` and `specs/**/*.md`). Prefer the file the wording points to, such as tasks for "the second task".
3. **Ambiguous.** When the quoted text is not in the named file, or several positions match about equally well, the target is ambiguous. Go to the clarifying question below. Do not guess.

### 3. Apply

Make the smallest edit that fulfils the modification, in the file that holds the target. Keep the rest of the file as it was. Do not change the proposal's scope or goals beyond what the message asks.

### 4. Reply

After a successful modification, reply with a summary only:

- one line per changed file, saying what changed in it
- no repeated file content and no restatement of the request

### Clarifying question

Ask a follow-up only when the target is ambiguous. Ask exactly one question. Name the candidate positions, with their file and line range, and let the user choose. Modify nothing until the user answers. When the target is clear, make the change without asking for confirmation.

## Validation focus

After each lifecycle step:

- inspect JSON output or the suggested next command
- confirm the session identifier used by the next command
- check exit codes when the caller needs scripting guarantees
- switch to `repos/cli` maintainer workflows only if package-level behavior is insufficient
