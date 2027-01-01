/**
 * What the game sends, as Deucalion passes it on
 * (https://github.com/ff14wed/deucalion). Messages are u32 length (itself
 * included), u8 op, u32 channel, data. Opcodes change with every patch, so
 * packets are found by what they hold.
 */
import { ARENAS, DUTIES } from 'pvp-log/data';

const HEADER = 9;
/** Longer than any game packet. Past this the stream is out of step. */
const MAX_LENGTH = 1 << 20;

const OP = { debug: 0, recv: 3, option: 5 };
const ZONE_CHANNEL = 1;
const NICKNAME_CHANNEL = 9000;
/** Received zone packets only: no chat, nothing the player sends. */
const RECV_ZONE = 1 << 1;

/** Source actor, target actor, u64 timestamp. */
const ACTORS = 16;

const message = (op: number, channel: number, data = '') => {
  const out = Buffer.alloc(HEADER + data.length);
  out.writeUInt32LE(out.length, 0);
  out.writeUInt8(op, 4);
  out.writeUInt32LE(channel, 5);
  out.write(data, HEADER, 'ascii');
  return out;
};

/** What to send after connecting. The name may only have letters, digits and _. */
export const handshake = (name: string) =>
  Buffer.concat([
    message(OP.option, RECV_ZONE),
    message(OP.debug, NICKNAME_CHANNEL, name),
  ]);

export type Packet = {
  /** Entity ID of whoever it's about. */
  source: number;
  /** Epoch ms on the server's clock, like in the log. */
  time: number;
  /** From the 16 byte IPC header on. */
  data: Buffer;
};

/** Cuts the stream into packets. Throws if it's out of step. */
export class PacketReader {
  private buffer: Buffer = Buffer.alloc(0);

  push(data: Buffer): Packet[] {
    this.buffer = Buffer.concat([this.buffer, data]);
    const packets: Packet[] = [];
    while (this.buffer.length >= 4) {
      const length = this.buffer.readUInt32LE(0);
      if (length < HEADER || length > MAX_LENGTH) {
        throw new Error('Lost track of the data');
      }
      if (this.buffer.length < length) break;
      const frame = this.buffer.subarray(0, length);
      this.buffer = this.buffer.subarray(length);
      const body = frame.subarray(HEADER);
      const isZone =
        frame.readUInt8(4) === OP.recv &&
        frame.readUInt32LE(5) === ZONE_CHANNEL;
      if (!isZone || body.length < ACTORS + 4) continue;
      packets.push({
        source: body.readUInt32LE(0),
        time: Number(body.readBigUInt64LE(8)),
        data: body.subarray(ACTORS),
      });
    }
    return packets;
  }
}

const IPC_HEADER = 16;
const KIT_TAKEN = 0x5dc;
const KIT_HEAL = 30_000;
const KIT_MAX_SIZE = 64;

/**
 * The entity ID of who took a medicine kit. It's an actor control like many
 * others.
 */
export const kitTaker = ({ source, data }: Packet) => {
  const body = data.subarray(IPC_HEADER);
  if (source >>> 24 !== 0x10) return undefined;
  if (body.length < 8 || body.length > KIT_MAX_SIZE) return undefined;
  if (body.readUInt16LE(0) !== KIT_TAKEN) return undefined;
  const heals = [4, 8, 12, 16].some(
    (at) => at + 4 <= body.length && body.readUInt32LE(at) === KIT_HEAL,
  );
  return heals ? source.toString(16).toUpperCase().padStart(8, '0') : undefined;
};

const DUTY_MAX_SIZE = 400;

const places = Object.entries(DUTIES).flatMap(([id, duty]) => {
  const arena = Object.entries(ARENAS).find(
    ([name]) => name === duty?.map,
  )?.[1];
  if (!duty || !arena) return [];
  const territory = duty.type === 'Custom' ? arena.custom : arena.territory;
  return [{ id: Number(id), territory }];
});

/**
 * ContentFinderCondition ID. The packet for entering a zone should have it next
 * to the map, so any small packet with a matching pair counts.
 */
export const dutyOf = ({ data }: Packet) => {
  if (data.length > DUTY_MAX_SIZE) return undefined;
  const values = new Set<number>();
  for (let at = 0; at + 2 <= data.length; at += 2) {
    values.add(data.readUInt16LE(at));
  }
  return places.find((p) => values.has(p.id) && values.has(p.territory))?.id;
};

/** Same layout as PvpStats' CrystallineConflictResultsPacket. */
const SIZE = 0x368;
const PLAYERS = 0x48;
const PLAYER_SIZE = 0x50;
const NAME = 0x26;
const NAME_SIZE = 42;

const nameOf = (data: Buffer) => {
  const end = data.indexOf(0);
  const text = data.toString('latin1', 0, Math.max(0, end));
  return /^[A-Z][A-Za-z'-]{1,14} [A-Z][A-Za-z'-]{1,14}$/.test(text)
    ? text
    : undefined;
};

const playerOf = (data: Buffer) => {
  const name = nameOf(data.subarray(NAME, NAME + NAME_SIZE));
  const player = {
    world: data.readUInt16LE(0x1c),
    job: data.readUInt8(0x1e),
    /** 0 is Astra. */
    team: data.readUInt8(0x25),
    /** Unranked is 0, Crystal is 7. */
    tier: data.readUInt8(0x24),
    kills: data.readUInt8(0x1f),
    deaths: data.readUInt8(0x20),
    assists: data.readUInt8(0x21),
    damageDealt: data.readUInt32LE(0x10),
    damageTaken: data.readUInt32LE(0x14),
    hpRestored: data.readUInt32LE(0x18),
    timeOnCrystal: data.readUInt16LE(0x22),
  };
  const isPlayer = player.team <= 1 && player.world && player.job >= 19;
  return name && isPlayer ? { name, ...player } : undefined;
};

const rankOf = (data: Buffer, after: 0 | 1) => ({
  tier: data.readUInt8(0x22 + after),
  riser: data.readUInt8(0x24 + after),
  stars: data.readUInt8(0x26 + after),
  credit: data.readUInt16LE(0x28 + 2 * after),
});

const decode = (data: Buffer) => {
  const duration = data.readUInt16LE(0x10);
  const result = data.readUInt8(0x3c);
  const progress: [number, number] = [
    data.readUInt32LE(0x40),
    data.readUInt32LE(0x44),
  ];
  if (!duration || duration > 1800 || result > 2) return undefined;
  if (progress.some((p) => p > 1000)) return undefined;
  const players: NonNullable<ReturnType<typeof playerOf>>[] = [];
  for (let at = PLAYERS; at + PLAYER_SIZE <= SIZE; at += PLAYER_SIZE) {
    const part = data.subarray(at, at + PLAYER_SIZE);
    if (!part.readUInt8(0x1e)) continue;
    const player = playerOf(part);
    if (!player) return undefined;
    players.push(player);
  }
  const sizes = [0, 1].map((t) => players.filter((p) => p.team === t).length);
  if (sizes.some((size) => size < 1 || size > 5)) return undefined;
  return {
    duration,
    before: rankOf(data, 0),
    after: rankOf(data, 1),
    result,
    progress,
    players,
  };
};

/** The results screen. */
export const resultsIn = ({ data }: Packet) => {
  for (let at = 0; at <= Math.min(64, data.length - SIZE); at += 4) {
    const results = decode(data.subarray(at, at + SIZE));
    if (results) return results;
  }
  return undefined;
};
