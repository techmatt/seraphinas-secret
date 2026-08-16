# CLAUDE.md — Seraphina's Secret

## The project

**Seraphina's Secret** is a cozy, no-fail 2D exploration game built for a 4-year-old.
Room-based world, wander and poke at things, nothing can be lost or failed. The
Xbox 360 pad is the primary input; keyboard exists mainly so automated tests can
drive the game. Heavy audio and particle "juice" is a feature, not polish — it is
most of what makes the game readable to a small child.

Every piece of text speaks, and the word being spoken is always highlighted — that
pairing is the reading instruction, not decoration. Voices are pre-generated neural
TTS with word-level timestamps, baked at content time, never synthesised at runtime.
The provider today is edge-tts (free proxy voices); ElevenLabs replaces it later, so
the game may only ever read `public/voice/manifest.json`, never a provider.

**Stack** (decided 2026-08-08): TypeScript + Phaser 3 + Vite, npm. It runs as a
local browser page — open it and press F11 for fullscreen. Playwright drives
headless boot/screenshot smoke tests.

**Where things live**

| Path | What |
| --- | --- |
| `src/` | Game source. `main.ts` boots Phaser; `scenes/` holds scenes. |
| `content/voice/` | Authored dialog: `lines.json`, `voices.json`, `profiles.json`. Source of truth. |
| `content/voice/clips/` | Ingested Firefly recordings, one per line, plus their provenance. Committed: a recording cannot be regenerated. |
| `content/world/` | Authored map layout: regions, roads, where buildings go. Source of truth. |
| `tools/voice/` | The voice generator, plus the Firefly batch/ingest loop. Providers live under `providers/`; nothing else may. |
| `tools/world/` | The map generator, plus the catalog of which pack rectangle is which. |
| `tools/assets/` | Mirrors the side-loaded art pack — and Matt's `stories/` book pictures — into `public/assets/`. |
| `content/books/` | Authored books: the sentences and which picture goes beside each. Pictures live in the side-load; see its README. |
| `public/` | Static assets served as-is. `voice/` and `world/` are generated — do not hand-edit. |
| `matt-voice-tasks/` | **Matt's recording folder** — one `.txt` per voice still owed, his WAVs back beside them. Gitignored. Empty = fully recorded. See **Matt's voice tasks**. |
| `voice-archive/` | Collected pairs, kept forever: text, sidecar and the source WAV. Gitignored, regenerates nothing. |
| `voice-batches/` | Machinery now, not Matt's: where `voice:batch` cuts a specific slice. Gitignored bar its README. |
| `tests/` | Playwright specs, plus `harness.ts` (boot, route, steer, read hooks). |
| `tests/screenshots/` | Where the screenshot tour lands. Regenerated, ignored — see **Screenshots**. |
| `docs/` | `systems.md` — every subsystem's entry point. `engineering.md` — durable facts about the pack, edge-tts, the browser and the gates. `recording.md` — Matt's recording loop, end to end. Read before rediscovering something. |
| `dist/` | `npm run build` output. Ignored. |

**Art** is the side-loaded Cute Fantasy pack at `C:\Code\seraphinas-assets`
(override with `SERAPHINA_ASSETS`). Pack pixels never enter the repo; generated
map data does. See README, "Art assets" and "The world".

Reports live outside the repo entirely — see **Report delivery** below.

**Commands**: `npm run dev` (serve), `npm run build` (static `dist/`),
`npm run preview` (serve the build), `npm test` (Playwright, headless — the
fast suite; see **The two test suites**), `npm run test:slow` (the picture
tours and the long walk), `npm run test:all` (both),
`npm run typecheck` (`src/`, `tools/` and `content/`), `npm run voice:build`
(regenerate audio; incremental, `--force` to redo everything — it also writes the
`debug.json` sidecar the in-game sound debug view reads; **V** opens that view),
`npm run voice:audit` (every voiced line as one CSV on the drive: where it plays,
what it shows, what Firefly is asked to say),
`npm run voice:inspect` (check word timings and phonics against the actual
waveform, without listening),
`npm run voice:tasks` / `voice:collect` (Matt's recording folder — fill it with
what is owed, collect what he has recorded; see **Matt's voice tasks** and
`docs/recording.md`), `npm run voice:status` (what is still missing, stale, or
doubtful), `npm run voice:batch` / `voice:ingest` (the same loop a slice at a
time, for a session that wants one), `npm run world:build` (regenerate the maps in
`public/world/` from `content/world/layout.ts`; needs the art pack side-loaded,
and refuses to write a world you cannot walk across),
`npm run world:measure -- <pack-relative.png>` (print the bounding box of
everything drawn on a pack sheet, which is where catalog rectangles come from),
`npm run world:footings` (check every catalog hitbox against the pixels it is
supposed to be the hitbox of; hold **B** in the game to see the same thing
drawn over the world).

