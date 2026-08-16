/**
 * The Firefly side of the voice pipeline: profiles, batches, the clip store.
 *
 * Adobe Firefly is a web page, not an API. Matt pastes a batch of lines into it
 * by hand, downloads one WAV, and drops it beside the batch file; everything
 * after that is machinery, and this module is the vocabulary all of it shares.
 *
 * Three facts hold the whole thing together:
 *
 * 1. **The spoken text of a line is a pure function of the line.** The batch
 *    file, the hash stored beside a clip and the check at build time all call
 *    `spokenFor`, so "is this clip still the right recording" is a string
 *    comparison and never a judgement.
 * 2. **The hash is the only guard.** Alignment will happily fit the wrong
 *    words to the right audio and report itself confident, so nothing here
 *    ever infers that a clip matches its line — the recorded text is stored
 *    and compared verbatim.
 * 3. **Latest ingest wins.** The clip store is keyed by line id, so
 *    re-recording one line in a batch of one overwrites it. That is the patch
 *    mechanism; there is no other.
 *
 * Content-time only, like everything under `tools/`. The game still reads
 * nothing but `public/voice/manifest.json`.
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { LineSpec, TimedWord } from './types.js';

/**
 * Where `voice:batch` cuts to. Machinery only, since 2026-08-16.
 *
 * This was Matt's drop folder and is not any more: `TASKS_DIR` is the one place
 * he looks. Batches cut here are for a session that wants a specific slice —
 * `--ids`, `--per-profile` — and nobody but the person who typed the flag is
 * expected to notice they arrived.
 */
export const BATCH_DIR = 'voice-batches';

/**
 * Matt's recording folder, and his entire interface to the voice pipeline.
 *
 * One `.txt` per profile still owed, named after the Firefly voice it wants, and
 * nothing else visible: a file in here is a thing Matt has not recorded yet, and
 * an empty folder means the game is fully recorded. `voice:tasks` fills it,
 * `voice:collect` empties it. Gitignored — the recordings that come out of it
 * are what gets committed.
 */
export const TASKS_DIR = 'matt-voice-tasks';

/**
 * The sidecars, one level down and out of sight.
 *
 * The ingest cannot work without them — the `.txt` has no ids in it — but they
 * are plumbing, and the folder only does its job if what is in it is exactly
 * the work outstanding. Hidden on Windows, best-effort, by `voice:tasks`.
 */
export const TASKS_PLUMBING = path.join(TASKS_DIR, '.sidecars');

/**
 * Where a collected pair goes to live.
 *
 * Kept rather than deleted, and the source WAV above all: when the cutter
 * improved on 2026-08-15 every recording had to be cut again, and the only
 * reason that was possible is that the WAVs were still on the disk.
 */
export const ARCHIVE_DIR = 'voice-archive';

/** Ingested per-line clips. Committed — a recording cannot be regenerated. */
export const CLIP_DIR = path.join('content', 'voice', 'clips');

/** The clip store's index, provenance and all. */
export const CLIP_INDEX = path.join(CLIP_DIR, 'index.json');

export const PROFILES_FILE = path.join('content', 'voice', 'profiles.json');
export const LINES_FILE = path.join('content', 'voice', 'lines.json');

/** Default lines per batch. Small enough that a re-record is cheap. */
export const DEFAULT_BATCH_SIZE = 12;

/**
 * Where a clip's audio came from, and the reason this is written down.
 *
 * The proving session of 2026-08-15 ingested two `voice:simulate` batches —
 * edge-tts standing in for the Firefly web page — and the ingest stamped them
 * `firefly` because that string was a literal in the code rather than a fact
 * about the recording. They then read as sixteen finished recordings for a day.
 * So the provider is carried from whatever made the WAV to the clip record, and
 * everything that counts coverage counts `firefly` and nothing else.
 */
export const FIREFLY_PROVIDER = 'firefly';

/** What `voice:simulate` produces. Playable, never counted as recorded. */
export const SIMULATED_PROVIDER = 'simulated';

