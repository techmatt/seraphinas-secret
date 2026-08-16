/**
 * `npm run voice:tasks` — "update Matt's voice tasks".
 *
 * Matt's whole interface to the voice pipeline is one folder. This fills it.
 *
 *   matt-voice-tasks/sneak-Erin.txt      paste this into Firefly's Erin voice
 *
 * One `.txt` per profile that still owes a recording, named after the Firefly
 * voice it wants so the setup is readable off the file listing and nothing has
 * to be opened but the paste itself. The file's contents stay pure paste
 * material — the ids, the hashes and the profile live in a sidecar under
 * `matt-voice-tasks/.sidecars/`, out of sight, because a folder whose job is to
 * show what is outstanding cannot also be full of plumbing.
 *
 * The folder is a *view*, not a queue: re-running rebuilds it from the store, so
 * a file whose lines are no longer owed disappears and one whose set of lines
 * changed is rewritten. **An empty folder means fully recorded.**
 *
 * The one thing it will not touch is a task with a recording sitting beside it.
 * That WAV was read off the `.txt` as it stood, and rewriting the text under it
 * would have the ingest cut a recording of one script against another — every
 * clip in it wrong, and confidently so. Collect first.
 *
 *   npm run voice:tasks
 *   npm run voice:tasks -- --dry-run
 *
 * Lines a profile ships in another provider on purpose — `storybook`, which
 * Firefly cannot read slowly enough — are never owed and never listed. See
 * `byDesignProvider` in `firefly.ts`.
 */

