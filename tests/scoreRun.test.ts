import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockTrainer } from '../src/ble/mock';
import { MemoryBoardStore } from '../src/boardStore';
import { Controller } from '../src/controller';
import { parOf, steadyRide, totalOf } from '../src/par';
import { bodyOf } from '../src/physics';
import { ProfileStore } from '../src/powerProfile';
import { summarizeRide } from '../src/rideSummary';
import { parseRouteText } from '../src/route';
import { boardOf, raceForm, scoreOf } from '../src/score';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';
import { measuredAbility } from '../src/ability';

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
const tokyo = route('Tokyo');
const body = bodyOf(DEFAULT_SETTINGS);
const ABILITY = { cp: 200, wprime: 15 };
const par = parOf(tokyo, ABILITY, body);
const PAR_W = Math.round(par.power);

class SteadyTrainer extends MockTrainer {
  watts = PAR_W;
  override get power(): number {
    return this.watts;
  }
}

async function rig(state: 'measured' | 'entered' | 'none' = 'measured') {
  if (state !== 'none') {
    const ability = {
      ...measuredAbility(ABILITY, Date.now()),
      measured: state === 'measured',
    };
    localStorage.setItem('trainer-app.profile', JSON.stringify({ ability, efforts: [] }));
  }
  const trainer = new SteadyTrainer();
  const profile = new ProfileStore();
  const boards = new MemoryBoardStore();
  const store = new MemoryStore();
  const c = new Controller({
    settings: { ...DEFAULT_SETTINGS },
    store,
    boards,
    profile,
    createTrainer: async () => trainer,
    createStrap: async () => {
      throw new Error('no strap');
    },
  });
  await c.connect('trainer');
  await vi.advanceTimersByTimeAsync(1100);
  return { c, trainer, profile, boards, store };
}
const run = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

function start(c: Controller) {
  c.selectRace({ kind: 'scored', course: 'builtin:tokyo', route: tokyo });
  c.endWarmup();
  c.toggleRecording();
}

async function race(c: Controller) {
  start(c);
  while (!c.routeComplete) await run(1);
  await run(2);
  return (await c.stop())!;
}

describe('scored races against the mock trainer', () => {
  it('scores 0.0 % within 0.2 % for a ride at the power of par', async () => {
    const { c } = await rig();
    const ride = await race(c);
    const res = ride.scored!.result!;
    expect(res.par).toBeCloseTo(par.seconds, 5);
    // the trainer sends whole watts: compare with the model at that power
    const model = totalOf(steadyRide(tokyo, PAR_W, body));
    expect(Math.abs(res.seconds! / model - 1)).toBeLessThan(0.002);
    expect(Math.abs(scoreOf(res.seconds!, res.par!))).toBeLessThan(0.004);
    expect(res.unofficial).toBeUndefined();
    expect(res.place).toBe(1);
    expect(ride.calibration).toBeUndefined();
    expect(summarizeRide(ride, DEFAULT_SETTINGS).route).toMatchObject({
      score: { ranked: true, place: 1 },
    });
    c.dispose();
  });

  it('gives a ranked board, both ghosts, and a form after three', async () => {
    const { c, trainer, boards } = await rig();
    await race(c);
    c.updateSettings({ ...c.settings, bestGhost: true });
    trainer.watts = PAR_W + 5;
    start(c);
    await run(40);
    const g = c.ghostNow!;
    expect(g.par).toBe(true);
    expect(g.gap).toBeLessThan(0); // under par
    expect(g.best!.gap).toBeLessThan(0); // and ahead of the earlier ride
    expect(g.best!.position).toBeGreaterThan(0);
    while (!c.routeComplete) await run(1);
    await run(2);
    const second = (await c.stop())!;
    expect(second.scored!.result).toMatchObject({ place: 1 });
    expect(boardOf(boards.entries).ranked[0]!.id).toBe(second.id);
    expect(raceForm(boards.entries)).toBeUndefined();
    await race(c);
    expect(raceForm(boards.entries)).toBeGreaterThan(0.95);
    c.dispose();
  });

  it('does not rank a ride far under par, and raises the ability', async () => {
    const { c, trainer, profile, boards } = await rig();
    trainer.watts = PAR_W + 40;
    const before = profile.profile.ability!;
    const ride = await race(c);
    expect(ride.scored!.result!.unofficial).toBe('far');
    expect(boardOf(boards.entries).ranked).toHaveLength(0);
    // a race under 5 minutes raises W′
    const after = profile.profile.ability!;
    expect(after.wprime).toBeGreaterThan(before.wprime);
    expect(after.cp).toBe(before.cp);
    // par was set by the ability at Start
    expect(ride.scored!.result!.par).toBeCloseTo(par.seconds, 5);
    c.dispose();
  });

  it('keeps power and heart rate of every second with the board entry', async () => {
    const { c, boards } = await rig();
    const ride = await race(c);
    const { power, heartRate } = boards.entries[0]!.recording!;
    // one per second of race time, and none from after the finish
    expect(Math.abs(power.length - ride.scored!.result!.seconds!)).toBeLessThanOrEqual(1.5);
    expect(heartRate).toHaveLength(power.length);
    expect(power.at(-1)).toBe(PAR_W);
    expect(heartRate.every((h) => h === null)).toBe(true); // no strap connected
    c.dispose();
  });

  it('adds the recording to a race from before it was kept, while its ride is there', async () => {
    const { c, boards, store } = await rig();
    await race(c);
    const { recording, ...old } = boards.entries[0]!;
    boards.entries = [old];
    c.dispose();
    const next = new Controller({
      settings: { ...DEFAULT_SETTINGS },
      store,
      boards,
      createTrainer: async () => new MockTrainer(),
      createStrap: async () => {
        throw new Error('no strap');
      },
    });
    await run(1);
    expect(boards.entries[0]!.recording).toEqual(recording);
    next.dispose();
  });

  it('gives an entered ability an unofficial score', async () => {
    const { c } = await rig('entered');
    const ride = await race(c);
    expect(ride.scored!.result).toMatchObject({ unofficial: 'entered', place: 1 });
    c.dispose();
  });

  it('gives the time only without an ability', async () => {
    const { c, boards } = await rig('none');
    const ride = await race(c);
    expect(ride.scored!.result!.seconds).toBeGreaterThan(0);
    expect(ride.scored!.result!.par).toBeUndefined();
    expect(boards.entries).toHaveLength(0);
    expect(c.ghostNow).toBeUndefined();
    c.dispose();
  });

  it('says why a race stopped early does not count', async () => {
    const { c, boards } = await rig();
    start(c);
    await run(30);
    const ride = (await c.stop())!;
    expect(ride.scored!.result!.why).toBeDefined();
    expect(boards.entries).toHaveLength(0);
    c.dispose();
  });
});
