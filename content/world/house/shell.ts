/**
 * The house's shell: four rooms on one floor plan, and the walls between them.
 *
 *   kitchen   living room
 *   --------+-----------          <- a passage at each end, no transition
 *   bedroom   playroom            <- front door in the bottom wall, her end
 *
 * Left and right are one open floor on both storeys, with the pattern changing
 * where one room becomes the next; the only wall inside the house runs across
 * the middle of it. See `OPENINGS`.
 *
 * A room is written as the *floor* she can walk on. The generator puts three
 * tiles of wall face at the head of it and frames the lot in dark timber, which
 * is the arrangement the reference interior uses everywhere: a beam, a lighter
 * face with the detail hung on it, then the room. Nothing here says "wall tile"
 * — say where the floor is and the walls follow, and they cannot drift out of
 * step with it the way a hand-written wall list did.
 *
 * The numbers line up on purpose. Upstairs runs rows 4..13 and its foot is row
 * 14; downstairs is capped by that same row 14 and runs rows 18..27. So the two
 * halves share one beam, and moving either one is a single edit.
 */

import { rect, union } from '../../../tools/world/shapes.js';
import type { FloorPaint } from '../../../tools/world/types.js';

export const COLS = 40;
export const ROWS = 29;

/** How much wall face stands at the head of every room. */
export const FACE = 3;

/** The two floor bands, and the columns either side of the middle wall. */
export const UPSTAIRS = { y: 4, h: 10 };
export const DOWNSTAIRS = { y: 18, h: 10 };
export const WEST = { x: 1, w: 18 };
export const EAST = { x: 20, w: 19 };

/**
 * The opening in the bottom wall that leads back out to the yard.
 *
 * It was at the far right of the plan until 2026-08-16 — the playroom's corner,
 * diagonally opposite her bed — and she came home at dusk into the one room
 * furthest from the thing she had come home for (Matt: the bed must be on
 * screen when she walks in). It is under the kitchen passage now, in the wall
 * of her own end of the downstairs, so walking in and looking left is her bed
 * and walking in and going straight up is the breakfast table.
 *
 * Which side of the house it is on inside says nothing about the facade
 * outside: the two are separate zones and the door she pressed is off screen by
 * the time this one is drawn.
 */
export const FRONT_DOOR = rect(10, 28, 2, 1);

/**
 * Every hole in a wall.
 *
 * The two passages between the floors are three tiles wide and four deep,
 * because that is the shape of the corridor they read as — and because a
 * four-year-old aims a thumbstick, so anything she has to be threaded through
 * is a fail state with a nicer name.
 *
 * **The two walls she crosses sideways are gone entirely** (Matt, 2026-08-16).
 * A gap in a horizontal run is a doorway she can see — there are three tiles of
 * lit wall face standing either side of it — but the vertical run down the
 * middle of the plan is one tile of dark timber seen edge-on, and a
 * three-tile hole in it is not a door, it is a place the wall happens to stop.
 * So the whole column is cut, top to bottom, on both floors: the rooms join
 * openly and what says where one ends is the floor changing under her feet,
 * which is the rule every interior in this game is written to. The dark boards
 * showing through the cut are the threshold strip — see `FLOORS` — and the
 * three rows of wall face at the head of each floor keep their timber post,
 * because that one *is* seen face-on and holds the two rooms' walls apart.
 */
export const OPENINGS = union(
  // Kitchen down to her bedroom, and the living room down to the playroom.
  rect(8, 14, 3, 4),
  rect(30, 14, 3, 4),
  // Kitchen to the living room, and her room to the playroom: no wall at all.
  rect(19, UPSTAIRS.y, 1, UPSTAIRS.h),
  rect(19, DOWNSTAIRS.y, 1, DOWNSTAIRS.h),
  FRONT_DOOR,
);

/**
 * A dark boarded floor under the whole plan.
 *
 * Only ever seen through the openings, where it reads as the threshold strip
 * between two rooms — which is exactly what it is. Every room paints its own
 * material over the top.
 */
export const FLOORS: FloorPaint[] = [{ pattern: 'boards', cells: rect(0, 0, COLS, ROWS) }];

/**
 * `start` is where a cold start puts her, and since 2026-08-16 that is her own
 * bedroom rather than the front door: every day begins at her bed with her
 * father standing beside it, and the first day of a session is a day.
 *
 * The spot is one arrangement with `BEDSIDE` in `src/state/schedule.ts` and it
 * does not move without it. A step and a half out into the room from the bed's
 * own dot at (3, 19.6) — far enough that the green dot when the flash clears is
 * *him* and not the mattress she has just got out of, near enough that he is in
 * reach without her taking a step. Facing up, which is where he is.
 *
 * `from_outside` is the far side of the front door and moves with it: her own
 * end of the downstairs now, a stride inside the doorway, facing into the room.
 * The camera is clamped to the world, so standing there it shows the bottom of
 * the plan from the left wall across — which is the whole of the ruling that
 * moved the door. Her bed is on screen before she has taken a step.
 */
export const SPAWNS = {
  start: { x: 5, y: 20.4, facing: 'up' },
  from_outside: { x: 10.5, y: 25, facing: 'up' },
} as const;