---

## Matt's voice tasks

Matt has one folder, `matt-voice-tasks\`, and two phrases. They mean these
commands, and a session that hears either should not have to be told twice:

| Matt says | Run | What happens |
| --- | --- | --- |
| "update Matt's voice tasks" | `npm run voice:tasks` | Fills the folder with every line still owed — stale and never-recorded — as one paste-ready `.txt` per voice, named `<profile>-<Voice>.txt` so the Firefly voice is readable off the file listing. Removes files whose lines are no longer owed. |
| "collect Matt's voice tasks" | `npm run voice:collect` | Ingests every `.txt` that has a `.wav` beside it, moves the pair out to `voice-archive\`, and rebuilds. |

**An empty folder means the game is fully recorded.** A file in it is a thing
Matt has not recorded yet, and nothing else is ever put there — the sidecars the
machinery needs are hidden under `.sidecars\`. `voice-batches\` is no longer his
folder; he looks in exactly one place.

The `storybook` profile is never listed: Firefly has no speed control, so the
book's slow read ships as edge-tts at -22% **by design** (Matt, 2026-08-16), out
of every coverage denominator rather than permanently owed. The full loop, and
what to check when a recording comes back, is `docs/recording.md`.

---

## Standing design rules

These hold for every task in this repo. They are design law, not preferences —
honor them without being told.

### Button prompts are colored dots, never letter labels

`src/ui/ButtonDot.ts` is the single source for every button prompt in the game.
Green = A (interact/confirm), red = B (cancel/exit), blue = X (switch tool),
yellow = Y (help/replay). The player is 4 and cannot read a letter, but "press the
green button" is literally true of the pad in her hands. No "A"/"B" glyphs, no
button-name text, anywhere.

### Every piece of on-screen text speaks aloud, with per-word highlighting

She can't read, so audio-first *is* the UI. Any text that appears must have a voice
line and must highlight each word as it is spoken. Text with no voice is a bug.

### Narrative lines are spoken by Seraphina

A prop line, a bed, a sign — anything not coming out of a specific character's
mouth — is voiced as the `seraphina` speaker, first person where it reads
naturally (Matt, 2026-08-12). Borrowing another speaker's clip for the world's
own voice is a bug. Lines a character genuinely says stay theirs.

### No interjections or sound-effect words in dialog

No "Shhh", no "Ooooh", no "Zzz" — a token that is a pronunciation risk rather
than a word stays out of the script at this stage (Matt, 2026-08-15). Firefly
skipped `sneak_secrets`' leading "Shhh!" in silence, which leaves a word on
screen that can never be highlighted, and a voice that will not say a word is
not something the pipeline can detect before the recording comes back. They get
added back later, one at a time, once a voice is proven to speak them.

### No fail states

A game-design rule: no timers, no death, no lives, no wrong-answer buzzers, no
losing progress. A wrong choice does something mildly funny and the game carries on.
(This is about mechanics — code should still be robust and errors still handled.)

---

## Standing rules

These apply to every prompt in this repo unless a prompt explicitly overrides them.

### Report contract

Every non-trivial prompt ends with a report at
`C:\Code\seraphinas-drive-sync\reports\<prompt-name>_report.md`, and nowhere else.
The report does not live in this repo — not at the root, not in `scratch/`. One
copy, on the drive, so there is nothing to drift out of date.

Length: ~60 lines is a **soft** target. Write it once, take at most one trim pass,
then stop. Going over is fine. Never iterate to squeeze under the number.

The test for every line: **does it change what the planner decides next?** If not,
cut it.

Include:

- Outcome plus commit hash, per work item.
- Every correction or deviation from the prompt — one line each.
- Decisions made that weren't requested and deserve attention.
- Numbers, always with population and basis ("14 of 60 rooms", not "14").
- Test-suite status in two lines.
- Anything NOT done — one line each.

Leave out: process narration, and any restating of the prompt.

**No appendix files, by default.** A report is one file and that is the whole
deliverable. An appendix exists only where the prompt asks for one *by name*, and
then it goes on the drive beside the report with one pointer line in it.

Data you will consume again — measurements, maps, inventories, catalogs — is not
an appendix. It belongs **in the repo**, where the next session will find it
without being told: `docs/` for a durable fact, a catalog or a layout for a
measurement the code reads, `scratch/` for a working file. A number that only
matters once goes in the report and nowhere.

Trivial tasks — a single commit, a file move — get one console line and no report
file.

### Report delivery

Write the report straight into `C:\Code\seraphinas-drive-sync\reports\`, creating
the folder if it isn't there. That copy is the only copy — no second one in the
repo to drift out of date. Any appendix the prompt asked for by name goes beside
it; everything else the prompt produced is either in the repo or in the report.

If the folder cannot be created or written, fall back to `scratch/` in this repo
and say so in the report itself, so the next reader knows the drive copy is
missing. That is the only case in which a report is ever written into the repo.

### The two test suites

`npm test` is the **fast suite**: thirteen tests, everything that fails when the
code is wrong. Around six and a half minutes, most of it the four quest
end-to-ends — which between them are 4.0 of those minutes, and the bunny one runs
at 1.4 min against its own 180 s exception; everything else lives under the 150 s
cap. It went up about a minute on 2026-08-16, when the day started opening in her
bedroom: nine of the thirteen now walk out of the front door before they can ask
their question, which is a doorway transition apiece and is also the thing that
ends breakfast — see `stepOutside` in the harness. This is what to run while working, and what has to be green before a commit.

The tests are deliberately few and long. Page startup is the dominant cost in
this suite, so a test is one boot with every question that zone can answer asked
inside it, rather than one boot per question — and anything the test is not
actually about is teleported to rather than walked to. When adding a claim, look
for the test that already boots where it belongs before writing a new one.

`npm run test:slow` is the four tests tagged `@slow`, about 1.4 minutes:

- `landmarks.spec` — all three tours: the exterior, the cave and the house.
  Twenty-eight framings, seven assertions. They exist to regenerate
  `tests/screenshots/`, not to catch bugs. The exterior tour carries the seven
  hitbox framings too — they were `hitboxes.spec` until 2026-08-15, and every one
  of them was a place this tour already stops at.
- `world.spec` — *the Mystic Woods can be reached on foot*. The one tagged for
  itself rather than for its pictures: it walks the width of the exterior at her
  real speed, which cannot be shortened without giving up the claim. It walks to
  `woods_gap` rather than into the trees — the last four tiles were where it
  wedged on a trunk and failed, and the gap is the further walk of the two.

So the fast suite does **not** prove the world is connected on foot, and does
not refresh the screenshots. Run `npm run test:all` before reporting anything,
before any change to `content/world/`, and any time a claim rests on a picture.

A test joins the slow suite by taking a `{ tag: '@slow' }` argument, with a
comment above it saying why. Say why in terms of what is lost by not running it.

### Screenshots

**Reports do not gather evidence screenshots** (Matt, 2026-08-12). Matt verifies
by playing the game, so a picture in a report is a picture nobody needed. Take as
many as you like to check your own work, then delete them.

The exception is a prompt that asks for a screenshot by name. Then — and only
then — it is a report appendix: it goes in the drive reports folder beside the
report that cites it, and it is never committed.

`tests/screenshots/` is the screenshot tour's output directory. It is
regenerated by `npm run test:slow` — the fast suite takes no pictures at all
now — and gitignored, so it is a scratch pad, not an audit
trail; copy out the frames a report actually cites. What the tours cover is the
world and the collision grid; anything closer than that (the tool row, a speech
balloon, a swing mid-flight) has to be photographed by hand or played. An image may be committed
only if a test actually reads it — a baseline to compare against, not a picture
of the game. PNGs already in the history stay where they are: they are untracked
going forward, and the history is never rewritten.

### Runtime discipline

Estimate runtime before each step. Background anything over roughly 30 seconds,
and run long jobs detached — a reaper may kill tasks that are being waited on.

### Commit gate

Never commit 20 MB or more of tree bytes without Matt's explicit prior
confirmation. That number is a sanity cutoff, not the real test — the real test is
whether the bytes will be useful later.

### Git

Commit incrementally as steps complete, rather than one commit at the end.
