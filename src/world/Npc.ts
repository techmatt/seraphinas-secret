/**
 * Somebody who lives here.
 *
 * An NPC is a Character with the same paper-doll stack as Seraphina, standing
 * where the layout put them, breathing their idle row and turning to look at her
 * when she says hello. Everything that makes them a *person* rather than a prop
 * is in this file, and it is deliberately four small things — they face you,
 * they wobble when you walk through them, they have more than one thing to say,
 * and some of them potter about.
 *
 * The pottering is the newest and the most restrained. Only somebody the day's
 * schedule has put somewhere gets it — the three of them at the breakfast table
 * — and all it does is drift a couple of tiles at a third of her walking speed,
 * with a pause at each end. See `roam`, and `state/schedule.ts` for who gets one
 * and why: three people who never move are three people standing in a heap, and
 * a heap is one green dot rather than three.
 *
 * They have no collision, on purpose. A four-year-old aiming a thumbstick will
 * pin herself against anything that stands its ground, and being stuck behind
 * her own big sister is a fail state with a friendly face on it. So she walks
 * straight through, and the wobble is what stops that reading as a ghost.
 */

import Phaser from 'phaser';
import { Character } from './Character';
import { CHARACTER_SHEETS } from './characterSheets';
import type { MapNpc } from './mapData';
import type { TileWorld } from './TileWorld';
import { TILE_SIZE, WORLD_SCALE } from '../config';

/** How close she has to be before somebody notices her walking through them. */
const CROWDED = 26 * WORLD_SCALE;

/** The wobble: how far, and how long. Small — this is a flinch, not a jump. */
const WIGGLE_Y = 7;
const WIGGLE_MS = 90;

/**
 * How fast somebody potters, in pixels a second.
 *
 * A third of her own 300, which is the number that makes this read as milling
 * about rather than as somebody with somewhere to be. It also means a two-tile
 * leg takes the best part of a second and a half, so a person she is walking
 * towards is never further away by the time she arrives.
 */
const ROAM_SPEED = 100;

/** How long somebody stands still between legs, in milliseconds. */
const ROAM_PAUSE = { min: 900, max: 2600 };

/** Near enough the target to call it arrived. */
const ROAM_SLACK = 4;

/** The sheet a map file's `sheet` string names, or Seraphina's as a fallback. */
export function sheetFor(name: string) {
  return CHARACTER_SHEETS[name] ?? CHARACTER_SHEETS.seraphina!;
}

/** Where somebody potters, and how far from it. Both in world pixels. */
interface Roam {
  home: { x: number; y: number };
  radius: number;
  target: { x: number; y: number } | null;
  /** Milliseconds still to stand still for before picking a new target. */
  waiting: number;
}

export class Npc extends Character {
  /**
   * Which line comes next. Repeated presses walk the list and wrap, which is
   * the whole of "talking to somebody" until there is a quest engine to ask
   * whose turn it is to say what.
   */
  private nextLine = 0;

  /**
   * True while she is standing in them. Held rather than timed, so the wobble
   * fires once on the way in instead of once a frame for as long as she loiters
   * — which would be a person having a fit rather than a person being bumped.
   */
  private crowded = false;

  /** Set for the length of the wobble, and the reason a roam pauses for it. */
  private wobbling = false;

  private roaming: Roam | null = null;

  constructor(
    scene: Phaser.Scene,
    readonly def: MapNpc,
  ) {
    super(scene, def.x * WORLD_SCALE, def.y * WORLD_SCALE, sheetFor(def.sheet));
    this.face(def.facing);
    // Their depth is their feet, the same as everything else in the world, so
    // she passes in front of somebody standing further up the screen and behind
    // somebody further down. Somebody pottering re-sorts as they go; see `tick`.
    this.setDepth(this.y);
  }

  get id(): string {
    return this.def.id;
  }

  /** Whether this one potters about. False for everybody in a map file. */
  get roams(): boolean {
    return this.roaming !== null;
  }

  /**
   * Give somebody a patch of floor to drift around, `radius` tiles across, or
   * take it away again with a null.
   *
   * The home is wherever they are standing when this is called, which is the
   * spot the schedule or the quest put them on — so a person who is picked up
   * and put down somewhere else takes their patch with them.
   */
  setRoam(radius: number | null): void {
    this.roaming =
      radius === null
        ? null
        : {
            home: { x: this.x, y: this.y },
            radius: radius * TILE_SIZE,
            target: null,
            waiting: 0,
          };
    if (!this.roaming) this.setMoving(false);
  }

