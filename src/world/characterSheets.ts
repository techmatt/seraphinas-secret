/**
 * How a Cute Fantasy character sheet is laid out, as data.
 *
 * Nothing here hard-codes a frame index. A sheet is a grid, an animation is a
 * row of that grid, and a character is a stack of sheets that share the grid —
 * which is exactly the arrangement the pack ships. Every player sheet in
 * `Player/` is 576x3584 (measured off the PNGs, the read_me does not say), and
 * the NPC sheets in `Cute_Fantasy_Characters/` follow the same row convention
 * at a different frame size, so they land here as another CharacterSheet rather
 * than as another pile of numbers somewhere else.
 *
 * Two conventions come from the pack's author and are the reason this file can
 * be as short as it is:
 *
 *  - **Three directions on the sheet, four in the game.** Rows are drawn facing
 *    down, right and up. Left is right with `flipX`, never its own row.
 *  - **Paper dolls.** The body, shoes, trousers, shirt and hair are separate
 *    sheets on the same grid, drawn back to front. The layer order below is the
 *    one in the pack's own Aseprite file, so a shirt cannot end up under a
 *    torso.
 */

/** Which way she is facing in the game. */
export type Direction = 'down' | 'up' | 'left' | 'right';

/** Which way a row of the sheet is drawn. Left is absent on purpose. */
export type SheetDirection = 'down' | 'up' | 'right';

/**
 * Everything she can be doing. Grows as rows of the sheet get used.
 *
 * `chop` is the axe and `hammer` is the hammer. Two names rather than one
 * "swing", because they are drawn off different rows with different tools in her
 * hands, and because the animation key is what a test reads to say which of the
 * two actually happened.
 */
export type AnimName = 'idle' | 'walk' | 'chop' | 'hammer';

/** The row that gets mirrored when she walks left. */
export function sheetDirection(facing: Direction): SheetDirection {
  return facing === 'left' ? 'right' : facing;
}

/** The logical animation key a test reads: `walk-right`, `idle-down`. */
export function animKeyFor(name: AnimName, facing: Direction): string {
  return `${name}-${sheetDirection(facing)}`;
}

/** One row of one sheet: what it is, where it is, and how fast it runs. */
export interface AnimRow {
  name: AnimName;
  facing: SheetDirection;
  /** Row in the grid, counting from the top. */
  row: number;
  frames: number;
  frameRate: number;
  /**
   * How many times it repeats after the first pass. Absent means for ever,
   * which is what standing and walking do. A swing is `0`: it happens once and
   * she goes back to standing there.
   */
  repeat?: number;
}

/** The key an override table is written under: `chop-right`, `walk-down`. */
export type RowKey = `${AnimName}-${SheetDirection}`;

/** One sheet in the stack. `file` is a URL under `public/`. */
export interface SheetLayer {
  /** Phaser texture key. */
  key: string;
  file: string;
  /**
   * Columns in *this* sheet, when it is not laid out on the character's grid.
   *
   * The pack ships a tool as a crop rather than as a full-height paper doll: the
   * iron tools are six columns by twelve rows, being four tools' worth of three
   * directions, against the character's own nine by fifty-six. Same 64-pixel
   * frame, different grid — so the frame index has to be worked out per layer.
   */
  columns?: number;
  /**
   * Which of the character's animations this layer draws at all, and which of
   * its own rows draws each one.
   *
   * A layer with this is a *partial* one: it is hidden during anything not
   * listed. That is the whole reason the axe can be a layer rather than a
   * separate sprite — she is only ever drawn holding it during the swing,
   * because the swing is the only thing the pack drew her holding it during.
   */
  rows?: Partial<Record<RowKey, number>>;
}

export interface CharacterSheet {
  /** Prefixes this character's Phaser animation keys. */
  id: string;
  /** Frame grid, measured from the PNG. */
  frameWidth: number;
  frameHeight: number;
  columns: number;
  /** Back to front. Every layer shares the grid and the rows. */
  layers: SheetLayer[];
  anims: AnimRow[];
  /**
   * Which row of the frame the top of this character's head is on. Absent is
   * the player's own 23, which every paper-doll character shares.
   *
   * Only the grown-ups need it: a premade NPC is drawn taller in the same
   * 64-pixel frame, and anything that has to be put *above* somebody — a green
   * dot, a thought bubble, a balloon — measures from here. See `headHeight`.
   */
  headTop?: number;
  /**
   * How big this character is drawn, as a fraction of everybody else. Absent is
   * full size.
   *
   * The pack draws one child body and the game scales it, which is the only way
   * anybody built out of it is a different size from anybody else. The *product*
   * of this and WORLD_SCALE has to be a whole number, for the same reason
   * WORLD_SCALE is one — a fractional scale turns square pixels into uneven
   * ones, and a four-year-old will not know why her sister looks smudged.
   *
   * Nothing sets it today. Morgana did, at 0.75, for as long as she was the
   * little sister; see her sheet for why the canon change took the number with
   * it. Kept because "how big is this character drawn" is a real property of a
   * sheet and the next one to need it will need it measured, not reinvented.
   */
  scale?: number;
}

