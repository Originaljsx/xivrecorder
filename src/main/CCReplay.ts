/**
 * Builds a replay of a CC match from the IINACT log: positions, HP/MP, targets,
 * actions, casts, statuses and knockouts.
 * Most log lines have a position, which gives 4-5 samples a second per player.
 * Cached on disk per match.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { app } from 'electron';
import ConfigService from '../config/ConfigService';
import { CCReplay, CCReplayActor, CCReplayEvent } from './types';
import { LogFile, listLogFiles, scanLog } from './IinactLog';

export type CCReplayRequest = { id: string; start: number; end: number };

const VERSION = 11;
/** Statuses to keep the stacks of: Relentless Shrapnel and Celestial River. */
const STACKING = [3053, 3105];
/** The log's clock can be off, and zone-in is ~35s before the start. */
const LEAD_MS = 100_000;
const TAIL_MS = 45_000;
/** A zone change this long after the start ends the match. */
const ZONE_GRACE_MS = 30_000;
/** IINACT may still be writing newer matches to the log. */
const SETTLE_MS = 2 * 60_000;
const CRYSTAL_NAME = 'Tactical Crystal';
const NO_TARGET = new Set(['', '0', 'E0000000']);

const LINE_TYPES = new Set([
  '01',
  '03',
  '04',
  '20',
  '21',
  '22',
  '23',
  '24',
  '25',
  '26',
  '29',
  '30',
  '33',
  '37',
  '38',
  '39',
  '261',
  '264',
  '270',
  '271',
]);

/** Has no position in the log. It's always under the ninja. */
const DOTON = 29514;
/**
 * Mesotes (cast and move), Advent of Chocobastion, Summon Seraph, Bishop,
 * Salted Earth, Doton. Then the summoner's Bahamut and Phoenix.
 */
const GROUND_CIRCLES = new Set([
  29266,
  29267,
  39215,
  29237,
  29412,
  29094,
  DOTON,
  29673,
  29678,
]);

const isPlayerId = (id: string | undefined) =>
  Boolean(id && id.length === 8 && id.startsWith('10'));

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * [amount, 1 damage | 2 heal]. Effects are flags/value pairs, and large values
 * are byte-scrambled.
 */
export const decodeEffect = (f: string[], at = 8): [number, number] => {
  let amount = 0;
  let kind = 0;
  for (let i = at; i < at + 16; i += 2) {
    const flags = f[i];
    if (!flags || flags === '0') continue;
    const type = parseInt(flags, 16) & 0xff;
    const isDamage = type === 3 || type === 5 || type === 6;
    if (!isDamage && type !== 4) continue;
    const v = (f[i + 1] ?? '').padStart(8, '0');
    let n: number;
    if (v[4] === '4') {
      const a = parseInt(v.slice(0, 2), 16);
      const b = parseInt(v.slice(2, 4), 16);
      const d = parseInt(v.slice(6, 8), 16);
      n = (d << 16) | (a << 8) | ((b - d) & 0xff);
    } else {
      n = parseInt(v.slice(0, 4), 16);
    }
    if (!Number.isFinite(n)) continue;
    // Damage wins if an action does both.
    if (kind === 0 || (isDamage && kind === 2)) {
      amount = n;
      kind = isDamage ? 1 : 2;
    }
  }
  return [amount, kind];
};

type Live = {
  actor: CCReplayActor;
  index: number;
  x?: number;
  y?: number;
  z: number;
  h: number;
  hp?: number;
  maxHp?: number;
  mp: number;
  target: number;
  targetId?: string;
};

export class ReplayBuilder {
  private live = new Map<string, Live>();

  private events: CCReplayEvent[] = [];

  private t0 = NaN;

  private last = 0;

  private zone = 0;

  private zoneName = '';

  private start?: number;

  private end?: number;

  private done = false;

  /** AoEs are logged as one line per target. Merge them. */
  private openAoe = new Map<string, Extract<CCReplayEvent, { k: 'a' }>>();

