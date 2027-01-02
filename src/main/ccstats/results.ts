/**
 * Waits for the results screen, medicine kits and the crystal in what ACT's
 * FFXIV plugin reads from the game. Many programs can listen to it.
 */
import fs from 'fs';
import net from 'net';
import { send } from '../window';
import {
  CrystalReader,
  dutyOf,
  handshake,
  kitTaker,
  PacketReader,
  resultsIn,
  type Packet,
} from './packets';

const PIPES = '\\\\.\\pipe\\';
const PREFIX = 'deucalion-';
const RETRY_MS = 3000;

const listen = (name: string, onEnd: () => void) => {
  const reader = new PacketReader();
  // New every time, as it needs the whole match.
  const crystal = new CrystalReader();
  let duty: number | undefined;
  const read = (packet: Packet) => {
    const kit = kitTaker(packet);
    if (kit) send('gameSeen', { kit, t: packet.time });
    const seen = crystal.add(packet);
    if (seen) send('gameSeen', seen);
    duty = dutyOf(packet) ?? duty;
    const results = resultsIn(packet);
    if (!results) return;
    send('gameSeen', { ...results, seen: Date.now(), duty });
    duty = undefined;
  };
  const pipe = net.connect(PIPES + name);
  pipe.on('connect', () => pipe.write(handshake('XIVRECORDER')));
  pipe.on('data', (data) => {
    try {
      reader.push(data).forEach(read);
    } catch (error) {
      console.warn('[CCStats] Pipe', String(error));
      pipe.destroy();
    }
  });
  // When the game or ACT closes. They can come back.
  pipe.on('error', () => pipe.destroy());
  pipe.on('close', onEnd);
};

/** One for every game that's running. */
export const watchResults = () => {
  if (process.platform !== 'win32') return;
  const open = new Set<string>();
  const look = async () => {
    const names = await fs.promises.readdir(PIPES).catch(() => []);
    for (const name of names) {
      if (!name.startsWith(PREFIX) || open.has(name)) continue;
      open.add(name);
      listen(name, () => open.delete(name));
    }
  };
  setInterval(() => void look(), RETRY_MS);
};
