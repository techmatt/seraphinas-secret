import { test, expect } from '@playwright/test';
import {
  bootGame,
  framesPass,
  readHooks,
  standByProp,
  standNear,
  stepOutside,
  tap,
  waitForVoice,
  walk,
  walkAndRead,
  type Hooks,
  type Snapshot,
} from './harness';

const npc = (hooks: Snapshot, id: string) => {
  const who = hooks.npcs.find((n) => n.id === id);
  if (!who) throw new Error(`no npc ${id} in ${hooks.room}`);
  return who;
};

/**
 * The three things a person in this village is: something you can walk through,
 * something the green button is about, and somebody the balloon belongs to.
 *
 * One boot, because they are three questions about the same two children. The
 * half worth asserting hardest is the *anchor*: a balloon that always appears
 * over the player says nothing about who is talking, and which of the two people
 * on screen the words belong to is the one thing a pre-reader has to get out of
 * a conversation. So she is deliberately stood a tile clear of whoever she is
 * pressing — walking up to somebody with no collision would otherwise put her
 * inside them, where "over him" and "over her" are the same picture and the test
 * would pass whatever the code did.
 *
 * Morgana is the same machinery with a different child in it, which is why she is
 * asserted on at all: a person is data now — a sheet, a spot and a list of lines
 * — so the second one has to work without a line of code of her own.
 *
 * Everybody out here has a job to hand out now, so the *cycle* — press again,
 * get the next thing, wrap for ever — is asked of Morgana after Sneak's job has
 * been taken off the board. Which is worth the reordering on its own: taking one quest is
 * what puts the other person back to being an ordinary person, and that is the
 * whole of "one quest at a time" seen from the pavement.
 *
 * How she is *drawn* is asked first, folded in from `player.spec` (2026-08-15).
 * That was a page load of its own to hold four keys for a quarter of a second
 * each, and this is the boot that is already standing where she wakes up. It has
 * to come first, before anything below teleports her: "she idles the way the map
 * spawns her" is a claim about the spawn.
 *
 * And since 2026-08-16 the boot lands *indoors*, at breakfast, so this test also
 * carries the day's other half: her father at the bedside, the three of them
 * round the kitchen table, and the step out of the front door that scatters them
 * to the spots the rest of the test then presses. One boot, both states — the
 * same reason everything else here is one boot.
 */
