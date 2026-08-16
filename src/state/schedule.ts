/**
 * The day's two states, and where the three of them are standing in each.
 *
 * The game's first NPC schedule, and it is deliberately not a clock. A clock
 * would mean a person who wandered off while she was looking at them, and a
 * four-year-old who walked to the pond to find her sister and found nobody. So
 * the day has exactly two states and the *player* moves between them:
 *
 *   **breakfast** — Dad, Sneak and Morgana are all indoors, round the kitchen
 *   table, wandering slowly within a couple of tiles of where they started. It
 *   is where every morning opens, including the one that follows a night's
 *   sleep. Dad is at her bedside for the first beat of it, greeting her, and
 *   joins the others when he has finished saying so.
 *
 *   **scattered** — everybody is at the post `content/world/outside/people.ts`
 *   put them at: Dad by his shed, Sneak at his hideout next door, Morgana at
 *   the pond. This is the world every prompt before 2026-08-16 built.
 *
 * The move between them is **one-way and player-driven**: the first time she
 * walks out of the house, the morning is over and they scatter. Walking back in
 * does not bring them home — an NPC who followed her through doorways is a
 * schedule she has to keep track of, and she cannot read. A night puts it back
 * to breakfast, so every morning is breakfast again. See `state/sleep.ts`.
 *
 * **A quest outranks the schedule in both states.** Storytime moves Morgana to
 * the reading nook and the bunny rescue moves Dad to the den, and both of those
 * are true whether or not the morning has scattered yet — so `peopleIn` asks
 * the quest engine first and only fills in the people it has not claimed. What
 * that buys is that a job taken at the breakfast table works exactly like a job
 * taken in the street: the giver goes where the quest says, and the two people
 * still eating stay where they were.
 *
 * Nothing here draws anything. `RoomScene` reads `peopleIn` and `isAway` the
 * same way it already read `quests.guests` and `quests.away`, and this file is
 * the only thing that knows there is a time of day at all.
 */

import { quests } from '../quest/QuestEngine';
import type { QuestGuest } from '../quest/Quest';

/** Which half of the day it is. Two states, and no third. */
export type DayState = 'breakfast' | 'scattered';

/**
 * Somebody standing somewhere, plus how far they drift from it.
 *
 * A `QuestGuest` with one field added, rather than a type of its own, because
 * the scene builds an `Npc` out of either and there is nothing else to tell
 * them apart. `roam` is a radius in tiles; absent means they stand still, which
 * is what every quest guest does and what Dad does at the bedside.
 */
export interface Person extends QuestGuest {
  roam?: number;
}

/** How far a person at breakfast drifts from their spot, in tiles. */
const ROAM = 2;

/**
 * Dad, beside her bed, on the first beat of every day.
 *
 * A tile and a bit up and over from where she wakes, which is inside the green
 * dot's reach and outside the bed's — so the one thing asking to be pressed
 * when the sunrise clears is her father, and not the mattress she just got out
 * of. See `SPAWNS.start` in `content/world/house/shell.ts`; the two numbers are
 * one arrangement and neither moves without the other.
 */
const BEDSIDE = { x: 5.3, y: 19.2 } as const;

/**
 * The kitchen, at breakfast. Three spots round the table rather than three
 * people on it: the pack has no seated pose, so what says "breakfast" is a laid
 * table with the family standing about it.
 *
 * Written against the generated house — the table and its four chairs are one
 * solid blob from (5,8) to (11,11) — so Dad has the counter end, Morgana the
 * open floor east of it and Sneak the room below. Two tiles apart at the very
 * least, and each with two tiles of roam, which is what makes finding them one
 * at a time possible: three people who started in a heap would wander as a heap.
 */
const TABLE: Record<string, { x: number; y: number; facing: QuestGuest['facing'] }> = {
  dad: { x: 3.5, y: 9.5, facing: 'right' },
  morgana: { x: 13.5, y: 9.5, facing: 'left' },
  sneak: { x: 8.5, y: 12.5, facing: 'up' },
};

/**
 * What each of them says at the table, and it is a different list from the one
 * they say outdoors.
 *
 * Idle lines are per-state on purpose: "I keep all my tools in this shed" is a
 * sentence about where Dad is standing, and he is not standing there. These are
 * about the meal and about who everybody is now — which is the one place the
 * new canon gets said out loud rather than only written down.
 *
 * **Three each, cycled in order and looping** (Matt, 2026-08-16). Nothing here
 * does the cycling — `Npc.say` already walks a list and wraps, which is what
 * every idle pair in the game has always done — so a longer breakfast is a
 * longer list and no code. Three rather than two because breakfast is the beat
 * she is asked to stand still in, and the second press being the last one made
 * it a beat with two things in it.
 */