/**
 * The marker `voice:simulate` drops beside its WAV.
 *
 * A plain file rather than a field in the sidecar, because the sidecar is
 * written by `voice:batch` before anyone knows who will speak the words — and
 * because the ingest must be able to tell a simulated download from a real one
 * with no flags typed, which is the exact thing that failed the first time.
 * Not a `.json`, so it is never mistaken for a batch by anything scanning here.
 */
export function providerMarkerPath(dir: string, name: string): string {
  return path.join(dir, `${name}.provider`);
}

/** What made this batch's audio, if anything said so. */
export async function readProviderMarker(dir: string, name: string): Promise<string | null> {
  const text = await readFile(providerMarkerPath(dir, name), 'utf8').catch(() => null);
  return text?.trim() || null;
}

/**
 * Where a clip's loudness is normalised to: RMS over the frames that are not
 * silence, in dBFS. Measured off all 75 edge-tts clips, whose speech RMS runs
 * -21.2 to -16.5 with a median of -19.2 — so this target leaves the existing
 * voice almost exactly where it is and brings Firefly to meet it.
 */
export const TARGET_DBFS = -19;

/** Never let normalisation push a clip louder than this. */
export const PEAK_CEILING_DBFS = -1;

/**
 * Linear fade at each cut edge, seconds. The spike used 8 ms and nobody could
 * hear it; it is a constant rather than a literal because Matt has not yet put
 * a real Firefly join in his ears. `voice:ingest --fade` overrides it for a
 * one-off comparison, and this is the number to change when he has decided.
 */
export const FADE_SECONDS = 0.008;

/** Clips are written at edge-tts's own rate, so the two sit together. */
export const CLIP_RATE = 24_000;

/**
 * A word span the aligner was this unsure of gets looked at by a human. The
 * spike proved 0.40 is where the wandering words are: every word it flags
 * begins with a vowel or a nasal after silence, which is exactly where there
 * is no acoustic edge to find.
 */
export const REVIEW_SCORE = 0.4;

// -- profiles -----------------------------------------------------------------

/**
 * What `profiles.json` says while Matt has not yet picked a Firefly voice.
 *
 * A clip recorded under it has no voice name to have drifted *from*, so filling
 * the real name in later is not the silent change of voice the profile-moved
 * check exists to catch. See `status.ts`.
 */
export const PLACEHOLDER_VOICE = 'TBD';

export interface VoiceProfile {
  /** Firefly's own name for the voice. Placeholder until Matt picks. */
  voice: string;
  /** Firefly's UI knobs, verbatim, so a batch can be reproduced later. */
  settings: Record<string, string>;
  /**
   * Set only where the profile is **not** recorded: the provider that ships it.
   *
   * `storybook` is the one, since 2026-08-16. Firefly has no speed control, so
   * the book's slow read cannot be recorded at all — it is edge-tts at -22% by
   * design rather than by omission, and everything that counts coverage has to
   * know the difference or it will keep asking Matt for four lines forever.
   */
  provider?: string;
  note?: string;
}

export interface ProfileBook {
  provider: string;
  note?: string;
  profiles: Record<string, VoiceProfile>;
  /** Speaker id → the profile they are normally recorded under. */
  speakers: Record<string, string>;
  /** Line ids matching `match` are cut under `profile` instead. */
  overrides: { match: string; profile: string; why?: string }[];
}

export async function readProfiles(file = PROFILES_FILE): Promise<ProfileBook> {
  return readJson<ProfileBook>(file);
}

/**
 * Which profile a line is recorded under.
 *
 * The speaker's own by default; an override wins, which is how the four book
 * pages are read at storybook pace by the same person who says everything else.
 */
export function profileFor(line: LineSpec, book: ProfileBook): string {
  for (const rule of book.overrides) {
    if (new RegExp(rule.match).test(line.id)) return rule.profile;
  }
  const speaker = book.speakers[line.speaker];
  if (!speaker) {
    throw new Error(`line "${line.id}" has speaker "${line.speaker}", which profiles.json lacks`);
  }
  return speaker;
}

/**
 * The provider a profile ships in when that provider is not Firefly, else null.
 *
 * The whole point is the difference between "not recorded yet" and "never going
 * to be recorded". A by-design profile is out of every coverage denominator, out
 * of `voice:tasks`, and out of what `voice:batch` offers by default — asked for
 * by name it is still cut, because the decision is a default and not a lock.
 */