/** Where `npm run assets:sync` puts the pack, from the browser's point of view. */
const PLAYER = 'assets/Cute_Fantasy/Player';

/** The pack's premade grown-ups, on a grid of their own. See `DAD`. */
const NPCS = 'assets/Cute_Fantasy/NPCs (Premade)';

/**
 * The player grid: 9 columns of 64x64 across 56 rows. The character is drawn
 * about 16x18 px in the middle of each frame — the rest is room for the swings
 * of the tool animations further down the sheet.
 */
const PLAYER_GRID = { frameWidth: 64, frameHeight: 64, columns: 9 } as const;

/**
 * Rows 0-2 are idle, 3-5 are the walk cycle, both in the pack's down / right /
 * up order. Idle is a slow breath rather than a hold, so it runs at half the
 * walk's rate.
 *
 * Rows 35-37 are the axe swing, in the same order. The pack ships no frame tags
 * and its read_me is licence text, so this was measured off the PNGs: rows 6-49
 * come in triples, and the pair of triples at 35-37 and 38-40 are the only ones
 * whose hands travel from above her head to below her knees across six frames.
 * Overlaying the iron-tools sheet on each candidate settled which — the axe's
 * handle lands in her hands in every frame of 35-37, and its swoosh arc is drawn
 * to match that body. See CHOP_ROWS below for its half of the same measurement.
 *
 * Rows 38-40 are the hammer, and they are the same body again. Measured rather
 * than assumed, and the measurement is the interesting part: 37 and 40 are
 * byte-identical across all nine columns, and 35/38 and 36/39 differ by 31 and 5
 * pixels of a 36,864-pixel band. So the pack drew one swing and shipped it
 * twice, once per tool sheet, and nothing in the body could have broken the tie
 * — 38-40 is the group this game calls the hammer because that is the half of
 * the pair the axe is not already using.
 */
const STANDING_ROWS: AnimRow[] = [
  { name: 'idle', facing: 'down', row: 0, frames: 6, frameRate: 6 },
  { name: 'idle', facing: 'right', row: 1, frames: 6, frameRate: 6 },
  { name: 'idle', facing: 'up', row: 2, frames: 6, frameRate: 6 },
  { name: 'walk', facing: 'down', row: 3, frames: 6, frameRate: 10 },
  { name: 'walk', facing: 'right', row: 4, frames: 6, frameRate: 10 },
  { name: 'walk', facing: 'up', row: 5, frames: 6, frameRate: 10 },
];

const PLAYER_ROWS: AnimRow[] = [
  ...STANDING_ROWS,
  // Twelve a second: half a second of swing, which is long enough to read as a
  // wind-up and short enough that she is never waiting to be allowed to move.
  { name: 'chop', facing: 'down', row: 35, frames: 6, frameRate: 12, repeat: 0 },
  { name: 'chop', facing: 'right', row: 36, frames: 6, frameRate: 12, repeat: 0 },
  { name: 'chop', facing: 'up', row: 37, frames: 6, frameRate: 12, repeat: 0 },
  // The same six frames at the same rate: one swing, drawn twice by the pack.
  // What makes this the hammer is HAMMER_ROWS below, which is the only part of
  // the pair that is actually different.
  { name: 'hammer', facing: 'down', row: 38, frames: 6, frameRate: 12, repeat: 0 },
  { name: 'hammer', facing: 'right', row: 39, frames: 6, frameRate: 12, repeat: 0 },
  { name: 'hammer', facing: 'up', row: 40, frames: 6, frameRate: 12, repeat: 0 },
];

/**
 * The axe, on its own grid.
 *
 * `Iron_Tools.png` is six columns by twelve rows of the same 64-pixel frame:
 * four tools, three directions each, in the sheet's own order — axe, pickaxe,
 * hoe, watering can. The axe is the first three, which is the only group drawn
 * as a wide sweep with a swoosh rather than as a downward thrust into the
 * ground. Nothing else in the sheet is mapped, because nothing else is a tool
 * she has.
 */
