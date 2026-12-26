# Activity ledger

The backend keeps a short record of recent operations in two separate lists:

- `user`: what the user did, for example in the Web app or with `hagi` in their own terminal.
- `agent`: what agents did. A `hagi` call is an agent's when it runs inside a session (`HAGI_SESSION_ID` is set). The
  questions an agent asks and the turns it finishes or fails are in this list too.

```bash
hagi activity list --json
hagi activity list --actor agent --session-id <session-id>
hagi activity list --action "session.*" --since 2h
```

`hagi activity list` is read-only and needs a running backend.

| Option | Effect |
| --- | --- |
| `--limit <n>` | Entries per list, 1 to 500 (default 50). |
| `--actor <actor>` | Only the `user` or only the `agent` list. |
| `--action <pattern>` | An action name, exact or with `*` wildcards, for example `session.*`. |
| `--session-id <id>` | Entries that act on this session or come from it. |
| `--since <duration>` | Only entries newer than this, for example `30m`, `2h` or `7d`. |
| `--json` | Print an object with `user` and `agent` arrays. |

Each list is newest first. Without `--actor` the two lists are printed under separate headings and are not interleaved;
compare entries of different lists by `at`. With `--actor`, the other array in `--json` is empty.

## Entry fields

| Field | Meaning |
| --- | --- |
| `seq` | Position in its own list. Gaps are normal. |
| `at` | Time of the operation. |
| `actor` | `user` or `agent`. |
| `via` | The client (`web`, `cli`), `server` for backend events, or `unknown`. |
| `actorSessionId` | The session an agent acted from. |
| `action` | See below. |
| `projectId`, `sessionId` | What was acted on, when known. |
| `count` | How many equal operations, close together, the entry stands for. |
| `data` | A short summary. |

Actions: `session.create`, `session.archive`, `session.complete`, `session.delete`, `session.cancel`, `message.send`,
`message.insert`, `message.cancel`, `question.ask`, `question.answer`, `turn.complete`, `turn.fail` and `settings.update`.

## Limits

- Each list keeps its newest 500 entries. Older ones are dropped, so this is not a full history.
- Entries hold summaries only. Every text is cut to 200 characters, a settings change records the names of the changed
  settings without their values, and secret answers are redacted. Read the session messages for the full content
  (`hagi chat messages`, `hagi proposal messages` or `hagi hagitask messages`).
- `Service is unimplemented` (exit `50`) means the server is older than the activity ledger.
