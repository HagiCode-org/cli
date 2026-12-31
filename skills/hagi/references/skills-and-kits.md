# Building skills and Skill Kits

Read this when the user wants to create, restructure or publish their own agent skill or Skill Kit in HagiCode: write a `SKILL.md`, put skills in a skill base, group skills into a custom Skill Kit or a scan kit, bind a kit to a Hero or a repository, give a skill or a kit a picture (icon), or find out why a user skill shows as invalid or in conflict. Triggers: 创建技能, 新建 Skill, 技能套件, 创建 Skill Kit, 技能图片, 技能图标, 套件图标, 技能库, skill base, scan kit, 自定义套件, create a skill, write SKILL.md, create a Skill Kit, kit icon, skill icon.

HagiCode has four things the user can build. Pick the right one first, because each lives in a different place and is changed with different commands.

| The user wants | Build this | Lives in |
| --- | --- | --- |
| A new reusable procedure for agents | A **skill**: a folder with a `SKILL.md` | A **skill base**, a folder on the server's machine that the user registers |
| A named set of skills that Heroes load together | A **custom Skill Kit** | The server, in the personal data vault (`skill-kits/<id>/`) |
| A description, picture and README for the skills of one skill base | A **scan kit**: generated from a skill base, one per Git scope | The vault (`skill-kits/scan-<baseId>/`), kit files only |
| A kit or skill that ships with every HagiCode release | A **built-in** skill or kit | The `built-in-skills` repository, and a release |

Built-in skills and built-in kits are read-only for users. Clients cannot install, edit or remove them. Do not offer to "edit" a built-in skill for a user; write a user skill with another name instead (a user skill whose slug equals a built-in slug is in conflict and does not load).

The exact `hagi skills` flags are in [`cli-usage.md`](cli-usage.md) ("Skills commands"); read them before running any command below. This file does not repeat them.

## Before you write anything

