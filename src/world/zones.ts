/**
 * What used to be the room table.
 *
 * There were two vector rooms and a table describing everything in them. There
 * are now two *zones* — one scrolling exterior and one scrolling house — and
 * everything in them lives in generated map data under `public/world/`, because
 * a wood is four hundred trees and nobody is typing those into a table.
 *
 * So all that is left here is the list of zones that exist and which one the
 * front door opens onto. Adding a zone is a layout in `content/world/`, a
 * `world:build`, and a name in this list. It is still never a new scene.
 *
 * `SpawnDef.facing` used to be -1 / 0 / 1, from before the character had four
 * directions drawn. It is now a plain Direction in the map data — the fold the
 * last prompt deferred — and the translation it needed has gone with it.
 */

export type ZoneId = 'outside' | 'house' | 'cave';

export const ZONE_IDS: readonly ZoneId[] = ['outside', 'house', 'cave'];

/**
 * Where the title screen opens the door onto.
 *
 * The house since 2026-08-16, and it used to be the street. Every day in this
 * game now begins the same way — she is at her bed, her father is standing
 * beside it saying good morning, and her brother and sister are getting
 * breakfast in the kitchen — and "every day" has to include the first one, or a
 * cold start is a different game from the morning after a night's sleep. See
 * `SPAWNS.start` in `content/world/house/shell.ts`, which is the bedside spot
 * this opens on, and `src/state/schedule.ts` for what the rest of the house is
 * doing while it happens.
 */
export const STARTING_ZONE: ZoneId = 'house';

export function isZoneId(id: string): id is ZoneId {
  return (ZONE_IDS as readonly string[]).includes(id);
}

/**
 * The zones with a sky over them.
 *
 * The day cycle runs everywhere — it is a clock, and a clock does not stop
 * because she went indoors — but only these have an *evening*: the tint, the
 * lamps coming on and the fireflies are all things that happen outside. Matt's
 * rule for the rest is that the house stays warm and the cave keeps its own
 * light, which is exactly the same thing as not being in this list.
 */
export const OUTDOOR_ZONES: readonly ZoneId[] = ['outside'];

export function isOutdoors(id: ZoneId): boolean {
  return OUTDOOR_ZONES.includes(id);
}