  /** The next thing they have to say, or null for somebody with nothing. */
  say(): string | null {
    if (this.def.lines.length === 0) return null;
    const line = this.def.lines[this.nextLine % this.def.lines.length]!;
    this.nextLine++;
    return line;
  }

  /** Turn to look at a point — she has come over and said something. */
  lookAt(x: number, y: number): void {
    const dx = x - this.x;
    const dy = y - this.y;
    this.face(
      Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up',
    );
  }

  /**
   * Stand still for a while. What being spoken to does to somebody pottering.
   *
   * A balloon is anchored where the speaker was when it went up, so somebody who
   * wandered off mid-sentence would leave their own words behind. Holding them
   * for the length of the line is cheaper than making the balloon chase them,
   * and it is also what a person being talked to actually does.
   */
  hold(seconds: number): void {
    if (!this.roaming) return;
    this.roaming.target = null;
    this.roaming.waiting = Math.max(this.roaming.waiting, seconds * 1000);
    this.setMoving(false);
  }

  /**
   * One frame of pottering. Does nothing at all for anybody without a patch,
   * which is everybody in a map file.
   *
   * Three states and no more: waiting out a pause, walking to a target, or
   * needing a new one. Targets are drawn at random inside the patch and thrown
   * away unless the world says they can be stood on — a person who walked into
   * the table would be the first thing in this game that could get stuck, and
   * they have no collision to stop them.
   */
  tick(delta: number, world: TileWorld): void {
    const roam = this.roaming;
    if (!roam || this.wobbling) return;

    if (roam.waiting > 0) {
      roam.waiting -= delta;
      return;
    }

    if (!roam.target) {
      roam.target = this.somewhereToGo(world, roam);
      if (!roam.target) {
        // Nowhere to stand inside the patch this time round. Wait and ask
        // again rather than trying for ever inside one frame.
        roam.waiting = ROAM_PAUSE.min;
        return;
      }
    }

    const dx = roam.target.x - this.x;
    const dy = roam.target.y - this.y;
    const gap = Math.hypot(dx, dy);
    if (gap <= ROAM_SLACK) {
      roam.target = null;
      roam.waiting = ROAM_PAUSE.min + Math.random() * (ROAM_PAUSE.max - ROAM_PAUSE.min);
      this.setMoving(false);
      return;
    }

    const step = Math.min(gap, (ROAM_SPEED * delta) / 1000);
    this.setPosition(this.x + (dx / gap) * step, this.y + (dy / gap) * step);
    this.setDepth(this.y);
    this.face(Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    this.setMoving(true);
  }

  /** A standable point inside the patch, or null after a few honest tries. */
  private somewhereToGo(world: TileWorld, roam: Roam): { x: number; y: number } | null {
    for (let tries = 0; tries < 8; tries++) {
      const angle = Math.random() * Math.PI * 2;
      // Square-rooted so the draws are spread over the disc rather than piled
      // into the middle of it, and floored at a third of the radius so a leg is
      // always long enough to be a walk rather than a twitch.
      const away = roam.radius * (0.33 + 0.67 * Math.sqrt(Math.random()));
      const x = roam.home.x + Math.cos(angle) * away;
      const y = roam.home.y + Math.sin(angle) * away;
      if (world.canStand(x, y)) return { x, y };
    }
    return null;
  }

  /**
   * Wobble if she has just walked into them. Called once a frame with where she
   * is; does nothing at all until the frame she crosses the line, and nothing
   * again until she has left and come back.
   */
  jostle(x: number, y: number): void {
    const inside = Math.hypot(x - this.x, y - this.y) < CROWDED;
    if (inside === this.crowded) return;
    this.crowded = inside;
    if (!inside) return;

    const home = this.y;
    this.wobbling = true;
    this.scene.tweens.killTweensOf(this);
    this.scene.tweens.add({
      targets: this,
      y: home - WIGGLE_Y,
      duration: WIGGLE_MS,
      yoyo: true,
      repeat: 1,
      ease: 'Sine.easeInOut',
      // Put back by hand: a tween interrupted by her walking out and back in
      // would otherwise leave somebody standing a few pixels off the ground for
      // the rest of the zone. `wobbling` is what stops a roam writing y over the
      // top of the tween and then being snapped backwards by this line.
      onComplete: () => {
        this.setY(home);
        this.wobbling = false;
      },
    });
  }
}