const AXE_ROWS: Partial<Record<`${AnimName}-${SheetDirection}`, number>> = {
  'chop-down': 0,
  'chop-right': 1,
  'chop-up': 2,
};

/**
 * The hammer, on the same grid. Rows 3-5 of `Iron_Tools.png`.
 *
 * **The pack has no hammer.** `Iron_Tools.png` is axe, pickaxe, hoe and watering
 * can, and rows 3-5 are the pickaxe: a curved iron head on a short handle,
 * raised overhead facing up or down and swung in an arc facing sideways. Which
 * is the right picture for the job whatever it is called — it is the only tool
 * in the pack drawn hitting the ground rather than sweeping across it, and what
 * she does with it is crack open stones.
 *
 * So "hammer" is the fiction and the pickaxe is the art, and the two are told
 * apart nowhere in the game except this comment. Her belt icon stays the round
 * mallet (see `TOOL_ICONS`), which is the one of the ten icons that could never
 * be mistaken for the axe in the box beside it — and telling those two apart at
 * a glance is what the blue button is for.
 */
const HAMMER_ROWS: Partial<Record<`${AnimName}-${SheetDirection}`, number>> = {
  'hammer-down': 3,
  'hammer-right': 4,
  'hammer-up': 5,
};

/**
 * Seraphina: long golden hair, a pink shirt and blue trousers. The colours are
 * chosen to hold up against both floors she walks on — a dusk-purple yard and
 * a brown floorboard house — because she has to be the easiest thing on screen
 * to find.
 *
 * The hair is the blessed outfit's, and it is the same style she always had:
 * the pack draws every hair style in five colours on one grid, so gold is a
 * different file and nothing else. Brown lost her against the wood and the
 * floorboards; gold is the one colour in the palette that nothing else outdoors
 * is wearing.
 */
export const SERAPHINA: CharacterSheet = {
  id: 'seraphina',
  ...PLAYER_GRID,
  layers: [
    { key: 'seraphina-base', file: `${PLAYER}/Player_Base/Player_Base_animations.png` },
    { key: 'seraphina-shoes', file: `${PLAYER}/Feet/Shoes_1_Brown.png` },
    { key: 'seraphina-legs', file: `${PLAYER}/Legs/OG_Pants/Pants_1_Blue.png` },
    { key: 'seraphina-chest', file: `${PLAYER}/Chest/OG_Shirt/Shirt_1_Pink.png` },
    { key: 'seraphina-hands', file: `${PLAYER}/Hands/Hands_1_Bare.png` },
    { key: 'seraphina-hair', file: `${PLAYER}/Head/Hair_4/Hair_4_Blonde.png` },
    // Last, because the pack's own layer order ends `hands, tool_top` — the axe
    // is drawn in front of the girl holding it, which is what an axe swung
    // towards the camera does.
    {
      key: 'seraphina-axe',
      file: `${PLAYER}/Tools/Iron/Iron_Tools.png`,
      columns: 6,
      rows: AXE_ROWS,
    },
    // Same file, same grid, different rows. Two partial layers rather than one
    // that switches: a partial layer is drawn only during the animations it
    // lists, so the axe hides itself during a hammer swing and the hammer hides
    // itself during a chop, with nothing anywhere having to decide which.
    {
      key: 'seraphina-hammer',
      file: `${PLAYER}/Tools/Iron/Iron_Tools.png`,
      columns: 6,
      rows: HAMMER_ROWS,
    },
  ],
  anims: PLAYER_ROWS,
};

/**
 * The children, drawn off the same body.
 *
 * The pack's own NPC sheets are no help for these: `NPCs (Premade)/` is eight
 * grown-ups with jobs — a bartender, a miner, a chef — and
 * `Cute_Fantasy_Characters/` is knights, orcs, goblins and angels on a
 * different grid again. There is no child in the pack except the one the paper
 * doll makes, so a child is what the paper doll makes. Which is the arrangement
 * paying off rather than a compromise: a new child is six file paths, on the
 * grid everything already agrees on, with the walk cycle and the idle breath
 * already registered. The grown-up goes the other way — see `DAD`.
 *
 * They are given `STANDING_ROWS` and no axe. Nobody but Seraphina swings
 * anything, and a chop row mapped for somebody who cannot chop is a fact
 * written down that nothing checks.
 */