const TABLE_LINES: Record<string, string[]> = {
  dad: ['dad_breakfast', 'dad_breakfast_slept', 'dad_breakfast_bigday'],
  morgana: ['morgana_early', 'morgana_breakfast', 'morgana_breakfast_outside'],
  sneak: ['sneak_allnight', 'sneak_hideout', 'sneak_breakfast_wizard'],
};

/** Which sheet each of them is drawn from; the same keys `people.ts` uses. */
const SHEETS: Record<string, string> = { dad: 'dad', morgana: 'morgana', sneak: 'sneak' };

/** Everybody the schedule has an opinion about. */
const FAMILY = Object.keys(TABLE);

class DaySchedule {
  private day: DayState = 'breakfast';

  /**
   * True until Dad has finished greeting her. He is the only person the
   * schedule moves without her having gone anywhere, and this is the flag that
   * says which of his two breakfast spots is current.
   */
  private atBedside = true;

  get state(): DayState {
    return this.day;
  }

  /** Dad is still at her bedside — the first few seconds of a day. */
  get dadIsAtBedside(): boolean {
    return this.day === 'breakfast' && this.atBedside;
  }

  /**
   * He has said good morning. He goes and joins the others.
   *
   * Idempotent, because the greeting can be interrupted by her walking off and
   * the caller is a delayed call that may land after the day has already moved
   * on.
   */
  dadJoinsBreakfast(): void {
    this.atBedside = false;
  }

  /**
   * She has stepped outside. The morning is over.
   *
   * One-way, and called from the one doorway that can do it — see
   * `RoomScene.leaveThrough`. A second call is free.
   */
  scatter(): void {
    this.day = 'scattered';
    this.atBedside = false;
  }

  /** A night. Everybody is back round the table and Dad is back at the bed. */
  reset(): void {
    this.day = 'breakfast';
    this.atBedside = true;
  }

  /**
   * Whether this person must not be drawn where their map file put them.
   *
   * The map's people are all outdoors, so at breakfast this is true of all
   * three of them and at any other time it is only true of somebody a quest has
   * taken somewhere.
   */
  away(npcId: string): boolean {
    return this.day === 'breakfast' && FAMILY.includes(npcId);
  }

  /** Where the schedule alone would put people in this zone. See `peopleIn`. */
  guests(zone: string): Person[] {
    if (this.day !== 'breakfast' || zone !== 'house') return [];

    return FAMILY.map((id) => {
      const bedside = id === 'dad' && this.atBedside;
      const spot = TABLE[id]!;
      return {
        id,
        sheet: SHEETS[id]!,
        zone: 'house',
        x: bedside ? BEDSIDE.x : spot.x,
        y: bedside ? BEDSIDE.y : spot.y,
        facing: bedside ? ('down' as const) : spot.facing,
        lines: TABLE_LINES[id]!,
        // He is talking to her, so he stands still while he does it.
        ...(bedside ? {} : { roam: ROAM }),
      };
    });
  }
}

export const schedule = new DaySchedule();

/**
 * Everybody standing in this zone who is not in its map file: the quest's
 * people first, then the schedule's, then nobody.
 *
 * The precedence is the whole of this function. A quest guest is somebody a job
 * has physically moved, and a job is the thing she is doing right now — so
 * Morgana on the reading rug beats Morgana at the breakfast table, and Dad at
 * the bunny den beats Dad anywhere at all. Anybody the quest has not claimed
 * falls through to the schedule, which is how two of them can be finishing
 * breakfast while the third is waiting for her in a wood.
 */
export function peopleIn(zone: string): Person[] {
  const claimed = quests.guests(zone);
  return [...claimed, ...schedule.guests(zone).filter((p) => !quests.away(p.id))];
}

/**
 * Whether a person in a map file must be left out of the zone being built.
 *
 * Either half is enough: the quest has taken them somewhere, or the morning has
 * not scattered them out of the house yet.
 */
export function isAway(npcId: string): boolean {
  return quests.away(npcId) || schedule.away(npcId);
}