export function byDesignProvider(profile: string, book: ProfileBook): string | null {
  const declared = book.profiles[profile]?.provider;
  return declared && declared !== book.provider ? declared : null;
}

export function isByDesign(profile: string, book: ProfileBook): boolean {
  return byDesignProvider(profile, book) !== null;
}

/** By-design lines, by profile, for the one summary line every tool prints. */
export function byDesignCounts(lines: LineSpec[], book: ProfileBook): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const profile = profileFor(line, book);
    if (isByDesign(profile, book)) counts.set(profile, (counts.get(profile) ?? 0) + 1);
  }
  return counts;
}

/** "storybook 4 on edge-tts by design", or null where there are none. */
export function byDesignSummary(lines: LineSpec[], book: ProfileBook): string | null {
  const counts = byDesignCounts(lines, book);
  if (!counts.size) return null;
  return [...counts]
    .map(([profile, n]) => `${profile} ${n} on ${byDesignProvider(profile, book)} by design`)
    .join(', ');
}

// -- the spoken text, and its hash --------------------------------------------

/**
 * Exactly what goes in the batch file, and therefore exactly what Firefly is
 * asked to say.
 *
 * `say` where the line has one — the split that exists because a mid-line "!"
 * buys a second of dead air. Whitespace is collapsed and terminal punctuation
 * is added where it is missing, because a bare word ("Wardrobe") pasted into a
 * TTS box gets read as if the sentence were still coming. Neither changes the
 * token count, so `align.ts`'s display mapping is untouched.
 */
export function spokenFor(line: LineSpec): string {
  const raw = (line.say ?? line.text).trim().replace(/\s+/g, ' ');
  return /[.!?…]$/.test(raw) ? raw : `${raw}.`;
}

/**
 * The whole guard against playing a clip of the wrong words.
 *
 * Stored beside the clip at ingest, recomputed at build. A mismatch means the
 * line was edited after it was recorded, and the build falls back rather than
 * playing audio that no longer says what is on the screen.
 */
export function spokenHash(spoken: string): string {
  return createHash('sha256').update(spoken).digest('hex').slice(0, 16);
}

// -- batches ------------------------------------------------------------------

/** The sidecar written beside every generated batch `.txt`. */
export interface BatchSidecar {
  /** Bumped if this shape changes. */
  version: number;
  name: string;
  /** The batch's speaker, where it has one. A whole-profile batch may not. */
  speaker: string;
  profile: string;
  /** Snapshot of the profile as it stood when the batch was cut. */
  profileSettings: VoiceProfile;
  /** ISO date. What was true about the text on the day it was pasted. */
  created: string;
  /** The text file to paste, relative to the batch folder. */
  text: string;
  /**
   * In the order they are spoken, which is the order they are cut apart.
   *
   * `speaker` is per line from version 2 on: a batch cut per *profile* can hold
   * two speakers, because an override sends a line to a profile that is not its
   * speaker's. Absent on a version 1 sidecar, where `speaker` above is the
   * whole truth.
   */
  lines: { id: string; speaker?: string; spoken: string; spokenHash: string }[];
}

export const SIDECAR_VERSION = 2;

/** Sidecars the ingest still knows how to read. See `BatchSidecar.lines`. */
export const READABLE_SIDECAR_VERSIONS = [1, 2];

export function sidecarPath(dir: string, name: string): string {
  return path.join(dir, `${name}.json`);
}

export function batchTextPath(dir: string, name: string): string {
  return path.join(dir, `${name}.txt`);
}

/**
 * A batch's name, from what it holds.
 *
 * Speaker and profile are both in it because a batch is never mixed, and the
 * pair is what Firefly has to be set up for. The usual case — a speaker
 * recorded under their own profile — collapses to just the speaker, so most
 * names read `dad-01` and only the odd one reads `seraphina-storybook-01`.
 */
export function batchName(speaker: string, profile: string, index: number): string {
  const stem = speaker === profile ? speaker : `${speaker}-${profile}`;
  return `${stem}-${String(index).padStart(2, '0')}`;
}

