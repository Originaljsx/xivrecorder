/**
 * Leaves out what players used when they were already KO'd. The log has it like
 * any other action, just without a result line (37), which some others don't
 * have either.
 */
import type { LogLine } from './line';

type Waiting = { src: string; key: string; t: number; undo: () => void };

const keyOf = (sequence: string, target: string) =>
  `${parseInt(sequence, 16)}|${target}`;

export class LandingTracker {
  private waiting: Waiting[] = [];

  /** `delay` is how long the log's KO line comes after the KO, in ms. */
  constructor(private delay: number) {}

  clear() {
    this.waiting = [];
  }

  /** `undo` is called if it turns out to do nothing. */
  add(f: LogLine, t: number, target: string, undo: () => void) {
    this.waiting = this.waiting.filter((w) => t - w.t <= this.delay);
    this.waiting.push({ src: f[2], key: keyOf(f[44], target), t, undo });
  }

  /** Line 37. */
  landed(f: LogLine) {
    const key = keyOf(f[4], f[2]);
    this.waiting = this.waiting.filter((w) => w.key !== key);
  }

  missed(f: LogLine) {
    const key = keyOf(f[4], f[2]);
    this.waiting.filter((w) => w.key === key).forEach((w) => w.undo());
    this.landed(f);
  }

  died(id: string, t: number) {
    this.waiting = this.waiting.filter((w) => {
      if (w.src !== id || t - w.t > this.delay) return true;
      w.undo();
      return false;
    });
  }
}
