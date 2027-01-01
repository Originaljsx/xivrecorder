import type { LogLine } from './line';
import type { Credit } from './totals';
import { isPlayer } from './tracker';

const GUARD = '717E';
const GUARD_RECAST_MS = 30_000;
/** Of the last reading before the knockout. */
const MP_AGE_MS = 20_000;
/** The death line comes this long after HP hits 0. */
export const DEATH_LINE_MS = 2000;
/** And at most this long. */
const DEATH_DELAY_MS = 6000;

export type Death = {
  /** Player ID. */
  player: string;
  /** Who it counts for. */
  killer?: string | undefined;
  /** BNpcName ID, if something in the arena did it. */
  npc?: number | undefined;
  /** Epoch ms of the killing blow, or of the death line. */
  t: number;
  /** Last MP while alive. */
  mp?: number;
  /** Seconds since their last Guard, if under 30. */
  guardAgo?: number;
};

export class DeathTracker {
  private deaths: Death[] = [];

  private alive = new Map<string, { t: number; mp: number }>();

  private zeroAt = new Map<string, number>();

  /** Until they're back. */
  private down = new Set<string>();

  private guardAt = new Map<string, number>();

  constructor(
    private matchStart: number,
    private creditOf: (player: string) => Credit,
  ) {}

  private sample(id: string, [hp, maxHp, mp]: string[], t: number) {
    if (!isPlayer(id) || !hp || !Number(maxHp)) return;
    if (hp === '0') {
      if (!this.zeroAt.has(id) && !this.down.has(id)) this.zeroAt.set(id, t);
      return;
    }
    this.alive.set(id, { t, mp: Number(mp) });
    this.zeroAt.delete(id);
    this.down.delete(id);
  }

  private died(player: string, t: number) {
    const zero = this.zeroAt.get(player);
    const moment =
      zero !== undefined && t - zero < DEATH_DELAY_MS
        ? zero
        : t - DEATH_LINE_MS;
    const last = this.alive.get(player);
    const guard = moment - (this.guardAt.get(player) ?? -Infinity);
    const death: Death = { player, ...this.creditOf(player), t: moment };
    if (last && last.t <= moment && moment - last.t < MP_AGE_MS) {
      death.mp = last.mp;
    }
    if (guard >= 0 && guard < GUARD_RECAST_MS) {
      death.guardAgo = Math.round(guard / 100) / 10;
    }
    this.deaths.push(death);
    this.zeroAt.delete(player);
    this.alive.delete(player);
    this.down.add(player);
  }

  add(f: LogLine, t: number) {
    switch (f[0]) {
      case '39':
        this.sample(f[2], f.slice(4), t);
        break;
      case '37':
      case '38':
        this.sample(f[2], f.slice(5), t);
        break;
      case '21':
      case '22':
        if (!f[44]) break;
        if (f[4] === GUARD && isPlayer(f[2])) this.guardAt.set(f[2], t);
        this.sample(f[6], f.slice(24), t);
        this.sample(f[2], f.slice(34), t);
        break;
      case '25':
        if (isPlayer(f[2]) && t >= this.matchStart) this.died(f[2], t);
        break;
      default:
    }
  }

  /** Whose HP hit 0 without a death line so far, and when. */
  get waiting(): ReadonlyMap<string, number> {
    return this.zeroAt;
  }

  result() {
    return this.deaths;
  }
}