/**
 * The two files a batch is: the paste, and the record of what is in it.
 *
 * Shared by `voice:batch` and `voice:tasks` because the ingest reads one shape
 * and there must be exactly one thing writing it — a second copy of this that
 * drifted by a blank line would mis-cut every clip in the batch.
 *
 * `sidecarDir` splits them, which is the whole trick behind Matt's tasks folder:
 * the `.txt` is what he sees, the `.json` lives out of sight, and the ingest is
 * pointed at wherever the sidecar ended up.
 */
export async function writeBatchFiles(
  dir: string,
  batch: { name: string; speaker: string; profile: string; created: string; lines: LineSpec[] },
  profiles: ProfileBook,
  sidecarDir = dir,
): Promise<BatchSidecar> {
  const settings = profiles.profiles[batch.profile];
  if (!settings) throw new Error(`profiles.json has no profile "${batch.profile}"`);

  const spoken = batch.lines.map(spokenFor);

  // Nothing but the text: no ids, no comments, no header. It exists to be
  // selected whole and pasted into a box, and anything else in it gets read
  // out loud in the recording.
  //
  // A blank line between two lines, because the cut between two clips goes at
  // the quietest point in the gap and the gap has to exist. It costs nothing
  // when Firefly would have paused anyway, and it is the documented fix when it
  // would not have — so it is how every batch is written rather than a remedy
  // Matt applies by hand after a run-together comes back. The ingest never
  // reads this file, only the sidecar, so the spacing changes no timings.
  await mkdir(dir, { recursive: true });
  await writeFile(batchTextPath(dir, batch.name), `${spoken.join('\n\n')}\n`, 'utf8');

  const sidecar: BatchSidecar = {
    version: SIDECAR_VERSION,
    name: batch.name,
    speaker: batch.speaker,
    profile: batch.profile,
    profileSettings: settings,
    created: batch.created,
    text: `${batch.name}.txt`,
    lines: batch.lines.map((line, i) => ({
      id: line.id,
      // Per line as well as per batch: a whole-profile batch can hold two
      // speakers, and the clip's provenance should say which one said it.
      speaker: line.speaker,
      spoken: spoken[i]!,
      spokenHash: spokenHash(spoken[i]!),
    })),
  };
  await mkdir(sidecarDir, { recursive: true });
  await writeFile(sidecarPath(sidecarDir, batch.name), stringify(sidecar), 'utf8');
  return sidecar;
}

/** A batch holding more than one speaker: `--per-profile`, and every task file. */
export const MIXED_SPEAKER = 'mixed';

/** Anything libsndfile decodes, most-likely-first. Firefly hands out WAV. */
export const AUDIO_EXTENSIONS = ['.wav', '.mp3', '.flac', '.ogg', '.aiff', '.aif', '.w64'];

/** The recording sitting beside a batch, whatever it came down as, or null. */
export async function findAudio(dir: string, name: string): Promise<string | null> {
  for (const extension of AUDIO_EXTENSIONS) {
    const file = path.join(dir, `${name}${extension}`);
    if (await stat(file).then(() => true, () => false)) return file;
  }
  return null;
}

// -- the clip store -----------------------------------------------------------

/** A spoken-word span as the aligner reported it, clip-relative. */
export type ScoredWord = TimedWord & { score: number };

/** One ingested recording. Everything needed to trust it, or to disown it. */
export interface ClipRecord {
  /** `firefly` for a real recording, `simulated` for a `voice:simulate` one. */
  provider: string;
  /** Which batch it was cut out of, and where in it. */
  batch: string;
  indexInBatch: number;
  speaker: string;
  profile: string;
  /** The profile's voice at the time of recording, not at the time of reading. */
  voice: string;
  /** What was actually recorded, verbatim, and its hash. The build's guard. */
  spoken: string;
  spokenHash: string;
  /** File name inside CLIP_DIR. */
  audio: string;
  bytes: number;
  seconds: number;
  ingested: string;
  align: {
    model: string;
    latency: number;
    minScore: number;
    medianScore: number;
    /** Words at or under REVIEW_SCORE, for the status report and the debug view. */
    review: { word: string; score: number }[];
  };
  cut: {
    /** Where in the batch recording this clip came from. */
    startSeconds: number;
    endSeconds: number;
    trimmedHead: number;
    trimmedTail: number;
    /** False when the aligner found no run of silence to cut in. */
    usableGap: boolean;
  };
  loudness: { targetDbfs: number; gainDb: number; peakDbfs: number; speechDbfs: number };
  /** Spoken-token spans, rebased to this clip. Punctuation-only tokens included. */
  words: ScoredWord[];
}