1. Ask what the skill is for, who triggers it and when. One sentence of purpose and three to five trigger phrases (in the user's language and in English) are the real specification.
2. Search first. Run `hagi skills local list --json` and check whether a built-in or installed skill already covers it. If one does, extend your instructions into a reference file of a new skill or tell the user to use the existing one; do not duplicate.
3. Check the writable scope. A user skill is written inside a registered skill base folder, which may be outside the repositories of the session. Ask for the write grant once, up front, and never widen it yourself.
4. If the user wants a general skill-writing and evaluation loop (test prompts, benchmarks, description tuning), the `skill-creator` skill in the Agent Builder kit does that. This file covers what is specific to HagiCode: where files go, what is validated, and how kits and pictures work.

## Write a skill

A skill is one folder whose name is its slug, holding `SKILL.md`:

```
<skill-base>/<slug>/SKILL.md
<skill-base>/<slug>/references/...    optional, loaded on demand
<skill-base>/<slug>/scripts/...       optional
<skill-base>/<slug>/icon.avif         optional picture, see "Pictures"
```

- The slug is lowercase kebab-case and equals the `name` in the front matter. Keep it short and stable; renaming loses the stored enabled state.
- `SKILL.md` starts with YAML front matter holding `name` and `description`. The `description` decides when the skill is chosen, so write what it does, when to use it and the trigger words. Everything after the front matter is loaded only when the skill is used.
- Keep `SKILL.md` short. Put long tables, schemas and examples in `references/` and link them from `SKILL.md` with a one-line "read this when ...".
- Write for another agent that knows nothing about this conversation: steps in order, exact commands, what to check at the end. Do not paste credentials, tokens, absolute personal paths or single-session facts.
- Do not put a picture inside a built-in skill folder (any byte change there is drift); a picture for a user skill goes in the user's own skill folder.

### Where the skill goes

A **skill base** is a folder the user registers. The server finds a skill at any depth up to 6 levels: any folder holding a `SKILL.md` is a skill and is not searched further. Hidden folders and folders such as `node_modules`, `dist`, `build`, `bin` and `obj` are never entered, and a base reports at most 200 skills.

```bash
hagi skills base list --json                 # the registered bases, with status and counts
hagi skills base add ...                     # register a folder as a base (flags: hagi skills base add --help)
hagi skills base rescan ...                  # re-read the folder after you add or change a skill
hagi skills local list --json                # each skill's status: ready, invalid or conflict
hagi skills check --path <skill-folder>      # offline check before you register or rescan: front matter, slug, icon
```

Run `hagi skills check --path <skill-folder>` first; it needs no backend and exits `30` on an error the server would report as `invalid`. After writing, rescan and read the status. `ready` is the goal. `invalid` means the front matter or `SKILL.md` cannot be loaded: fix the file. `conflict` means another skill already owns the slug (a built-in skill wins over every base, and an earlier base wins over a later one): rename the folder and the `name`. Changes apply to agent runs that start afterwards.

## Group skills into a Skill Kit

Choose the kind by who owns the kit:

- **Custom Skill Kit**: for one user's named set. Create and fill it with the CLI:

  ```bash
  hagi skills kit create --name "Backend Team"
  hagi skills kit base-skills set --kit "Backend Team" --built-in <slug> --installed <baseId>/<slug>
  hagi skills kit base-skills add --kit "Backend Team" --installed <baseId>/<slug>
  hagi skills kit get --kit "Backend Team" --json
  ```

  A member is a built-in slug (`--built-in`) or an installed skill written `<baseId>/<slug>` (`--installed`). A kit can list a skill that another kit lists; a skill may be in no kit or in several. A custom kit has no picture and no description file.
- **Scan kit**: generated, not created. Registering a skill base makes the server generate one scan kit per Git scope of the base: a skill belongs to the nearest folder above it that holds a `.git` entry, or to the base folder (`scan-<baseId>`, and `scan-<baseId>.<hash>` for a child repository). Its members are the skills found there. What the user can edit are its **kit files**: `kit.json` (`{"schemaVersion": 1, "description": "..."}`, description at most 500 characters), `icon.avif` and `README.md`. Set them with `hagi skills kit files` (or from the web client's Skill Kit page):

  ```bash
  hagi skills kit files list --kit scan-<baseId>
  hagi skills kit files set --kit scan-<baseId> --name kit.json --description "What these skills are for"
  hagi skills kit files set --kit scan-<baseId> --name icon.avif --file ./icon.avif
  hagi skills kit files get --kit scan-<baseId> --name README.md
  hagi skills kit files remove --kit scan-<baseId> --name README.md --yes
  ```

  The command checks the name, the size (`kit.json` 16 KiB, `icon.avif` 30 KiB, `README.md` 64 KiB), that the icon is an AVIF and that `kit.json` has `schemaVersion` 1, before it calls the server. A Kit that is not a scan Kit is refused.

  A scan kit's id depends on where the base is registered, so it differs between machines. To give it a **fixed name** that a project can depend on, put a `.hagicode/kit.yaml` in the repository (scope folder) the kit covers and run `hagi skills base rescan` (or wait for the next scan):

  ```yaml
  name: newbe:pas-global   # <namespace>:<name>
  ```

  One `:`; the namespace starts with a letter, the name with a letter or digit; both may hold letters, digits, `-`, `_` and `.`, at most 63 characters each; case does not matter. `hagi skills base list` shows the name next to the kit id, or why it was not taken (`invalid`, or `conflict` when two scan kits ask for the same name, and then neither gets it). Every `--kit` and `--skill-kit` flag accepts the name (`hagi skills kit get --kit newbe:pas-global`), and a repository declares the kit by it in its own `.hagicode/project.yaml`:

  ```yaml
  skillKits:
    - newbe:pas-global
  ```

  A scan kit loads dynamically only when a selected repository declares it like this (by name or id), never from file types or prompt words.
- **Routing rules**: when a skill base should load kits by folder, add rules with `hagi skills base rules` (a JSON array of `{ folder?, kitIds, exclusive? }`; see `--help`).

Then bind the kit so it loads:

- To a Hero: `hagi hero update --hero <ref> --skill-kit <name-or-id>` (repeat the flag; the list replaces the whole ordered binding, at most 10 kits, and `--clear-skill-kit` clears it).
- To a repository, so that sessions working there load it: `hagi project-file set --root repos/<name> --add-skill-kit <id>` (see [`project-files.md`](project-files.md)), then `hagi project-file validate`.

The `default` kit is the Core Skill Kit: fixed, read-only, loaded by every Hero. Never put a user skill there and never use `default` as an id.

## Pictures

Every kind has one fixed place and one limit. The server sends the file to the client unchanged and never draws, converts or resizes it; a picture it cannot use is logged and dropped, and the skill or kit is still listed (the client shows the first letters of the name instead). A symbolic link is never followed.

| Picture | Where | Limits |
| --- | --- | --- |
| User skill | `icon.avif`, `icon.webp`, `icon.png`, `icon.svg` or `icon.jpg` directly in the skill folder | At most 128 KiB; the bytes must match the extension |
| Scan kit | `icon.avif` as a kit file (`hagi skills kit files set --name icon.avif --file <path>`, or the web client) | A valid AVIF, at most 30 KiB; draw it 256x256 and square |
| Custom kit | none | Not supported |
| Built-in skill | `content/.icons/<slug>.avif` in the `built-in-skills` repository, outside the skill folder | 256x256 AVIF, at most 30 KiB |
| Built-in kit | `content/.kits/<kit-id>/icon.avif`, declared by `"icon": "icon.avif"` in `kit.json` | 256x256 AVIF, at most 30 KiB |

Advice for a good picture: a square image with one clear subject, readable at small size, no text, no transparency tricks. Check the file size before saving. When the user has no picture, say so and leave it out; a skill without a picture is fine.

## Add a built-in skill or kit (only when the task is in the `built-in-skills` repository)

Read that repository's `AGENTS.md` and `README.md` ("Skill Kits", "Skill icons", "Creating your own Skill Kit") first. The short version:

1. Skill: add `content/<slug>/SKILL.md`, then run `python3 scripts/built_in_skills.py hash <slug>` and add the lock entry to `content/built-in-skills.lock.json` (source type `local`).
2. Kit: add `content/.kits/<kit-id>/kit.json` (`schemaVersion` 1, `id` equal to the folder name, `name`, ordered `skills`; optional `icon`, `tags`, `match`). Members are slugs that already have a folder under `content/`; never copy skill files into the kit folder. Add a row to `KITS.md`.
3. Pictures: add the subject to `art/skill-icons.json` or `art/kit-icons.json`, render, then copy the AVIF to its place from the table above.
4. Run `python3 scripts/built_in_skills.py verify` and the unit tests. `verify` must pass.
5. A skill is loaded by every Hero only when the server's core list names it (`SkillKits.CoreBuiltInSlugs` in `repos/hagicode-core`); otherwise it loads only through a kit that lists it.

## Finish

State what you created and where, the status the scan reports for it, which kit lists it, and what is still open (a picture the user has not supplied, a Hero not yet bound). Do not claim a skill works until `hagi skills local list` shows it `ready`.

## Several changes at once

The skill, skill base, Skill Kit, Hero skill and community preset (`skills preset enable|disable|uninstall`) writes take `--batch <file|->`: one server call, 1 to 1000 entries, a result for each. Do not loop one command per item. See [`cli-usage.md`](cli-usage.md#batches) for the entry shapes.