  constructor(private matchStart: number) {}

  get finished() {
    return this.done;
  }

  private reset() {
    this.live.clear();
    this.events = [];
    this.openAoe.clear();
    this.t0 = NaN;
    this.last = 0;
    this.start = undefined;
    this.end = undefined;
  }

  private rel(t: number) {
    if (Number.isNaN(this.t0)) this.t0 = t;
    const r = Math.max(0, Math.round(t - this.t0));
    if (r > this.last) this.last = r;
    return r;
  }

  private get(id: string | undefined, name?: string): Live | undefined {
    if (!id) return undefined;
    const known = this.live.get(id);
    if (known) {
      if (name && !known.actor.name) known.actor.name = name;
      return known;
    }
    const crystal = name === CRYSTAL_NAME;
    if (!isPlayerId(id) && !crystal) return undefined;
    const l: Live = {
      actor: {
        id,
        name: name ?? '',
        kind: crystal ? 'crystal' : 'player',
        pos: [],
        vit: [],
        tgt: [],
      },
      index: this.live.size,
      z: 0,
      h: 0,
      mp: 0,
      target: -1,
    };
    this.live.set(id, l);
    return l;
  }

  private idx(id: string | undefined) {
    return (id ? this.live.get(id)?.index : undefined) ?? -1;
  }

  private pos(l: Live, t: number, x: string, y: string, z: string, h: string) {
    if (x === '' || y === '' || x === undefined || y === undefined) return;
    const nx = r2(Number(x));
    const ny = r2(Number(y));
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
    const nz = z !== '' && z !== undefined ? r2(Number(z)) : l.z;
    const nh = h !== '' && h !== undefined ? r2(Number(h)) : l.h;
    this.setPos(l, t, nx, ny, nz, nh);
  }

  private setPos(
    l: Live,
    t: number,
    x: number,
    y: number,
    z: number,
    h: number,
  ) {
    if (l.x === x && l.y === y && l.z === z && l.h === h) return;
    Object.assign(l, { x, y, z, h });
    const p = l.actor.pos;
    const rt = this.rel(t);
    if (p.length >= 5 && p[p.length - 5] === rt) p.length -= 5;
    p.push(rt, x, y, z, h);
  }

  private vit(l: Live, t: number, hp: string, maxHp: string, mp: string) {
    if (l.actor.kind !== 'player') return;
    if (hp === '' || hp === undefined) return;
    const nhp = Number(hp);
    const nmax = maxHp ? Number(maxHp) : (l.maxHp ?? 0);
    const nmp = mp !== '' && mp !== undefined ? Number(mp) : l.mp;
    if (!Number.isFinite(nhp) || !nmax) return;
    if (l.hp === nhp && l.maxHp === nmax && l.mp === nmp) return;
    Object.assign(l, { hp: nhp, maxHp: nmax, mp: nmp });
    const v = l.actor.vit;
    const rt = this.rel(t);
    if (v.length >= 4 && v[v.length - 4] === rt) v.length -= 4;
    v.push(rt, nhp, nmax, nmp);
  }

  /** Only on lines 37 and 38. */
  private shield(l: Live, t: number, percent: string) {
    if (l.actor.kind !== 'player' || !percent) return;
    const n = Number(percent);
    if (!Number.isFinite(n)) return;
    l.actor.shield ??= [];
    const s = l.actor.shield;
    if ((s.length ? s[s.length - 1] : 0) === n) return;
    s.push(this.rel(t), n);
  }

