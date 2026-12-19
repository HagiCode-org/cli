# MonoSpecs and project files

These files describe a HagiCode project on disk. Edit them with `hagi`, not by hand: the commands validate the whole file before they write, keep every comment, key and quoting you did not touch, and refuse a change that would make the file invalid. No backend is needed, so they work in any session and offline.

| File | What it is | Command |
| --- | --- | --- |
| `.hagicode/monospecs.yaml` (project root) | The repository inventory: paths, clone URLs, display names, tags, `metadata.workflow`, `ui.collapseToMore`, order. | `hagi monospecs ...` |
| `.hagicode/monospecs.local.yaml` | Per-machine clone URL overrides (a LAN mirror). Git-ignored. Read by `hagi monospecs show`; never written. | edit by hand |
| `<repository>/.hagicode/project.yaml` (one per repository) | `name`, `icon` and `skillKits`, the Skill Kits that sessions working in that repository load. An entry is a Kit id, or `kit-id: { key: value }` to give the Kit settings. Each file speaks only for its own directory (the project root may have one too); nothing is inherited. `hagicode-extend` takes the repository's Git workflow form as `workflow`. | `hagi project-file ...` |
| `.hagicode/prompts/index.yaml` (project root) | The index of the prompt files in `.hagicode/prompts/`: each entry's `size`, `sha256`, `version` and `modifiedAt`, derived from the file. Rebuilt, not written by hand. | `hagi prompts index ...` |

Choose the command by the question:

- What is configured: `hagi monospecs show --json`; `hagi project-file show --root repos/<name> --json`.
- Is it valid: `hagi monospecs validate`; `hagi project-file validate --root repos/<name>`; is the prompt index current: `hagi prompts index --check`. Exit `30` means an error; read every line it prints.
- Always validate after an edit you made another way, and use `--dry-run` first when unsure.

## monospecs.yaml

- `hagi monospecs init` creates it only when missing.
- `hagi monospecs add <url...>` adds repositories as `repos/<name>`, in the order given; it does not clone. Pass the public GitHub URL. A LAN or mirror URL is refused: the committed `url` is always the public one, and a mirror goes in `monospecs.local.yaml` with `urlPrefixRewrite`. Convert a mirror URL to the matching GitHub URL (check it exists with `gh api repos/<owner>/<repo>`), and stop to ask when no GitHub repository exists.
- `hagi monospecs set <path> ...` changes one entry. `--workflow <form>` sets the older `metadata.workflow` label to a name from the built-in `repo-workflow` skill, the only valid names; the form that sessions follow is the `hagicode-extend` setting in the repository's `project.yaml` (`hagi project-file set --kit-setting`), so change both when the user asks; set either only when the user asked. `--collapse-to-more true|false` sets `ui.collapseToMore`. `--github-visibility`, `--github-description`, `--github-homepage` and `--github-topic` write `metadata.github`, which `pnpm run repo-metadata:update` in the monorepo applies to GitHub; `public` always follows the visibility. `add` also takes `--code`, `--icon`, `--workflow`, `--tag` and `--collapse-to-more`, so one `add` writes a complete entry.
- `hagi monospecs remove <path>` removes the entry and leaves the checkout alone. `hagi monospecs config --commit-when-archive true|false` changes the top-level flag.
- Reordering by activity. Run `hagi monospecs activity --json` (read-only: last commit, commits in 30 days, uncommitted files, unpushed commits). Put the frequently or recently active repositories first with `collapseToMore` false, and long-inactive ones later with `collapseToMore` true; keep fewer than 10 non-collapsed. Show the user the evidence and the proposed order, wait for an explicit confirmation, then run `hagi monospecs reorder <paths...>` and `hagi monospecs set <path> --collapse-to-more ...`. When activity cannot be read, keep the order and the values.
- Adding an entry does not clone it. Cloning goes through the backend (`hagi project monospecs clone`, see [`cli-usage.md`](cli-usage.md#monospecs-commands)) or the monorepo's own clone script; run it only when asked.

## project.yaml

- `hagi project-file set --root repos/<name> --add-skill-kit <id>` adds a Kit; `--remove-skill-kit`, `--clear-skill-kits` and `--skill-kit <id>` (replace the whole list) are the others. `--kit-setting <kit>:<key>=<value>` sets a setting of a declared Kit (`--kit-setting hagicode-extend:workflow=local-hub-source`; an empty value removes it). A setting key is at most 32 ASCII letters, digits, `_` or `-`, a value at most 64 ASCII letters, digits, `.`, `_` or `-`, at most 10 per Kit; anything else is refused. A Kit that stays in the list keeps its settings. `--name` and `--icon` set the project name and icon; `--icon` must be an existing image file inside the repository.
- `--root` is the repository directory (for example `repos/cli`). Without it the current directory is used and parent directories are not searched, because every repository has its own `project.yaml`.
- The server drops an unusable value (an over-long name, an icon that is missing or unsafe, a Kit id with whitespace) without telling anyone. `validate` reports each one, so run it after any change.
- Kit ids are not checked against the installed Kits. List them with `hagi skills kit list --json` when the backend is reachable; an id that matches no Kit has no effect.

## prompts index

- `hagi prompts index` rebuilds `.hagicode/prompts/index.yaml` from the prompt files: `size` and `sha256` from the bytes, `version` from the file's frontmatter (kept as written), `modifiedAt` from the last commit, or from the file's mtime while it has uncommitted edits. It rewrites only the values that changed, so run it after editing a prompt, and it changes nothing when the index is already current.
- `hagi prompts index --check` writes nothing and exits `30` when an entry no longer matches its file (missing file, checksum, size or version). `modifiedAt` is not compared, because it follows Git state rather than content. Use `--dry-run` to see the changes first.
- The index lists only the top-level prompts. A prompt that is not listed is not checked.

## Rules

- Do not edit the index or either project file with a text editor or `sed` when `hagi` can do the change.
- Stay inside the project root. Do not commit, push or publish unless the user asked; before any commit in a MonoSpecs repository, check its workflow form (the `workflow` setting of its `hagicode-extend` Kit) with the built-in `repo-workflow` skill.
- Exit codes: `2` usage error, `30` invalid file or refused change. In both, nothing was written.