test('people can be walked through, pressed, and answer over their own heads', async ({ page }) => {
  const { errors } = await bootGame(page);
  await waitForVoice(page);

  // --- the wake beat: Dad, beside her bed ------------------------------------
  const woke = await readHooks(page);
  expect(woke.room, 'a new day begins in her own bedroom').toBe('house');
  expect(woke.schedule, 'with breakfast still going on').toBe('breakfast');
  expect(
    woke.npcs.map((n) => n.id).sort(),
    'and the whole family indoors, which is the whole of what breakfast means',
  ).toEqual(['dad', 'morgana', 'sneak']);

  const bedside = npc(woke, 'dad');
  expect(
    Math.hypot(bedside.x - woke.player.x, bedside.y - woke.player.y),
    'her father is standing near enough her bed to be pressed without moving',
  ).toBeLessThanOrEqual(woke.interactRadius);
  expect(bedside.roams, 'and he stands still while he is greeting her').toBe(false);

  // He says it himself, out of his own mouth, unasked. The one line in the game
  // that speaks without a button behind it, apart from his call-in at dusk.
  await page.waitForFunction(
    () => {
      const said = (window as unknown as { __seraphina: Hooks }).__seraphina.voice.lineId;
      return said === 'dad_morning_hi' || said === 'dad_morning_breakfast';
    },
    undefined,
    { timeout: 20_000 },
  );
  const greeting = await readHooks(page);
  expect(greeting.voice.bubble.speaker, 'the balloon is his').toBe('dad');
  expect(greeting.voice.words.length, 'with words to light up').toBeGreaterThan(0);

  // --- how she is drawn, and which way she faces ----------------------------
  const spawned = await readHooks(page);

  // The art is a licensed pack that lives outside the repo and is copied in by
  // `npm run assets:sync`. A missing sheet is not an exception in Phaser — she
  // would animate away as a green square — so this is the assertion that fails
  // when the pipeline has not run.
  expect(spawned.player.artLoaded, 'every layer of her sprite loaded').toBe(true);

  // Standing still is an animation of its own, not a held frame. Facing up,
  // which is the way the bedside spawn turns her: towards the bed she has just
  // got out of and the man standing beside it.
  expect(spawned.player.anim, 'she idles the way the map spawns her').toBe('idle-up');
  expect(spawned.player.facing).toBe('up');

  const down = await walkAndRead(page, 'ArrowDown', 250);
  expect(down.player.facing, 'down turns her towards the room').toBe('down');
  expect(down.player.anim).toBe('walk-down');

  const up = await walkAndRead(page, 'ArrowUp', 250);
  expect(up.player.facing, 'up turns her away').toBe('up');
  expect(up.player.anim).toBe('walk-up');

  const right = await walkAndRead(page, 'ArrowRight', 250);
  expect(right.player.facing).toBe('right');
  expect(right.player.anim).toBe('walk-right');
  expect(right.player.flipped, 'the sheet is drawn facing right').toBe(false);

  // The pack draws down, up and right only; left is the author's stated intent
  // for a flip, so there is no `walk-left` to find. If one ever appears here,
  // something has invented an animation the art does not have.
  const left = await walkAndRead(page, 'ArrowLeft', 250);
  expect(left.player.facing, 'she is facing left').toBe('left');
  expect(left.player.anim, 'and doing it with the right-hand row').toBe('walk-right');
  expect(left.player.flipped, 'mirrored').toBe(true);

  // Letting go idles her where she stands, still facing the way she went.
  await walk(page, 'ArrowUp', 250);
  const stopped = await readHooks(page);
  expect(stopped.player.anim, 'the walk stops').toBe('idle-up');
  expect(stopped.player.facing, 'the facing does not').toBe('up');

  await walk(page, 'ArrowLeft', 250);
  const stoppedLeft = await readHooks(page);
  expect(stoppedLeft.player.anim, 'and an idle is mirrored the same way a walk is').toBe(
    'idle-right',
  );
  expect(stoppedLeft.player.flipped).toBe(true);

  // --- breakfast: he joins them, and the three of them potter ----------------
  //
  // He leaves the bedside when he has finished saying good morning. Waited on
  // rather than timed: what it takes is two spoken lines and a beat, and how long
  // a clip is belongs to the recording rather than to this test.
  await page.waitForFunction(
    () => {
      const dad = (window as unknown as { __seraphina: Hooks }).__seraphina.npcs.find(
        (n) => n.id === 'dad',
      );
      return dad?.roams === true;
    },
    undefined,
    { timeout: 30_000 },
  );

  const table = await readHooks(page);
  const at = (id: string) => npc(table, id);
  expect(
    ['dad', 'morgana', 'sneak'].every((id) => at(id).roams),
    'all three of them are milling about the kitchen, not standing to attention',
  ).toBe(true);
  // Apart, not in a heap. Three people on one tile is one green dot between
  // them, and the whole point of the arrangement is that she can find each of
  // them separately.
  for (const [a, b] of [['dad', 'morgana'], ['dad', 'sneak'], ['morgana', 'sneak']] as const) {
    expect(
      Math.hypot(at(a).x - at(b).x, at(a).y - at(b).y),
      `${a} and ${b} are standing apart`,
    ).toBeGreaterThan(table.world.tile * 1.5);
  }
  // Their breakfast lines, not their outdoor ones: what somebody says is a fact
  // about where they are standing, and Dad is not outside his shed.
  //
  // Three each since 2026-08-16, because the second press being the last one
  // made breakfast a beat with two things in it.
  expect(at('dad').lines, 'his table lines').toEqual([
    'dad_breakfast',
    'dad_breakfast_slept',
    'dad_breakfast_bigday',
  ]);
  expect(at('morgana').lines, 'hers').toEqual([
    'morgana_early',
    'morgana_breakfast',
    'morgana_breakfast_outside',
  ]);
  expect(at('sneak').lines, 'his').toEqual([
    'sneak_allnight',
    'sneak_hideout',
    'sneak_breakfast_wizard',
  ]);

  // --- and nobody is asking her to do anything yet ---------------------------
  //
  // The morning is quests-free (Matt, 2026-08-16). Three thought bubbles round
  // one table turned the only beat in the day that is about her family into a
  // queue of errands; the jobs begin when she first goes outside, which is the
  // assertion further down. The list and the count are both asked because they
  // are different failures: `offers` is what the game would say if pressed, and
  // `markers` is what is actually hanging over their heads.
  expect(table.quest.offers, 'nobody has anything to ask over breakfast').toEqual([]);
  expect(table.quest.markers, 'so there is not a cloud in the kitchen').toBe(0);

  // Somebody who potters still answers, and the balloon still lands on them —
  // which is the one thing a moving speaker could break. Asked of Dad rather
  // than of either of the other two, because both of theirs are pressed further
  // down and an offer counter only ever goes forwards.
  await standNear(page, 'dad', { y: 80 });
  await tap(page, 'KeyZ');
  const overBreakfast = await readHooks(page);
  expect(overBreakfast.voice.bubble.speaker, 'his balloon, over him').toBe('dad');
  expect(overBreakfast.voice.words.length, 'with words to light up').toBeGreaterThan(0);
  // And what comes out is his breakfast chatter rather than a job. This is the
  // other half of the offers claim above and the sharper one: `offers` says the
  // clouds are down, and this says the green button agrees with them — without
  // the gate, the first press on Dad at the table is the bunny rescue's opening
  // line and the second one starts it.
  expect(overBreakfast.voice.lineId, 'the first thing he says at the table').toBe('dad_breakfast');

  // And he stands still for the length of it, which is the half that could
  // break: the balloon is anchored where the speaker was when it went up, so
  // somebody who wandered off mid-sentence would leave his own words behind. The
  // balloon's own position is not the thing to measure — it is clamped to the
  // camera's view and the kitchen is against the west edge of the house — so
  // this asks him instead. See `Npc.hold`.
  await framesPass(page, 20, 1400);
  const held = await readHooks(page);
  expect(
    Math.hypot(
      npc(held, 'dad').x - npc(overBreakfast, 'dad').x,
      npc(held, 'dad').y - npc(overBreakfast, 'dad').y,
    ),
    'he stands still while he is talking to her',
  ).toBeLessThan(4);

  // --- and pressing again walks his list, in order, for ever -----------------
  //
  // The cycle is `Npc.say` and always was; what 2026-08-16 changed is that
  // there is now more than one thing at the far end of it. Asked of the wrap as
  // well as of the order, because "three lines then silence" and "three lines
  // then round again" are the same test up to the fourth press.
  //
  // Pressed until the line actually changes rather than exactly once: a press
  // that lands inside a frame the page skipped is gone, and asking again only
  // ever asks again. Which is safe here precisely because the three are
  // distinct — a repeat reading means the press did not land.
  const nextFromDad = async (was: string | null) => {
    for (let press = 0; press < 5; press++) {
      // He potters between sentences and two tiles of roam is wider than the
      // green button's reach, so she is put back beside him before each press
      // rather than once at the top.
      await standNear(page, 'dad', { y: 80 });
      await tap(page, 'KeyZ');
      const now = (await readHooks(page)).voice.lineId;
      if (now !== was) return now;
    }
    throw new Error(`he said nothing new after ${was}`);
  };
  const second = await nextFromDad('dad_breakfast');
  const third = await nextFromDad(second);
  const wrapped = await nextFromDad(third);
  expect([second, third, wrapped], 'his three, in order, and then round again').toEqual([
    'dad_breakfast_slept',
    'dad_breakfast_bigday',
    'dad_breakfast',
  ]);

  // --- and her bed will not take her back to bed -----------------------------
  //
  // Sleep is gated on having been outside at least once today (Matt,
  // 2026-08-16), so over breakfast the bed is an ordinary talking prop: it says
  // its line, sparkles, and the second press says it again. The two presses are
  // deliberately back to back, which is the pattern that *does* end the day
  // once she has been out — see `quest.spec`.
  await standByProp(page, 'bed');
  await tap(page, 'KeyZ');
  await page.waitForFunction(
    () => (window as unknown as { __seraphina: Hooks }).__seraphina.voice.lineId === 'seraphina_bed',
    undefined,
    { timeout: 20_000 },
  );
  await tap(page, 'KeyZ');
  await framesPass(page, 6, 600);
  const leaned = await readHooks(page);
  expect(leaned.sleeps, 'the morning cannot be ended by leaning on the mattress').toBe(0);
  expect(leaned.voice.lineId, 'it just says its line again').toBe('seraphina_bed');

  // --- and out into the village ----------------------------------------------
  expect(await stepOutside(page), 'out the front door').toBe('outside');
  const street = await readHooks(page);
  expect(street.schedule, 'which is what ends the morning').toBe('scattered');
  expect(
    street.npcs.map((n) => n.id).sort(),
    'and puts all three of them at their own posts',
  ).toEqual(['dad', 'morgana', 'sneak']);
  expect(
    street.npcs.some((n) => n.roams),
    'nobody potters once they are where they belong',
  ).toBe(false);

  // No collision is deliberate: a four-year-old aiming a thumbstick pins herself
  // on anything that stands its ground, and being stuck behind her own sister is
  // a fail state with a friendly face on it.
  const start = street;
  const morgana = npc(start, 'morgana');
  const { tile, cols, blocked } = start.world;
  expect(
    blocked[Math.floor(morgana.y / tile) * cols + Math.floor(morgana.x / tile)],
    'the tile she is standing in is not solid — a person is not a wall',
  ).toBe('0');

  await page.evaluate(
    ([x, y]) => (window as unknown as { __seraphina: Hooks }).__seraphina.teleport(x!, y!),
    [morgana.x, morgana.y],
  );
  await framesPass(page, 4, 200);
  const inside = await readHooks(page);
  expect(
    Math.hypot(inside.player.x - morgana.x, inside.player.y - morgana.y),
    'she ends up where her sister is, not shoved out of the way',
  ).toBeLessThan(tile);

  // A tile below her, out in the street: near enough for the dot, far enough
  // that the balloon has two different places it could be.
  await standNear(page, 'morgana', { y: 72 });
  expect((await readHooks(page)).promptDot, 'a person asks to be pressed').toBe(true);

  await tap(page, 'KeyZ');
  const her = await readHooks(page);
  // Her own job, not her own chatter: she has a cloud over her head too, and the
  // first thing a person with one says is what they want. Her lines come back
  // below, once somebody else's job has been taken.
  expect(her.voice.lineId, 'the first line of the job she is offering').toBe('morgana_story_offer');
  expect(her.voice.bubble.speaker, 'her balloon, over her').toBe('morgana');
  expect(Math.abs(her.voice.bubble.x - morgana.x)).toBeLessThan(40);

  // And the boy with the other job, whose first line is his offer.
  await standNear(page, 'sneak', { y: 72 });
  const before = await readHooks(page);
  const him = npc(before, 'sneak');
  expect(before.promptDot, 'he asks to be pressed the way a chest does').toBe(true);
  expect(
    Math.abs(before.player.y - him.y),
    'and she is standing clear of him, not inside him',
  ).toBeGreaterThan(40);

  await tap(page, 'KeyZ');

  const talking = await readHooks(page);
  expect(talking.voice.lineId, 'he says the first line of the job he is offering').toBe(
    'sneak_quest_offer',
  );
  expect(talking.voice.words.length, 'with words to light up').toBeGreaterThan(0);
  expect(talking.voice.bubble.visible, 'and a balloon to put them in').toBe(true);
  expect(talking.voice.bubble.speaker, 'which is his').toBe('sneak');

  // The claim, in pixels: the balloon is over him and not over her. Both
  // distances are measured because "near Sneak" on its own would also be true
  // of a balloon nailed to the middle of the screen.
  const toHer = Math.hypot(
    talking.voice.bubble.x - talking.player.x,
    talking.voice.bubble.y - talking.player.y,
  );
  expect(Math.abs(talking.voice.bubble.x - him.x), 'the balloon sits over the speaker').toBeLessThan(
    40,
  );
  expect(talking.voice.bubble.y, 'above his head, not through it').toBeLessThan(him.y);
  expect(
    Math.hypot(talking.voice.bubble.x - him.x, talking.voice.bubble.y - him.y),
    'and nearer him than her, which is the whole of the anchor',
  ).toBeLessThan(toHer);

  // He turns to look at whoever is talking to him.
  expect(npc(talking, 'sneak').facing, 'and he turns to face her').toBe('down');

  // Take his job, which takes hers off the board — one quest at a time, and the
  // person left over goes back to being a person.
  for (let press = 0; press < 6; press++) {
    if ((await readHooks(page)).quest.id) break;
    await tap(page, 'KeyZ');
  }
  const busy = await readHooks(page);
  expect(busy.quest.id, 'his job is hers now').toBe('faerie');
  expect(busy.quest.offers, 'so neither of them is offering anything').toEqual([]);

  // Pressing green at Morgana is the next thing she has to say, and it wraps for
  // ever: there is no end to a conversation and nothing in one to get wrong.
  await standNear(page, 'morgana', { y: 72 });
  await tap(page, 'KeyZ');
  expect((await readHooks(page)).voice.lineId, 'her own first line, at last').toBe(morgana.lines[0]);
  await tap(page, 'KeyZ');
  expect((await readHooks(page)).voice.lineId, 'pressing again says her second').toBe(
    morgana.lines[1],
  );
  expect(morgana.lines[1], 'which is a different line').not.toBe(morgana.lines[0]);
  await tap(page, 'KeyZ');
  expect((await readHooks(page)).voice.lineId, 'and then it wraps').toBe(morgana.lines[0]);

  expect(errors, 'no uncaught page errors').toEqual([]);
});
