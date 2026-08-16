"""
Cutting a batch recording into one clip per line.

Firefly is a web UI: Matt will paste in a paragraph, get back one WAV, and the
ingest has to turn that into one file per line with its own word timings. The
line boundaries are not marked in the audio anywhere — they come out of the
same forced alignment that produces the timings, which is the whole reason to
do both in one pass.

Where exactly to cut is the interesting part. The alignment says roughly where
the last word of a line ends and the first word of the next begins; the cut goes
in the middle of the longest true silence anywhere near that join, not at either
edge and not merely at the quietest instant, so no clip clips a consonant and
none of them start on a breath. A short fade keeps the edges from popping.

    python cutter.py batch.json > cuts.json

batch.json is `{"audio": "...", "lines": [{"id": "...", "text": "..."}],
"outDir": "..."}`. Written clips are 16-bit PCM wav at the source's rate.

Content-time only, like everything else here.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Sequence

import numpy as np
import soundfile as sf

from aligner import ForcedAligner, WordSpan, tokenize

#: Frame size for the energy search inside a gap. 5 ms, same as voice:inspect.
HOP_SECONDS = 0.005

#: "Quiet" is this share of the clip's peak frame energy. Also voice:inspect's.
#: Wide enough to include a stop closure and an unvoiced fricative, which is why
#: it cannot be the only test — see `longest_pause`.
SILENCE = 0.05

#: *True* silence: no voice at all, only whatever the recording's floor is. Two
#: orders of magnitude under the quiet floor, because that is the size of the
#: gap the measurements show between the two (a pause inside a word bottoms out
#: around 0.3% of peak; a gap between two lines reaches 0.03% and below).
TRUE_SILENCE = 0.001

#: True silence is also relative to the recording's own noise: a hissier take
#: never reaches 0.1% of peak, and then the floor has to come up to meet it or
#: nothing is ever silent. The 5th-percentile frame is the noise; this is how
#: far above it a frame may sit and still count as nothing being said.
NOISE_MARGIN = 4.0

#: Which frame of a batch recording is taken to be its noise. Low enough to be
#: inside the silence between lines, high enough not to be one lucky sample.
NOISE_PERCENTILE = 5

#: A gap shorter than this has no room for a cut that misses both words.
USABLE_GAP_SECONDS = 0.06

#: Linear fade at each cut edge. Long enough to kill a click, short enough that
#: nobody hears it happen.
FADE_SECONDS = 0.008


def _frames(pcm: np.ndarray, rate: int) -> np.ndarray:
    """Per-frame RMS over the whole clip."""
    hop = max(1, int(round(rate * HOP_SECONDS)))
    usable = len(pcm) - len(pcm) % hop
    if usable == 0:
        return np.zeros(1, dtype=np.float32)
    return np.sqrt((pcm[:usable].reshape(-1, hop) ** 2).mean(axis=1))


def silence_floors(rms: np.ndarray) -> tuple[float, float]:
    """
    The two thresholds every cut is chosen with: quiet, and actually silent.

    The quiet one is a share of the loudest frame and is what a pause *looks*
    like. The silent one is the lower of the two ways a frame can be nothing —
    far under the peak, or barely over this recording's own noise — and is what
    a pause between two spoken lines actually reaches. Neither may be above the
    other: on a recording hissy enough for the noise term to win outright, the
    two collapse into one and the chooser degrades to judging by length alone.
    """
    peak = float(rms.max()) if rms.size else 0.0
    quiet = peak * SILENCE
    noise = float(np.percentile(rms, NOISE_PERCENTILE)) if rms.size else 0.0
    return quiet, min(max(peak * TRUE_SILENCE, noise * NOISE_MARGIN), quiet)


def quiet_runs(rms: np.ndarray, floor: float, start: float, end: float) -> list[tuple[int, int]]:
    """Every maximal stretch of frames under `floor` in a window, as indices."""
    lo = max(0, int(start / HOP_SECONDS))
    hi = min(len(rms), max(lo + 1, int(end / HOP_SECONDS)))
    quiet = rms[lo:hi] < floor

    runs: list[tuple[int, int]] = []
    run_start = -1
    for i, is_quiet in enumerate(quiet):
        if is_quiet and run_start < 0:
            run_start = i
        elif not is_quiet and run_start >= 0:
            runs.append((lo + run_start, lo + i))
            run_start = -1
    if run_start >= 0:
        runs.append((lo + run_start, lo + len(quiet)))
    return runs


def longest_pause(
    rms: np.ndarray, quiet: float, deep: float, start: float, end: float
) -> tuple[float, float]:
    """
    The longest pause in a window — the longest one that is a pause at all.

    Length alone is not enough to tell a gap between two lines from a hole
    inside a word: a stop closure or an unvoiced fricative is quiet for a tenth
    of a second, which beats a short pause, and two of Firefly's first 71 cuts
    landed in one. Depth is what separates them. Speech never stops making
    sound, so a run that only ever gets *quiet* is inside a word, while a run
    that touches true silence is a gap between two of them.

    So candidates are measured at the quiet floor, which is generous about where
    a pause begins and ends, and kept only if some frame in them reaches the
    silent floor. Where nothing does — a run-on with no real gap anywhere near —
    every run is a candidate again and the longest wins, which is the older and
    weaker rule and is reported as such by the caller's length test.

    No run at all, of either kind, comes back as two equal numbers.
    """
    runs = quiet_runs(rms, quiet, start, end)
    if not runs:
        edge = max(0, int(start / HOP_SECONDS)) * HOP_SECONDS
        return edge, edge
    silent = [r for r in runs if float(rms[r[0] : r[1]].min()) < deep]
    best = max(silent or runs, key=lambda r: r[1] - r[0])
    return best[0] * HOP_SECONDS, best[1] * HOP_SECONDS


def boundary_window(before: Sequence[WordSpan], after: Sequence[WordSpan]) -> tuple[float, float]:
    """
    The stretch of audio a cut between two lines is allowed to be looked for in.

    Not the aligner's gap — that is exactly what cannot be trusted here, and a
    window drawn between "last word ends" and "next word starts" collapses to
    nothing whenever the next word has no crisp onset. So it is the whole
    neighbourhood of the join: from the *start* of the last word before it to
    the end of the first word after.

    That right edge is one word too tight in practice. The first word of a line
    is the one the aligner is worst at, and both of Firefly's mis-cuts had the
    real gap sitting past it — so the window runs on to the end of the second
    word as well, but only when there is a third to keep the *next* join safely
    outside. A cut may never be allowed to reach the last word of a line: that
    would swallow the whole line into the clip before it.
    """
    start = before[-1].start
    end = after[0].end
    if len(after) >= 3:
        end = max(end, after[1].end)
    return start, end


def find_cut(
    rms: np.ndarray, quiet: float, deep: float, start: float, end: float
) -> tuple[float, bool]:
    """
    The best place to cut between two lines, and whether it was a real silence.

    Preferred: the middle of the longest true pause in the window. Failing that
    — two lines with no gap between them at all — the single quietest frame,
    reported as unusable so the caller can say so out loud.
    """
    run_start, run_end = longest_pause(rms, quiet, deep, start, end)
    if run_end - run_start >= USABLE_GAP_SECONDS:
        return (run_start + run_end) / 2, True

    lo = max(0, int(start / HOP_SECONDS))
    hi = min(len(rms), max(lo + 1, int(end / HOP_SECONDS)))
    return (lo + int(np.argmin(rms[lo:hi]))) * HOP_SECONDS, False


def _fade(clip: np.ndarray, rate: int, seconds: float = FADE_SECONDS) -> np.ndarray:
    n = min(int(rate * seconds), len(clip) // 2)
    if n <= 0:
        return clip
    ramp = np.linspace(0.0, 1.0, n, dtype=np.float32)
    out = clip.copy()
    out[:n] *= ramp
    out[-n:] *= ramp[::-1]
    return out


def cut_batch(
    audio: Path | str,
    lines: Sequence[dict],
    out_dir: Path | str,
    model: str = "wav2vec2_base",
    aligner: ForcedAligner | None = None,
) -> dict:
    """
    Align one recording of several lines, then split it into one file per line.

    `lines` is `[{"id": ..., "text": ...}]` in the order they were spoken. Each
    returned line carries its own word spans, rebased to its own clip — which
    is exactly the shape `build.ts` would hand to `align()`.
    """
    aligner = aligner or ForcedAligner(model)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    words_per_line = [tokenize(line["text"]) for line in lines]
    flat = [w for group in words_per_line for w in group]

    started = time.perf_counter()
    waveform = aligner.read_audio(audio)
    spans = aligner.align(waveform, flat)
    align_seconds = time.perf_counter() - started

    data, rate = sf.read(str(audio), dtype="float32", always_2d=True)
    pcm = data.mean(axis=1)
    rms = _frames(pcm, rate)
    quiet, deep = silence_floors(rms)
    duration = len(pcm) / rate

    grouped: list[list[WordSpan]] = []
    cursor = 0
    for group in words_per_line:
        grouped.append(spans[cursor : cursor + len(group)])
        cursor += len(group)

    # Boundaries first, so a clip's start is the previous clip's end exactly and
    # not one sample of audio goes missing.
    boundaries = []
    for i in range(len(grouped) - 1):
        window_start, window_end = boundary_window(grouped[i], grouped[i + 1])
        at, usable = find_cut(rms, quiet, deep, window_start, window_end)
        boundaries.append(
            {
                "after": lines[i]["id"],
                "gapSeconds": round(max(0.0, grouped[i + 1][0].start - grouped[i][-1].end), 4),
                "cutSeconds": round(at, 4),
                "usable": usable,
            }
        )

    edges = [0.0] + [b["cutSeconds"] for b in boundaries] + [duration]
    written = []
    for i, line in enumerate(lines):
        start, end = edges[i], edges[i + 1]
        clip = _fade(pcm[int(start * rate) : int(end * rate)], rate)
        file = out_dir / f"{line['id']}.wav"
        sf.write(str(file), clip, rate, subtype="PCM_16")
        written.append(
            {
                "id": line["id"],
                "file": str(file),
                "start": round(start, 4),
                "end": round(end, 4),
                # Rebased to the clip, which is what the manifest would carry.
                "words": [
                    {
                        "word": s.word,
                        "start": round(s.start - start, 4),
                        "end": round(s.end - start, 4),
                        "score": s.score,
                    }
                    for s in grouped[i]
                ],
            }
        )

    return {
        "model": aligner.name,
        "audioSeconds": round(duration, 3),
        "alignSeconds": round(align_seconds, 3),
        "floor": round(quiet, 6),
        "silenceFloor": round(deep, 6),
        "lines": written,
        "boundaries": boundaries,
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("batch", help="JSON file of {audio, lines, outDir}, or - for stdin")
    parser.add_argument("--model", default="wav2vec2_base")
    args = parser.parse_args(argv)

    raw = sys.stdin.read() if args.batch == "-" else Path(args.batch).read_text(encoding="utf8")
    spec = json.loads(raw)
    result = cut_batch(spec["audio"], spec["lines"], spec["outDir"], args.model)
    sys.stdout.write(json.dumps(result, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