const kid = (
  id: string,
  parts: { hair: string; shirt: string; legs: string; feet: string },
  scale?: number,
): CharacterSheet => ({
  id,
  ...PLAYER_GRID,
  layers: [
    { key: `${id}-base`, file: `${PLAYER}/Player_Base/Player_Base_animations.png` },
    { key: `${id}-shoes`, file: `${PLAYER}/Feet/${parts.feet}.png` },
    { key: `${id}-legs`, file: `${PLAYER}/Legs/OG_Pants/${parts.legs}.png` },
    { key: `${id}-chest`, file: `${PLAYER}/Chest/OG_Shirt/${parts.shirt}.png` },
    { key: `${id}-hands`, file: `${PLAYER}/Hands/Hands_1_Bare.png` },
    { key: `${id}-hair`, file: `${PLAYER}/Head/${parts.hair}.png` },
  ],
  anims: STANDING_ROWS,
  ...(scale === undefined ? {} : { scale }),
});

/**
 * Sneak: next door, her age, and reading. Short tousled brown hair against her
 * long gold, and a purple shirt — the one colour nobody else in the village
 * wears, and the nearest the pack's palette comes to a wizard. His spell book
 * is a separate sprite lying open at his feet; there is no frame of anybody
 * holding a book, and a boy standing over one reads as reading.
 */
export const SNEAK: CharacterSheet = kid('sneak', {
  hair: 'Hair_2/Hair_2_Brown',
  shirt: 'Shirt_1_Purple',
  legs: 'Pants_1_Brown',
  feet: 'Shoes_1_Brown',
});

/**
 * Morgana: the BIG sister (canon changed 2026-08-16 — she was the little one).
 *
 * She was drawn at three quarters, and that had to go with the relationship: a
 * big sister drawn smaller than the four-year-old is a picture that argues with
 * every line about her. Full size is the honest answer rather than a compromise
 * — the pack has one child body, so the only two ways to say "bigger" are 1x and
 * 1.25x, and 1.25 puts her at 65x90 screen pixels against Dad's 68x88, which
 * reads as a second grown-up. What tells the two girls apart is what always did:
 * brown hair in a bun and an orange shirt, family enough to be a sister and
 * unlike enough that a four-year-old never has to look twice to tell which one
 * she is driving.
 */
export const MORGANA: CharacterSheet = kid('morgana', {
  hair: 'Hair_6/Hair_6_Brown',
  shirt: 'Shirt_1_Orange',
  legs: 'Pants_1_Brown',
  feet: 'Shoes_1_Brown',
});

/**
 * Dad: the one grown-up in the game, and the one character who is not the paper
 * doll.
 *
 * `kid()` cannot make an adult. There is a single body under every layer in
 * `Player/` and it is a child's — different hair and a different shirt is the
 * whole of what the paper doll can say, so a "dad" built out of it would be
 * Sneak in a farmer's shirt. The pack's answer is `NPCs (Premade)/`: eight
 * grown-ups with jobs, each drawn *taller and broader in the same 64-pixel
 * frame*, and — measured, because the read_me is licence text — with their feet
 * on row 40 exactly like the player's. So an adult drops in beside the children
 * with nothing to reconcile but the head, which is what `headTop` is for.
 *
 * `Farmer_Bob.png` of the eight. His landmark is a shed in the farm quarter and
 * he is the only one of them dressed for it — straw hat and blue dungarees, 17
 * by 22 pack pixels against Seraphina's 13 by 18, which is a father-sized
 * difference at a glance rather than a fact you have to be told. Lumberjack
 * Jack and Fisherman Fin are the other two men who would suit a village; both
 * are grey-haired, which reads as a grandfather.
 *
 * His grid is his own: 384x832 is six columns by thirteen rows, not the
 * player's nine by fifty-six. The pack's row convention holds — 0-2 idle and
 * 3-5 walk, each in down / right / up order — so `STANDING_ROWS` is his as
 * well, and the eight rows below them are job animations nothing asks for. He
 * does not walk today either; the walk is registered because a person who can
 * only stand still is a fact written down that nothing checks.
 */
export const DAD: CharacterSheet = {
  id: 'dad',
  frameWidth: 64,
  frameHeight: 64,
  columns: 6,
  headTop: 19,
  layers: [{ key: 'dad-base', file: `${NPCS}/Farmer_Bob.png` }],
  anims: STANDING_ROWS,
};

/**
 * Every sheet a map file may name. Map data carries the string; this is the one
 * place that turns it into layers — the same arrangement as a line id and the
 * voice manifest, so a person in the layout is authored content and never a
 * pile of file paths in `content/`.
 */
export const CHARACTER_SHEETS: Record<string, CharacterSheet> = {
  seraphina: SERAPHINA,
  sneak: SNEAK,
  morgana: MORGANA,
  dad: DAD,
};