  private memory(f: string[], t: number) {
    if (f[2] === 'Remove') return;
    const fields: Record<string, string> = {};
    for (let i = 4; i + 1 < f.length; i += 2) fields[f[i]] = f[i + 1];
    const l = this.get(f[3], fields.Name);
    if (!l) return;
    if (fields.Job !== undefined && l.actor.job === undefined) {
      const job = Number(fields.Job);
      if (job > 0) l.actor.job = job;
    }
    if (
      'PosX' in fields ||
      'PosY' in fields ||
      'PosZ' in fields ||
      'Heading' in fields
    ) {
      const x = 'PosX' in fields ? r2(Number(fields.PosX)) : l.x;
      const y = 'PosY' in fields ? r2(Number(fields.PosY)) : l.y;
      // "Add" leaves out fields that are 0.
      const fx = x ?? (f[2] === 'Add' ? 0 : undefined);
      const fy = y ?? (f[2] === 'Add' ? 0 : undefined);
      if (fx !== undefined && fy !== undefined) {
        this.setPos(
          l,
          t,
          fx,
          fy,
          'PosZ' in fields ? r2(Number(fields.PosZ)) : l.z,
          'Heading' in fields ? r2(Number(fields.Heading)) : l.h,
        );
      }
    }
    if (fields.CurrentMP !== undefined && l.hp !== undefined) {
      this.vit(l, t, String(l.hp), String(l.maxHp), fields.CurrentMP);
    }
    const target = fields.PCTargetID ?? fields.NPCTargetID;
    if (target !== undefined && l.actor.kind === 'player') {
      const id = NO_TARGET.has(target) ? undefined : target;
      if (id !== l.targetId) {
        l.targetId = id;
        // Resolved in build(), since the target may not have been seen yet.
        l.actor.tgt.push(this.rel(t), -1);
        this.pendingTargets.push([l.actor.tgt, l.actor.tgt.length - 1, id]);
      }
    }
  }

  private pendingTargets: [number[], number, string | undefined][] = [];

