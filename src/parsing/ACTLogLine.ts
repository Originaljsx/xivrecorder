/**
 * An IINACT network log line: type|timestamp|field1|field2|...|hash e.g.
 * 01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|595002a1bfbea018
 */
export default class ACTLogLine {
  private fields: string[];

  /** In decimal, e.g. 1 for ChangeZone. */
  public readonly type: number;

  public readonly timestamp: Date;

  constructor(public readonly raw: string) {
    this.fields = raw.split('|');
    this.type = parseInt(this.fields[0], 10);
    this.timestamp = new Date(this.fields[1]);
  }

  /** Index 0 is the first field after the timestamp. */
  field(index: number): string {
    return this.fields[index + 2] ?? '';
  }

  fieldHex(index: number): number {
    return parseInt(this.field(index), 16) || 0;
  }

  fieldInt(index: number): number {
    return parseInt(this.field(index), 10) || 0;
  }

  fieldFloat(index: number): number {
    return parseFloat(this.field(index)) || 0;
  }

  /** Without type, timestamp and hash. */
  get dataFieldCount(): number {
    return Math.max(0, this.fields.length - 3);
  }

  toString(): string {
    return this.raw;
  }
}
