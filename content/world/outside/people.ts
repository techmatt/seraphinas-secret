/**
 * Who else is out here.
 *
 * Her big brother, her big sister and their father, and the small arranged
 * things that say what each of them is doing. Nobody in this file blocks a tile:
 * she walks straight through her own sister, on purpose — see `NpcLayout` — so a
 * person is a place to stand, a way to face, and a list of lines.
 *
 * **This file is where the three of them stand once the day has scattered
 * them**, which is from her first step outdoors onwards. Before that they are
 * all indoors having breakfast and none of these spots is occupied — see
 * `src/state/schedule.ts`, which is the only thing that decides which of the two
 * it is.
 *
 * Their spots were chosen the same way every cluster in the village was: a
 * person belongs somewhere that explains them. Sneak is at the facade next door
 * because that is his hideout and he is always at it, Morgana is at the near
 * shore of the pond because that is where somebody picks things up off the
 * ground, and Dad is outside his shed because the shed is his.
 */

import type { NpcLayout } from '../../../tools/world/types.js';
import type { Placement } from '../../../tools/world/shapes.js';
import { BUILDINGS } from './plan.js';

/**
 * Sneak's spot: the gap between Joey's front and Scar's, a row above the top
 * road, facing the street. Close enough to a facade to read as "this is his"
 * and far enough off both doors that the green dot over him is never in a
 * competition — a person standing on a doorstep would be a person you cannot
 * press without knocking.
 *
 * He is her big brother and he sleeps at home, so what the facade behind him is
 * is his *hideout* — the place next door he is always at (Matt, 2026-08-16). The
 * spot is unchanged by that; only what it means is.
 */
const SNEAK_AT = { x: BUILDINGS.joey.door.x + 4.3, y: 12.3 } as const;

/**
 * Morgana's: the west shore of the pond, on the grass between the path and the
 * water. Half a tile clear of the lamp that stands over the green's bench —
 * near enough that she is *at* something, far enough that she is not behind it.
 */
const MORGANA_AT = { x: 37.9, y: 41.5 } as const;

/**
 * Dad's: the corner of his own shed's front, three tiles east of its door and a
 * row above the top road, facing the street.
 *
 * Sneak's spot exactly, read against a different building. Three tiles rather
 * than Sneak's four because the shed is narrower than the two houses he stands
 * between, and it is measured off the *door* for the same reason his is: the
 * shed's front is a green dot of its own, and a father standing on his own
 * doorstep is a man you cannot say hello to without knocking. It clears the
 * right-hand flower pot by a tile — see `YARD` in `farm-garden.ts` — and sits
 * inside the doorstep apron, so nothing scatters onto him.
 */
const DAD_AT = { x: BUILDINGS.shed.door.x + 3, y: 12.3 } as const;

export const PEOPLE: NpcLayout[] = [
  {
    id: 'sneak',
    sheet: 'sneak',
    x: SNEAK_AT.x,
    y: SNEAK_AT.y,
    // Facing the road, which is the way she will arrive from. He turns to look
    // at her when she talks to him; this is only how he stands when she is not.
    facing: 'down',
    lines: ['sneak_faeries', 'sneak_secrets'],
  },
  {
    id: 'morgana',
    sheet: 'morgana',
    x: MORGANA_AT.x,
    y: MORGANA_AT.y,
    facing: 'down',
    lines: ['morgana_play', 'morgana_pebble'],
  },
  {
    id: 'dad',
    sheet: 'dad',
    x: DAD_AT.x,
    y: DAD_AT.y,
    // Facing the road, the same as Sneak: this is how he stands when nobody is
    // talking to him, and he turns to look at her when somebody is.
    facing: 'down',
    lines: ['dad_helper', 'dad_shed'],
  },
];

/**
 * What her brother and sister are doing, as scenery. Dad needs none: he is standing
 * in a yard that is already dressed as a working one — the barrels, the trough
 * and the hay of `YARD` — and that says what he is doing better than one prop
 * at his feet would.
 *
 * The pack has no frame of anybody holding anything but a tool, and no seated
 * pose at all, so "reading" and "found a pebble" are told by what is lying on
 * the ground next to each of them. Which is the subtle version anyway: a boy
 * standing over an open book is reading, and it does not need a caption.
 */
export const PEOPLE_DRESSING: Placement[] = [
  // His spell book, open on the ground at his feet. Both of these sort in front
  // of the child they belong to, being lower down the screen than their feet.
  { image: 'book', x: SNEAK_AT.x + 0.35, y: SNEAK_AT.y - 0.15 },
  // Her shiny pebble, which is the whole of her second line.
  { image: 'rockSmall', x: MORGANA_AT.x + 0.45, y: MORGANA_AT.y - 0.1 },
];
