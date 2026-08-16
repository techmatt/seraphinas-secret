/**
 * `npm run voice:collect` — "collect Matt's voice tasks".
 *
 * The other half of Matt's folder. He recorded `sneak-Erin.txt` in Firefly and
 * saved the download beside it as `sneak-Erin.wav`; this takes every such pair,
 * ingests it, and moves the pair out — so what is left in the folder is exactly
 * what he still owes, and an empty folder means fully recorded.
 *
 *   npm run voice:collect
 *   npm run voice:collect -- --no-build      leave public/voice alone
 *
 * Three rules, and they are the whole design:
 *
 * - **A `.txt` with no recording stays put.** It is not a failure, it is work
 *   outstanding, and the folder's job is to keep showing it.
 * - **A failed ingest stays put**, with its recording, and is named in the
 *   summary. Nothing is moved on a maybe.
 * - **A collected pair is archived, never deleted.** Text, sidecar and above all
 *   the source WAV: when the cutter improved on 2026-08-15 every clip had to be
 *   cut again, and that was only possible because the WAVs still existed.
 *
 * Then `voice:build`, so the game is playing what was just recorded without
 * anybody having to remember a second command.
 */

import { copyFile, mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';

import { buildVoice } from './build.js';
import {
  ARCHIVE_DIR,
  CLIP_DIR,
  TASKS_DIR,
  TASKS_PLUMBING,
  batchTextPath,
  findAudio,
  providerMarkerPath,
  readClipIndex,
  readJson,
  sidecarPath,
  type BatchSidecar,
} from './firefly.js';
import { ingestBatches } from './ingest.js';

interface Options {
  dir: string;
  sidecars: string;
  archive: string;
  out: string;
  build: boolean;
  date: string;
}

function parseArgs(argv: string[]): Options {
  const opts: Options = {
    dir: TASKS_DIR,
    sidecars: '',
    archive: ARCHIVE_DIR,
    out: CLIP_DIR,
    build: true,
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
    else if (arg === '--archive') opts.archive = value();
    else if (arg === '--out') opts.out = value();
    else if (arg === '--no-build') opts.build = false;
    else if (arg === '--date') opts.date = value();
    else throw new Error(`unknown argument ${arg}`);
  }

  if (!opts.sidecars) {
    opts.sidecars = opts.dir === TASKS_DIR ? TASKS_PLUMBING : path.join(opts.dir, '.sidecars');
  }
  return opts;
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));

  const names = (await readdir(opts.dir).catch(() => [] as string[]))
    .filter((file) => file.endsWith('.txt'))
    .map((file) => path.parse(file).name)
    .sort();

  if (!names.length) {
    console.log(`${opts.dir} is empty — nothing to collect, and nothing owed.`);
    return;
  }

  const collected: string[] = [];
  const failed: { name: string; why: string }[] = [];
  const waiting: string[] = [];
  let clips = 0;

  for (const name of names) {
    const audio = await findAudio(opts.dir, name);
    if (!audio) {
      waiting.push(name);
      continue;
    }

    const sidecarFile = sidecarPath(opts.sidecars, name);
    const sidecar = await readJson<BatchSidecar>(sidecarFile).catch(() => null);
    if (!sidecar) {
      failed.push({ name, why: `no sidecar at ${sidecarFile} — npm run voice:tasks to write one` });
      continue;
    }

    // The ingest wants the recording beside the sidecar, and the sidecar is
    // deliberately not beside the recording. So the WAV is copied down for the
    // length of one ingest and removed again — the copy is the staging area,
    // and Matt's own file is never moved until the clips are safely cut.
    const staged = path.join(opts.sidecars, path.basename(audio));
    const marker = await stat(providerMarkerPath(opts.dir, name)).then(() => true, () => false);
    try {
      await copyFile(audio, staged);
      if (marker) {
        await copyFile(providerMarkerPath(opts.dir, name), providerMarkerPath(opts.sidecars, name));
      }
      await ingestBatches(['--dir', opts.sidecars, '--out', opts.out, '--date', opts.date, '--force', name]);
    } catch (error) {
      await rm(staged, { force: true });
      failed.push({ name, why: error instanceof Error ? error.message : String(error) });
      continue;
    }
    await rm(staged, { force: true });

    const home = await archiveFolder(opts.archive, name, opts.date);
    await move(batchTextPath(opts.dir, name), path.join(home, `${name}.txt`));
    await move(audio, path.join(home, path.basename(audio)));
    await move(sidecarFile, path.join(home, `${name}.json`));
    if (marker) {
      await move(providerMarkerPath(opts.dir, name), path.join(home, `${name}.provider`));
      await rm(providerMarkerPath(opts.sidecars, name), { force: true });
    }

    collected.push(name);
    clips += sidecar.lines.length;
    console.log(`collected ${name.padEnd(24)} ${sidecar.lines.length} clips → ${home}`);
  }

  for (const name of waiting) console.log(`waiting   ${name.padEnd(24)} not recorded yet — left where it is`);
  for (const { name, why } of failed) console.log(`FAILED    ${name.padEnd(24)} ${why}`);

  if (collected.length && opts.build) {
    console.log('\nrebuilding the voice…\n');
    await buildVoice([]);
  }

  const index = await readClipIndex(path.join(opts.out, 'index.json'));
  const left = (await readdir(opts.dir).catch(() => [] as string[])).filter((f) => f.endsWith('.txt'));
  console.log(
    `\n${collected.length} collected, ${clips} clips, ${Object.keys(index.clips).length} in the store; ` +
      `${left.length} task${left.length === 1 ? '' : 's'} left in ${opts.dir}` +
      (failed.length ? `, ${failed.length} failed` : ''),
  );
  if (!left.length) console.log(`${opts.dir} is empty: every line is recorded and current.`);
  if (failed.length) process.exitCode = 1;
}

/**
 * `voice-archive/sneak-Erin-2026-08-16/`, and never the one already there.
 *
 * A task file keeps its name from one recording session to the next — it is
 * named after the profile and the voice, not after an attempt — so the date and
 * a counter are what keep a second take from landing on the first one.
 */
async function archiveFolder(root: string, name: string, date: string): Promise<string> {
  for (let i = 1; ; i++) {
    const dir = path.join(root, `${name}-${date}${i === 1 ? '' : `-${i}`}`);
    if (await stat(dir).then(() => false, () => true)) {
      await mkdir(dir, { recursive: true });
      return dir;
    }
  }
}

/** Rename where the filesystem allows it, copy where it does not. */
async function move(from: string, to: string): Promise<void> {
  try {
    await rename(from, to);
  } catch {
    await copyFile(from, to);
    await rm(from, { force: true });
  }
}

main().catch((error: unknown) => {
  console.error(`voice collect failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