/** What a batch's audio looked like when it was ingested, so `--all` can skip it. */
export interface BatchRecord {
  ingested: string;
  audio: string;
  audioBytes: number;
  audioMtimeMs: number;
  sourceRate: number;
  lineIds: string[];
}

export interface ClipIndex {
  version: number;
  clips: Record<string, ClipRecord>;
  batches: Record<string, BatchRecord>;
}

export const CLIP_INDEX_VERSION = 1;

export async function readClipIndex(file = CLIP_INDEX): Promise<ClipIndex> {
  const empty: ClipIndex = { version: CLIP_INDEX_VERSION, clips: {}, batches: {} };
  const index = await readJson<ClipIndex>(file).catch(() => empty);
  index.clips ??= {};
  index.batches ??= {};
  return index;
}

/** How a line resolved: what the build does, and what the status report prints. */
export type ClipState =
  | { state: 'fresh'; clip: ClipRecord }
  | { state: 'stale'; clip: ClipRecord }
  | { state: 'missing' };

/**
 * Whether the recording on disk still says what the line says.
 *
 * Deliberately the only question asked: never "does the audio sound like the
 * text", because forced alignment answers that one wrongly and confidently.
 */
export function clipStateFor(line: LineSpec, index: ClipIndex): ClipState {
  const clip = index.clips[line.id];
  if (!clip) return { state: 'missing' };
  return clip.spokenHash === spokenHash(spokenFor(line)) ? { state: 'fresh', clip } : { state: 'stale', clip };
}

/**
 * A stand-in, not a recording.
 *
 * `voice:simulate` makes a perfectly playable clip out of edge-tts, and the
 * build is right to use it — the words are the right words. What it must never
 * do is count towards "how much of this game is in Matt's chosen voices", so
 * every coverage number in the tools asks this first.
 */
export function isSimulated(clip: ClipRecord): boolean {
  return clip.provider === SIMULATED_PROVIDER;
}

/**
 * Forget any clip whose audio file is no longer on disk.
 *
 * A recording deleted by hand — a take Matt did not like — must show up as a
 * coverage gap and not as a build that cannot find a file. Returns the ids it
 * dropped so the caller can say so; the index on disk is left alone, because
 * the next ingest rewrites it anyway and a build should not quietly edit
 * content.
 */
export async function forgetMissingAudio(index: ClipIndex, dir = CLIP_DIR): Promise<string[]> {
  const dropped: string[] = [];
  for (const [id, clip] of Object.entries(index.clips)) {
    const there = await stat(path.join(dir, clip.audio)).then(
      () => true,
      () => false,
    );
    if (!there) {
      delete index.clips[id];
      dropped.push(id);
    }
  }
  return dropped;
}

export async function readLines(file = LINES_FILE): Promise<LineSpec[]> {
  return readJson<LineSpec[]>(file);
}

export async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, 'utf8')) as T;
}

/**
 * Was this module the one that was run, rather than imported?
 *
 * `voice:collect` calls the ingest and the build as functions, in process, so
 * both have to be importable without running themselves. Compared against
 * `argv[1]` rather than guessed: under tsx that is the `.ts` file itself.
 */
export function isMain(url: string): boolean {
  const entry = process.argv[1];
  return Boolean(entry) && path.resolve(entry!) === path.resolve(fileURLToPath(url));
}

/** Newline-terminated, two-space — so a re-ingest of nothing is no diff. */
export function stringify(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** Keys in a stable order, so the index does not churn between ingests. */
export function sortedByKey<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
