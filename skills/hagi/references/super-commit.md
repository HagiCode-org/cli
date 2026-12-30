# Super Commit through `hagi`

Use this reference when a user asks to commit the uncommitted changes of a code repository, to publish them, or to explain or check a Super Commit run.

Super Commit commits the uncommitted changes in a code repository. It runs as a separate session, not as part of the proposal lifecycle. It creates commits, and with `--need-push` it also publishes them. Treat it as a state-changing action: start it only when the user asked for it.

For what the archive commit does, and how it differs from Super Commit, see [openspec-workflow.md](openspec-workflow.md#two-kinds-of-commit).

## Check the workflow form first

Before you start a Super Commit, and before you choose `--need-push`, `--pull-rebase` or `--target-branch-mode`, read the target repository's workflow form and follow it with the built-in `repo-workflow` skill. The form is the `workflow` setting of the `hagicode-extend` Kit in the repository's own `.hagicode/project.yaml` (the session's `<kit_scope>` list shows it); a server without that list falls back to `metadata.workflow` in `.hagicode/monospecs.yaml`. The form decides where the commits should be pushed, whether to pull with rebase first and whether to stay off the current branch.

If the repository declares no workflow form, the name is not a known form, or the Git state contradicts the form, ask the user before you start. The user's explicit instruction for this run still wins, but tell them when it differs from the form. This check changes nothing by itself: start a Super Commit only when the user asked for one (see "Explicit request").

## Commit without a session: `hagi commit`

A Super Commit session runs a whole AI run inside the backend. When you are already running and can group files and write messages yourself, use `hagi commit` instead: it does the Git work and checks, and you write only the grouping and the messages. It costs far fewer tokens than a session, and it makes the same kind of commits.

1. Read the changes: `hagi commit plan --repository-path <path> --json`. It makes no backend call and changes nothing. Read `files` (status, additions, deletions, a budgeted `diff`), `groups` (a suggestion from path rules, not an answer), `recentSubjects` and `style` (follow its language and scope habit), and `branch`, `upstream`, `ahead`, `behind`.
2. Decide the groups and write the commits: one object per commit with `files`, `type`, optional `scope`, `subject` and `description`. A file goes in exactly one commit. Do not put everything in one commit: configuration, lock files, documentation and generated files each get their own commit, and tests stay with the code they test, as in the Super Commit prompt. Start from `groups` and merge or split it by meaning. Read a file yourself only when its diff was cut or omitted and you cannot tell what it does.
   - `subject`: imperative, one line, no period; the header `type(scope): subject` is at most 72 characters.
   - `description`: two or three plain sentences on what changed and why, at most 140 characters, no list, heading or code block.
3. Apply the plan: `hagi commit apply --repository-path <path> --commits <file|-> [--need-push] [--pull-rebase] [--target-branch-mode new-custom --target-branch-name <name>]`. Pass a push option only when the user asked for it, exactly as for a session.

Read `findings` and `config` in the plan before you group. `findings` lists what the changes hold that probably should not be committed, found from content, size and type and not only from paths; a `block` finding stops `apply` (exit code `2`, nothing committed) and a `warn` finding is printed. Open the file at the named line and decide: leave a real problem out of the plan (the run reports it as uncommitted; never pass `--allow` for a real secret), or pass `--allow <id>` for one false positive. `config.notes` are the repository's own rules from `.hagicode/git.yaml`; follow them. The same file sets the allowed types, the scope habit, the length limits, paths that are never committed and extra groups, and `apply` enforces it.

`apply` checks the whole plan before it changes anything and prints every problem. A session started from the Super Commit prompt runs `hagi commit plan` and `hagi commit apply` itself and passes the identity and trailers the user picked with `--author-name`, `--author-email`, `--trailer-block` or `--no-trailers`; you do not pass these yourself. It takes the Git identity, the co-author trailer and the sign-off from the saved server settings, so do not write a trailer or an author into the plan. Other staged files stay staged. It never resets, discards or force-pushes. Use `--dry-run` to see what it would do, and `--allow-partial` only when the user wants some changed files left uncommitted.

With `--need-push --pull-rebase` on the current branch, `apply` fetches first and rebases only when `origin` has new commits, so uncommitted files do not block the push otherwise. When it has to rebase, it stashes the uncommitted tracked files around the rebase and keeps what was staged staged. It skips the push, and names the files, when `origin` changed one of them. A conflicting rebase is aborted.

To push commits left over from an earlier run, pass the plan `{ "commits": [] }` with `--need-push`. It needs a clean working tree, so with uncommitted changes the empty plan is rejected (exit code `2`). This publishes every unpushed commit on the branch, including ones you did not make, so do it only when the user asked for a push.

Read the result as for a session: `## Commits Created` or `## Commits Incomplete` with `**Commits:**`, `**Push:**` and the numbered list; `--json` adds the hashes. Exit code `30` is `## Commits Incomplete`, or no saved Git profile (nothing was committed). Report what was left undone and do not say the commit succeeded. A rejected plan exits `2` and changes nothing: fix the plan and run it again.

To commit with no agent writing the plan, run `hagi commit auto --repository-path <path> [--locale en-US|zh-CN]` plus the same push and branch options. The backend asks the model once, with no tools, for the grouping and the messages, and the CLI then checks and commits them exactly as `apply` does; it prints the tokens it used to stderr. On a clean working tree, `auto --need-push` makes no model call and pushes the earlier commits. Use it only when you do not want to group the files yourself. Exit code `2` means the generated plan was invalid and nothing was committed.

`ai-generated-new` is not available in `hagi commit apply`: choose the branch name yourself and use `new-custom`. The same workflow-form check applies before you commit or push (see "Check the workflow form first"), and the explicit-request rule below applies too.

After it makes a commit, `apply` and `auto` report that commit to the server: the repository relative to the project root (for example `repos/cli`) and the commit SHA. A `commit.completed` subscription matches the report (see [`session-events.md`](session-events.md)). A failed report is only a warning on stderr; the commits and the exit code are unchanged. A plain `git commit` is not reported and does not trigger `commit.completed`, so use `hagi commit` whenever someone waits for the commit.

## Start it: a prompt, not a preset task

Super Commit is started with a prompt id:

```bash
hagi hagitask create --title <title> --project-id <project-id> --prompt-id auto-compose-commit.en-US --json
```

Use the locale that matches the user's language in place of `en-US`. The prompt id alone marks the session as a Super Commit.

Super Commit is a prompt, not a preset task. It has no preset task id and no schema, so `hagi hagitask schema` does not apply to it. Do not pass `--task-id` or `--input` for it.

Use the name Super Commit in your explanation to the user. The prompt id appears only inside commands.

## Options

Every option below is accepted by `hagi hagitask create`. The CLI checks these rules before any network call, and a violation is a usage error with exit code `2`.

| Option | Meaning |
| --- | --- |
| `--repository-path <path>` | MonoSpecs sub-repository to commit in, for example `repos/cli`. |
| `--need-push` | Publish the commits after they are created. Add it only when the user asked for a push. |
| `--pull-rebase` | Pull with rebase before the push when `origin` has new commits. It has effect only with `--need-push`, and only when the run stays on the current branch. |
| `--target-branch-mode <mode>` | Which branch the commits go on. Modes are below. |
| `--target-branch-name <name>` | Name of the branch to create. It needs `--target-branch-mode new-custom`. |

Branch modes:

- `current`: commit on the branch that is checked out now.
- `new-custom`: create the branch named by `--target-branch-name` before the first commit. It needs a name. `--target-branch-name` without this mode is a usage error.
- `ai-generated-new`: create a new branch with a name the backend generates, before the first commit.

## Server-owned choices

The Git identity, the co-author trailer and the sign-off setting come from the user's saved server settings. The CLI has no option for them.

Do not invent a flag for them, and do not put them in `--message`. If the user wants a different co-author for a run, tell them that the CLI has no option for it and ask them to change the saved setting.

### Default Git profile

A Super Commit started from the CLI uses the user's default Git profile automatically. The default is the profile last selected in the Git settings. If none is selected, or the selected one no longer exists, the default is the first saved profile.

The CLI has no option to pick another profile for one run. If the user wants a different identity, tell them to select that profile in the Git settings, and ask them to change the saved profile selection. Do not put a profile in `--message`.

If `hagi hagitask create` for a Super Commit prints an error with the code `no-default-git-profile`, no session was created. Report that no Git profile is saved, and ask the user to create one in the Git settings. Do not retry in a loop, and do not invent a profile through `--message`.

## Read the result

After the session settles (see "Who drives each step"), read the final message:

```bash
hagi hagitask messages --session-id <id> --last 1
```

The run ends with a result block:

- `## Commits Created`: every planned commit was made, and the push happened if one was requested.
- `## Commits Incomplete`: at least one commit failed, files were left uncommitted, or a requested push was skipped or failed.

Then read these lines:

- `**Commits:**` the commit count, for example `2`, or `1 of 2` when the run is incomplete.
- `**Push:**` the push outcome, for example `pushed to origin/<branch>`, or `skipped (reason)`.
- A numbered list of the commits, without hashes.

Report the result as it is:

- For `## Commits Created`: report the commit count and, if a push was requested, the push outcome.
- For `## Commits Incomplete`: report what was left undone. Do not say the commit succeeded.
- Retry through `hagi hagitask send --session-id <id> --content <text>` only when the user asks for it.

The result contains no commit hashes. To read them, run `git log` in the target repository.

## Explicit request

Starting a Super Commit creates commits in a repository, and with `--need-push` publishes them. So:

- Start one only when the user asked for it in this conversation.
- Add `--need-push` only when the user asked for a push. If the user asks for a Super Commit and does not mention a push, leave `--need-push` out.
- After `hagi proposal execute` and a settled wait, if code changes remain uncommitted, offer a Super Commit and wait for the user's answer. Do not start one.
- Never start one as a side effect of another lifecycle command.

The web Git tab runs the same feature.

## Who drives each step

| Step | Who |
| --- | --- |
| `hagi hagitask create --prompt-id auto-compose-commit.<locale>` | the agent, only on request |
| The commit work | an AI run inside the backend |
| Following the run | the agent, with `hagi hagitask get --session-id <id> --wait --json` |
| Archiving the finished session | automatic, by the default rule `ai-commit-auto-archive` |

Monitor the run with:

```bash
hagi hagitask get --session-id <id> --wait --json
```

Read the `status` and the `wait` object:

- Optimizing, Openspecing, Executing and Archiving mean the run is still going.
- WaitingForReply means a person must answer.
- A timeout (exit code `31`) is reported with the last status. Do not retry in a loop.

The default rule `ai-commit-auto-archive` archives the finished session automatically. So the agent runs no `archive` or `complete` for a Super Commit session. The rule is a user setting and may be off. Do not assume the session is archived: read `status`, and if the status is not Archived, report it as it is.
