# Batch files — machinery, not Matt's folder

**Matt records out of `matt-voice-tasks\` now. The loop is `docs/recording.md`.**

Since 2026-08-16 this folder is only where `npm run voice:batch` cuts to when a
session wants a specific slice of the script — `--ids`, `--per-profile`, one
speaker — and where `npm run voice:ingest` looks by default. Nobody is expected
to notice a file arriving here unless they typed the flag that made it.

Everything in it except this file is gitignored: batch files are *inputs*, and
what gets committed is the finished clips under `content/voice/clips/`.

| File | What |
| --- | --- |
| `<batch>.txt` | The spoken text, one line per line of dialog, blank line between. |
| `<batch>.json` | The sidecar: line ids in order, each one's hash, the profile, the date. |
| `<batch>.wav` | The recording, named after the batch. |
| `<batch>.provider` | Only `voice:simulate` writes one, saying `simulated`. Its absence is what makes a WAV a real recording. |

The sidecar is what makes the ingest possible: the `.txt` has no ids in it, so
the only record of which line is which is the order in that JSON file. Do not
re-order the text file, and do not edit it — if a line is wrong, fix it in
`content/voice/lines.json` and cut a new batch.

The five real Firefly recordings of 2026-08-15 were made through this folder and
now live in `voice-archive\<batch>-2026-08-15\`, WAVs and all.