  add(f: string[], t: number) {
    if (this.done) return;
    switch (f[0]) {
      case '01':
        if (t <= this.matchStart + ZONE_GRACE_MS) {
          this.reset();
          this.pendingTargets = [];
          this.zone = parseInt(f[2], 16) || 0;
          this.zoneName = f[3] ?? '';
        } else {
          this.done = true;
        }
        break;
      case '03': {
        const l = this.get(f[2], f[3]);
        if (!l) break;
        // Back after a disconnect.
        if (l.actor.away && l.actor.away.length % 2) {
          l.actor.away.push(this.rel(t));
        }
        const job = parseInt(f[4], 16);
        if (job > 0) l.actor.job = job;
        this.pos(l, t, f[17], f[18], f[19], f[20]);
        this.vit(l, t, f[11], f[12], f[13]);
        break;
      }
      case '04': {
        const l = this.live.get(f[2]);
        // Everyone leaves once it's over.
        if (l?.actor.kind !== 'player' || this.end !== undefined) break;
        l.actor.away ??= [];
        if (l.actor.away.length % 2 === 0) l.actor.away.push(this.rel(t));
        break;
      }
      case '20': {
        const l = this.get(f[2], f[3]);
        if (!l) break;
        this.pos(l, t, f[9], f[10], f[11], f[12]);
        this.events.push({
          t: this.rel(t),
          k: 'c',
          s: l.index,
          id: parseInt(f[4], 16) || 0,
          n: f[5] ?? '',
          g: this.idx(f[6]),
          d: Number(f[8]) || 0,
        });
        break;
      }
      case '21':
      case '22': {
        if (f.length < 46) break;
        const src = this.get(f[2], f[3]);
        const tgt = this.get(f[6], f[7]);
        if (src) {
          this.pos(src, t, f[40], f[41], f[42], f[43]);
          this.vit(src, t, f[34], f[35], f[36]);
        }
        if (tgt && tgt !== src) {
          this.pos(tgt, t, f[30], f[31], f[32], f[33]);
          this.vit(tgt, t, f[24], f[25], f[26]);
        }
        if (!src && !tgt) break;
        if (src?.actor.kind === 'crystal') break;
        const key = `${f[2]}:${f[44]}`;
        let ev = this.openAoe.get(key);
        if (!ev) {
          ev = {
            t: this.rel(t),
            k: 'a',
            s: src?.index ?? -1,
            id: parseInt(f[4], 16) || 0,
            n: f[5] ?? '',
            g: [],
            // The rotation is only sent with the use. The hits come later.
            ...(f[53] && f[53] !== '0000' && { u: true }),
          };
          this.events.push(ev);
          if (this.openAoe.size > 64) this.openAoe.clear();
          this.openAoe.set(key, ev);
        }
        if (tgt) {
          const [amount, kind] = decodeEffect(f);
          if (tgt !== src || kind !== 0) ev.g.push([tgt.index, amount, kind]);
        }
        break;
      }
      case '23': {
        const l = this.live.get(f[2]);
        if (l) this.events.push({ t: this.rel(t), k: 'x', s: l.index });
        break;
      }
      case '24': {
        const l = this.get(f[2], f[3]);
        if (!l) break;
        this.pos(l, t, f[13], f[14], f[15], f[16]);
        this.vit(l, t, f[7], f[8], f[9]);
        break;
      }
      case '25': {
        const l = this.get(f[2], f[3]);
        if (!l || l.actor.kind !== 'player') break;
        this.events.push({
          t: this.rel(t),
          k: 'd',
          s: l.index,
          g: this.idx(f[4]),
        });
        break;
      }
      case '26': {
        const l = this.get(f[7], f[8]);
        if (!l || l.actor.kind !== 'player') break;
        const id = parseInt(f[2], 16) || 0;
        this.events.push({
          t: this.rel(t),
          k: 's',
          s: l.index,
          id,
          n: f[3] ?? '',
          g: this.idx(f[5]),
          d: Number(f[4]) || 0,
          ...(STACKING.includes(id) && { c: parseInt(f[9], 16) || 1 }),
        });
        break;
      }
      case '29': {
        // The name can be the previous player's, so only use the ID.
        const l = this.live.get(f[6]);
        const id = Number(f[3]);
        if (l?.actor.kind !== 'player' || !Number.isInteger(id)) break;
        this.events.push({
          t: this.rel(t),
          k: 'm',
          s: l.index,
          id,
          on: f[2] === 'Add',
        });
        break;
      }
      case '30': {
        const l = this.live.get(f[7]);
        if (!l || l.actor.kind !== 'player') break;
        this.events.push({
          t: this.rel(t),
          k: 'r',
          s: l.index,
          id: parseInt(f[2], 16) || 0,
        });
        break;
      }
      case '33':
        if (f[3] === '40000001') this.start = this.rel(t);
        else if (f[3] === '40000002') this.end = this.rel(t);
        break;
      case '37':
      case '38': {
        const l = this.get(f[2], f[3]);
        if (!l) break;
        this.pos(l, t, f[11], f[12], f[13], f[14]);
        this.vit(l, t, f[5], f[6], f[7]);
        this.shield(l, t, f[9]);
        break;
      }
      case '39': {
        const l = this.get(f[2], f[3]);
        if (!l) break;
        this.pos(l, t, f[10], f[11], f[12], f[13]);
        this.vit(l, t, f[4], f[5], f[6]);
        break;
      }
      case '261':
        this.memory(f, t);
        break;
      case '264': {
        // Target position. The second flag says if there is one.
        const id = parseInt(f[3], 16);
        const l = this.live.get(f[2]);
        if (!l || !GROUND_CIRCLES.has(id)) break;
        const placed = f[5] === '1' && f[6];
        if (!placed && id !== DOTON) break;
        const x = placed ? r2(Number(f[6])) : l.x;
        const y = placed ? r2(Number(f[7])) : l.y;
        if (x === undefined || y === undefined) break;
        if (!Number.isFinite(x) || !Number.isFinite(y)) break;
        this.events.push({ t: this.rel(t), k: 'p', s: l.index, id, x, y });
        break;
      }
      case '270':
      case '271': {
        const l = this.live.get(f[2]);
        if (l) this.pos(l, t, f[6], f[7], f[8], f[3]);
        break;
      }
      default:
    }
  }

