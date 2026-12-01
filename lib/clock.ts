export interface Clock { now(): Date }
export const systemClock: Clock = { now: () => new Date() };
export class FakeClock implements Clock {
  constructor(private t: Date = new Date("2026-01-01T10:00:00Z")) {}
  now() { return new Date(this.t); }
  set(d: Date) { this.t = new Date(d); }
  advanceMinutes(m: number) { this.t = new Date(this.t.getTime() + m * 60_000); }
}
