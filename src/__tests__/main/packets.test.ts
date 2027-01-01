import {
  dutyOf,
  handshake,
  kitTaker,
  PacketReader,
  resultsIn,
} from '../../main/ccstats/packets';

const PLAYER = 0x1000_0001;

const message = (op: number, channel: number, data: Buffer) => {
  const head = Buffer.alloc(9);
  head.writeUInt32LE(9 + data.length, 0);
  head.writeUInt8(op, 4);
  head.writeUInt32LE(channel, 5);
  return Buffer.concat([head, data]);
};

const packet = (data: Buffer, source = PLAYER) => ({ source, time: 1, data });

test('asks Deucalion for received zone packets', () => {
  expect([...handshake('ab')]).toEqual([
    9, 0, 0, 0, 5, 2, 0, 0, 0, 11, 0, 0, 0, 0, 0x28, 0x23, 0, 0, 97, 98,
  ]);
});

test('puts packets that come in pieces back together', () => {
  const data = Buffer.alloc(40);
  data.writeUInt32LE(PLAYER, 0);
  data.writeBigUInt64LE(1_798_038_118_736n, 8);
  const stream = Buffer.concat([
    message(0, 9000, Buffer.from('HELLO')),
    message(3, 1, data),
    // Chat.
    message(3, 2, data),
  ]);
  const reader = new PacketReader();
  const packets = [...stream].flatMap((b) => reader.push(Buffer.from([b])));
  expect(packets).toHaveLength(1);
  expect(packets[0]).toMatchObject({ source: PLAYER, time: 1_798_038_118_736 });
  expect(packets[0].data).toHaveLength(24);
});

test('notices that it lost track', () => {
  const reader = new PacketReader();
  expect(() => reader.push(Buffer.from([3, 0, 0, 0]))).toThrow();
});

test('finds who took a medicine kit', () => {
  const taken = (source: number, category: number, amount: number) => {
    const data = Buffer.alloc(48);
    data.writeUInt16LE(category, 16);
    data.writeUInt32LE(amount, 24);
    return kitTaker(packet(data, source));
  };
  expect(taken(PLAYER, 0x5dc, 30_000)).toBe('10000001');
  expect(taken(0x4000_0001, 0x5dc, 30_000)).toBeUndefined();
  expect(taken(PLAYER, 0x604, 30_000)).toBeUndefined();
  expect(taken(PLAYER, 0x5dc, 5)).toBeUndefined();
});

test('tells ranked from casual', () => {
  const entering = (id: number) => {
    const data = Buffer.alloc(120);
    data.writeUInt16LE(1032, 18);
    data.writeUInt16LE(id, 22);
    return dutyOf(packet(data));
  };
  expect(entering(835)).toBe(835);
  expect(entering(838)).toBe(838);
  expect(entering(0)).toBeUndefined();
});

/** A results screen with ten players. */
const results = () => {
  const data = Buffer.alloc(0x368);
  data.writeUInt16LE(245, 0x10);
  data.writeUInt32LE(1000, 0x40);
  data.writeUInt32LE(437, 0x44);
  for (let i = 0; i < 10; i++) {
    const at = 0x48 + i * 0x50;
    data.writeUInt32LE(500_000 + i, at + 0x10);
    data.writeUInt16LE(73, at + 0x1c);
    data.writeUInt8(19 + i, at + 0x1e);
    data.writeUInt8(3, at + 0x1f);
    data.writeUInt8(i < 5 ? 0 : 1, at + 0x25);
    data.write(`Player ${'ABCDEFGHIJ'[i]}test`, at + 0x26);
  }
  return data;
};

test('reads the results screen, also behind a header', () => {
  const data = Buffer.concat([Buffer.alloc(16), results()]);
  const found = resultsIn(packet(data));
  expect(found).toMatchObject({ duration: 245, progress: [1000, 437] });
  expect(found?.players).toHaveLength(10);
  expect(found?.players[6]).toMatchObject({
    name: 'Player Gtest',
    job: 25,
    team: 1,
    kills: 3,
    damageDealt: 500_006,
  });
});

test('leaves out a missing player, and other packets', () => {
  const data = results();
  data.fill(0, 0x48, 0x48 + 0x50);
  expect(resultsIn(packet(data))?.players).toHaveLength(9);
  expect(resultsIn(packet(Buffer.alloc(2000)))).toBeUndefined();
  expect(resultsIn(packet(Buffer.alloc(2000, 0x41)))).toBeUndefined();
});
