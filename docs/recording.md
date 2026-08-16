# Recording, from Matt's side

One folder, `matt-voice-tasks\`, at the root of the repo. Everything Matt does
with the voice pipeline happens in it, and it holds exactly one thing: the work
outstanding.

**An empty folder means the game is fully recorded.**

## The loop

1. **Fill the folder** — "update Matt's voice tasks":

   ```sh
   npm run voice:tasks
   ```

   One `.txt` per voice that still owes a recording, named after the Adobe
   Firefly voice it wants:

   ```
   matt-voice-tasks\sneak-Erin.txt        record this in the Erin voice
   matt-voice-tasks\dad-John.txt          record this in the John voice
   ```

   The file holds nothing but the words to be spoken, blank line between each,
   ready to select all and paste. Nothing else has to be opened: the voice is in
   the name, and the ids and hashes the machinery needs live out of sight in
   `.sidecars\`.

2. **Record it.** Set Firefly to the voice in the file name, paste the whole
   file, generate, download.

3. **Save the download beside its `.txt`, with the same name** —
   `sneak-Erin.wav`. Any sample rate, mono or stereo; `.mp3` and `.flac` are
   fine too.

4. **Collect** — "collect Matt's voice tasks":

   ```sh
   npm run voice:collect
   ```

   Every `.txt` with a recording beside it is cut into one clip per line, the
   pair is moved out to `voice-archive\`, and the game is rebuilt. What is left
   in the folder is what is still owed.

Repeat. `voice:tasks` only ever lists what is not recorded, so the loop empties
itself, and re-running it is always safe: it rebuilds the folder from the store.

## The rules it follows

- **A `.txt` with no recording stays put.** That is not a failure, it is work
  outstanding.
- **A failed collect stays put**, recording and all, and says why. Nothing moves
  on a maybe.
- **A recording waiting to be collected is never overwritten.** `voice:tasks`
  leaves a task alone while a WAV sits beside it and says `held` — rewriting the
  text under a recording would have the ingest cut it against a script that was
  never read aloud, and every clip in it would be wrong.
- **Collected pairs are archived, never deleted** — into
  `voice-archive\<task>-<date>\`, the source WAV above all. When the cutter
  improved on 2026-08-15 every clip had to be cut again, and only the WAVs made
  that possible.
- **The storybook lines are never listed.** Firefly has no speed control, so the
  book's slow read cannot be recorded; those four pages ship as edge-tts at
  -22% by design (Matt, 2026-08-16). `voice:status` says so on its own row.

## When a recording comes back

`voice:collect` prints a table per batch. Four things are worth an eye:

- **`NO SILENT GAP AT A CUT`.** The cut between two clips goes at the quietest
  point in the gap, and the gap has to exist. The blank line between lines in
  the paste is there to buy one. If this shows up, record fewer lines at a time.
- **Did it read every line?** Firefly has its own idea of how much text it will
  speak in one go, and a truncated recording comes out as clips that get
  progressively more wrong rather than as an error. Compare the printed duration
  against roughly two and a half seconds a line.
- **Did it say anything that is not a word out loud** — a stray quote, a
  heading, an interjection? See CLAUDE.md, "No interjections or sound-effect
  words in dialog".
- **`voice:status`** afterwards: what is still owed, what has gone stale, and
  which words the aligner was unsure of.

## Where things are

| Path | What |
| --- | --- |
| `matt-voice-tasks\<profile>-<Voice>.txt` | Paste this. Nothing but the words. |
| `matt-voice-tasks\<profile>-<Voice>.wav` | Matt's download, saved by hand. |
| `matt-voice-tasks\.sidecars\` | Line ids, in order, with their hashes. Plumbing; hidden. |
| `voice-archive\<task>-<date>\` | Collected pairs, kept forever. Gitignored. |
| `content\voice\clips\` | The finished clips. **This** is what gets committed. |
| `voice-batches\` | Machinery. `voice:batch` cuts here for a specific slice; Matt has no reason to look. |