import { spawn } from 'node:child_process';
import { mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';

import {
  MIXED_SPEAKER,
  TASKS_DIR,
  TASKS_PLUMBING,
  batchTextPath,
  byDesignSummary,
  clipStateFor,
  findAudio,
  forgetMissingAudio,
  isByDesign,
  isSimulated,
  profileFor,
  readClipIndex,
  readLines,
  readProfiles,
  sidecarPath,
  writeBatchFiles,
  type ProfileBook,
} from './firefly.js';
import type { LineSpec } from './types.js';

interface Options {
  dir: string;
  sidecars: string;
  dryRun: boolean;
  /** Today, as the sidecar records it. Overridable so tests are reproducible. */
  date: string;
}

function parseArgs(argv: string[]): Options {
  const opts: Options = {
    dir: TASKS_DIR,
    sidecars: '',
    dryRun: false,
    date: new Date().toISOString().slice(0, 10),
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const value = () => {
      const next = argv[++i];
      if (next === undefined) throw new Error(`${arg} needs a value`);
      return next;
    };

    if (arg === '--dir') opts.dir = value();
    else if (arg === '--sidecars') opts.sidecars = value();
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--date') opts.date = value();
    else throw new Error(`unknown argument ${arg}`);
  }

  if (!opts.sidecars) {
    opts.sidecars = opts.dir === TASKS_DIR ? TASKS_PLUMBING : path.join(opts.dir, '.sidecars');
  }
  return opts;
}

/** One task file: every owed line of one profile, in the order they were written. */
interface Task {
  name: string;
  profile: string;
  /** The one speaker in it, or `mixed` — an override can route two here. */
  speaker: string;
  lines: LineSpec[];
}

/**
 * What Matt still owes, by profile.
 *
 * Stale and never-recorded are the same job at the Firefly page, and so is a
 * simulated stand-in: all three mean the game is not speaking in the voice it
 * is supposed to. By-design profiles are not owed at all.
 */
function owedTasks(
  lines: LineSpec[],
  profiles: ProfileBook,
  index: Awaited<ReturnType<typeof readClipIndex>>,
): Task[] {
  const tasks = new Map<string, Task>();

  for (const line of lines) {
    const profile = profileFor(line, profiles);
    if (isByDesign(profile, profiles)) continue;

    const state = clipStateFor(line, index);
    const owed = state.state !== 'fresh' || isSimulated(state.clip);
    if (!owed) continue;

    let task = tasks.get(profile);
    if (!task) {
      tasks.set(profile, (task = { name: taskName(profile, profiles), profile, speaker: line.speaker, lines: [] }));
    } else if (task.speaker !== line.speaker) {
      task.speaker = MIXED_SPEAKER;
    }
    task.lines.push(line);
  }

  return [...tasks.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
}

/**
 * `sneak-Erin` — the profile, and the Firefly voice it is recorded with.
 *
 * The voice is in the *file name* because that is the one thing Matt has to
 * know before he opens anything, and the alternative is a sidecar he would have
 * to go and read. It is also part of the batch name the ingest works with, so a
 * profile that changes voice cannot silently reuse a half-finished task file.
 */
function taskName(profile: string, profiles: ProfileBook): string {
  const voice = profiles.profiles[profile]?.voice ?? 'TBD';
  return `${profile}-${voice}`.replace(/[^\w.-]+/g, '-');
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));

  const lines = await readLines();
  const profiles = await readProfiles();
  const index = await readClipIndex();
  await forgetMissingAudio(index);

  const tasks = owedTasks(lines, profiles, index);
  const wanted = new Map(tasks.map((task) => [task.name, task]));

  await mkdir(opts.dir, { recursive: true });
  await mkdir(opts.sidecars, { recursive: true });
  await hide(opts.sidecars);

  // A task with audio beside it is a recording nobody has collected yet. Its
  // text is what was read aloud, so it is left exactly as it is — rewritten or
  // removed, the ingest would cut that WAV against a script it never heard.
  const held = new Set<string>();
  const existing = (await readdir(opts.dir).catch(() => [] as string[]))
    .filter((file) => file.endsWith('.txt'))
    .map((file) => path.parse(file).name);
  for (const name of existing) {
    if (await findAudio(opts.dir, name)) held.add(name);
  }

  let removed = 0;
  for (const name of existing) {
    if (wanted.has(name)) continue;
    if (held.has(name)) {
      // Nothing in it is owed and yet it was recorded: a line edited between
      // the paste and the download, most likely. The recording is real, so it
      // stays until somebody has looked at it.
      console.log(`kept    ${`${name}.txt`.padEnd(24)} not owed, but a recording is waiting beside it`);
      continue;
    }
    if (!opts.dryRun) {
      await rm(batchTextPath(opts.dir, name), { force: true });
      await rm(sidecarPath(opts.sidecars, name), { force: true });
    }
    removed++;
    console.log(`removed ${name}.txt — nothing in it is owed any more`);
  }

  let written = 0;
  let owedLines = 0;
  for (const task of tasks) {
    owedLines += task.lines.length;
    if (held.has(task.name)) {
      console.log(
        `held    ${`${task.name}.txt`.padEnd(24)} a recording is waiting beside it — ` +
          'npm run voice:collect first',
      );
      continue;
    }
    if (!opts.dryRun) {
      await writeBatchFiles(
        opts.dir,
        { name: task.name, speaker: task.speaker, profile: task.profile, created: opts.date, lines: task.lines },
        profiles,
        opts.sidecars,
      );
    }
    written++;
    console.log(
      `${opts.dryRun ? 'would write' : 'wrote  '} ${`${task.name}.txt`.padEnd(24)} ` +
        `${String(task.lines.length).padStart(2)} lines  ${task.lines.map((l) => l.id).join(' ')}`,
    );
  }

  const design = byDesignSummary(lines, profiles);
  const files = opts.dryRun
    ? written + held.size
    : (await readdir(opts.dir)).filter((f) => f.endsWith('.txt')).length;
  console.log(
    `\n${owedLines} of ${lines.length} lines owed, in ${files} file${files === 1 ? '' : 's'} in ${opts.dir}` +
      (removed ? `, ${removed} removed` : '') +
      (opts.dryRun ? ' (dry run — nothing written)' : ''),
  );
  if (design) console.log(`(${design} — not owed, not counted)`);
  if (!owedLines) console.log(`${opts.dir} is empty: every line is recorded and current.`);
  else console.log(`next: record them, save each WAV beside its .txt, then npm run voice:collect`);
}

/**
 * Hide the sidecar folder, so the tasks folder shows only work.
 *
 * Best-effort and Windows-only: the dot prefix does the job everywhere else,
 * and Explorer shows dot-folders. A failure here costs Matt one folder he was
 * told to ignore, so it is never allowed to fail the command.
 */
async function hide(dir: string): Promise<void> {
  if (process.platform !== 'win32') return;
  await new Promise<void>((resolve) => {
    const child = spawn('attrib', ['+h', path.resolve(dir)], { stdio: 'ignore', windowsHide: true });
    child.on('error', () => resolve());
    child.on('close', () => resolve());
  });
}

main().catch((error: unknown) => {
  console.error(`voice tasks failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