  /** Null if there was no match. */
  build(): CCReplay | null {
    this.pendingTargets.forEach(([arr, i, id]) => {
      // eslint-disable-next-line no-param-reassign
      arr[i] = this.idx(id);
    });
    const all = [...this.live.values()];
    // Drop players who never moved or fought, e.g. seen in the city before
    // queueing.
    const keep = all.filter(
      (l) =>
        l.actor.pos.length >= 5 &&
        (l.actor.kind === 'crystal' || l.actor.vit.length > 0),
    );
    if (keep.filter((l) => l.actor.kind === 'player').length === 0) return null;

    const remap = new Map<number, number>();
    keep.forEach((l, i) => remap.set(l.index, i));
    const m = (i: number) => remap.get(i) ?? -1;
    keep.forEach((l) => {
      const { tgt } = l.actor;
      for (let i = 1; i < tgt.length; i += 2) tgt[i] = m(tgt[i]);
    });
    const events: CCReplayEvent[] = [];
    this.events.forEach((e) => {
      const s = m(e.s);
      if (e.k === 'a') {
        const g = e.g
          .map(([i, n, kind]) => [m(i), n, kind])
          .filter(([i]) => i >= 0);
        if (s < 0 && g.length === 0) return;
        events.push({ ...e, s, g });
      } else if (s >= 0) {
        events.push('g' in e ? { ...e, s, g: m(e.g) } : { ...e, s });
      }
    });
    return {
      v: VERSION,
      zone: this.zone,
      zoneName: this.zoneName,
      t0: this.t0,
      length: this.last,
      start: this.start,
      end: this.end,
      actors: keep.map((l) => l.actor),
      events,
    };
  }
}

export default class CCReplays {
  private static instance: CCReplays;

  private queue: Promise<unknown> = Promise.resolve();

  static getInstance() {
    if (!CCReplays.instance) CCReplays.instance = new CCReplays();
    return CCReplays.instance;
  }

  private static cacheFile(id: string) {
    const safe = id.replace(/[^A-Za-z0-9_-]/g, '_');
    return path.join(app.getPath('userData'), 'cc-replays', `${safe}.json.gz`);
  }

  private static async read(files: LogFile[], req: CCReplayRequest) {
    const from = req.start - LEAD_MS;
    const to = req.end + TAIL_MS;
    const covering = files.filter((f) => f.start <= to && f.end >= from);
    if (covering.length === 0) return null;
    const builder = new ReplayBuilder(req.start);
    for (const lf of covering) {
      if (builder.finished) break;
      // eslint-disable-next-line no-await-in-loop
      await scanLog(lf.file, from, to, LINE_TYPES, (f, t) => builder.add(f, t));
    }
    return builder.build();
  }

  /** Null if no log covers the match. */
  public get(req: CCReplayRequest): Promise<CCReplay | null> {
    const run = async (): Promise<CCReplay | null> => {
      const dir = ConfigService.getInstance().get<string>('iinactLogPath');
      const file = CCReplays.cacheFile(req.id);
      // Older version. Still used if the log is gone.
      let old: CCReplay | null = null;
      try {
        const packed = new Uint8Array(await fs.promises.readFile(file));
        const raw = JSON.parse(
          zlib.gunzipSync(packed).toString('utf-8'),
        ) as CCReplay;
        if (raw.v === VERSION) return raw;
        old = raw;
      } catch {
        /* not cached */
      }
      if (!dir || !fs.existsSync(dir)) return old;

      const started = Date.now();
      const replay = await CCReplays.read(await listLogFiles(dir), req);
      console.info(
        `[CCReplay] Read ${req.id} from IINACT logs in ${Date.now() - started} ms`,
      );
      if (replay && Date.now() - req.end > SETTLE_MS) {
        try {
          await fs.promises.mkdir(path.dirname(file), { recursive: true });
          await fs.promises.writeFile(
            file,
            new Uint8Array(zlib.gzipSync(JSON.stringify(replay))),
          );
        } catch (e) {
          console.warn('[CCReplay] Failed to cache replay:', String(e));
        }
      }
      return replay ?? old;
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }
}
