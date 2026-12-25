import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COURSES } from '../src/abilityRace';
import { MockTrainer } from '../src/ble/mock';
import { Controller, type PendingRace } from '../src/controller';
import { ProfileStore } from '../src/powerProfile';
import { parseRouteText } from '../src/route';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-23T10:00:00Z'));
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

const route = (file: string) => {
  const r = parseRouteText(readFileSync(`routes/${file}.gpx`, 'utf8'), file);
  if (!r.ok) throw new Error(r.error);
  return r.value.route;
};

class SteadyTrainer extends MockTrainer {
  watts = 200;
  override get power(): number {
    return this.watts;
  }
}

async function rig() {
  const trainer = new SteadyTrainer();
  const profile = new ProfileStore();
  const store = new MemoryStore();
  const c = new Controller({
    settings: { ...DEFAULT_SETTINGS },
    store,
    profile,
    createTrainer: async () => trainer,
    createStrap: async () => {
      throw new Error('no strap');
    },
  });
  await c.connect('trainer');
  await vi.advanceTimersByTimeAsync(1100);
  return { c, trainer, profile, store };
}
const run = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

const SHORT = { kind: 'short', course: COURSES.tokyo, file: 'Tokyo' } as const;
const LONG = { kind: 'long', course: COURSES.montreal, file: 'Montreal' } as const;

function choose(c: Controller, which: typeof SHORT | typeof LONG) {
  const race: PendingRace = { kind: which.kind, course: which.course };
  c.selectRace({ ...race, route: route(which.file) });
}

async function raceToFinish(c: Controller, which: typeof SHORT | typeof LONG) {
  choose(c, which);
  c.endWarmup();
  c.toggleRecording();
  while (!c.routeComplete) await run(1);
  return (await c.stop())!;
}

describe('the calibration races against the mock trainer', () => {
  it('warms up without recording, and only Start begins the race', async () => {
    const { c } = await rig();
    choose(c, SHORT);
    expect(c.warmingUp).toBe(true);
    c.toggleRecording(); // not during the warm-up
    c.changeGradient(1);
    expect(c.state.gradient).toBe(0);
    await run(179);
    expect(c.warmingUp).toBe(true);
    await run(2);
    expect(c.warmingUp).toBe(false);
    await run(60);
    expect(c.recorder.status).toBe('idle');
    expect(c.recorder.ride).toBeUndefined();
    c.toggleRecording();
    await run(5);
    expect(c.recorder.ride?.samples).toHaveLength(5);
    expect(c.recorder.ride?.calibration).toMatchObject({ kind: 'short' });
    c.dispose();
  });

  it('ends the warm-up on Skip', async () => {
    const { c } = await rig();
    choose(c, SHORT);
    c.skip();
    expect(c.warmingUp).toBe(false);
    expect(c.recorder.status).toBe('idle');
    c.dispose();
  });

  it('gives a measured ability after both races, and keeps it with the next ride', async () => {
    const { c, trainer, profile, store } = await rig();
    trainer.watts = 260;
    const short = await raceToFinish(c, SHORT);
    expect(short.calibration?.result).toMatchObject({ watts: 260 });
    expect(profile.threshold).toBeUndefined();
    expect(c.thresholdOffer).toBeUndefined();
    trainer.watts = 210;
    const long = await raceToFinish(c, LONG);
    expect(long.calibration?.result).toMatchObject({ watts: 210, measured: true });
    const records = await c.boards.calibrations();
    expect(records.map((r) => r.route)).toEqual([
      short.calibration!.course,
      long.calibration!.course,
    ]);
    expect(records[1]!.recording.power.at(-1)).toBe(210);
    expect(records[1]!.riderMass).toBeGreaterThan(0);
    expect(profile.state).toBe('measured');
    expect(profile.threshold).toBeGreaterThan(195);
    expect(profile.threshold).toBeLessThan(210);
    expect(store.history[0]?.calibration?.result?.now).toBe(profile.threshold);
    c.toggleRecording();
    expect(c.recorder.ride?.ability).toMatchObject({ state: 'measured', cp: profile.threshold });
    await c.deleteRide(long.id);
    expect(await c.boards.calibrations()).toHaveLength(1);
    c.dispose();
  });

  it('does not count a paused race, and says why', async () => {
    const { c, profile } = await rig();
    choose(c, SHORT);
    c.endWarmup();
    c.toggleRecording();
    await run(30);
    c.toggleRecording();
    await run(5);
    c.toggleRecording();
    while (!c.routeComplete) await run(1);
    expect(c.recorder.ride?.calibration?.result?.why).toMatch(/paused/);
    expect(profile.profile.calibration?.short).toBeUndefined();
    c.dispose();
  });

  it('says why when stopped before the end, and rides at 100 % without losing the preference', async () => {
    const { c } = await rig();
    c.difficulty = 50;
    localStorage.setItem('trainer-app.difficulty', '50');
    choose(c, SHORT);
    c.endWarmup();
    c.toggleRecording();
    expect(c.difficulty).toBe(100);
    await run(30);
    const ride = (await c.stop())!;
    expect(ride.calibration?.result?.why).toMatch(/end of the course/);
    expect(c.difficulty).toBe(50);
    c.dispose();
  });

  it('is dropped when another ride is chosen', async () => {
    const { c } = await rig();
    choose(c, SHORT);
    c.selectWorkout(undefined);
    expect(c.race).toBeUndefined();
    expect(c.warmingUp).toBe(false);
    c.dispose();
  });
});
