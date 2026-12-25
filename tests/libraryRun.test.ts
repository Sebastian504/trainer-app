import { Decoder, Stream } from '@garmin/fitsdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockTrainer } from '../src/ble/mock';
import { Controller } from '../src/controller';
import { buildFit } from '../src/fit';
import { ProfileStore, prefillValues } from '../src/powerProfile';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';
import { parseWorkout, resolveWorkout, type ParamValues } from '../src/workout';
import { BUILT_INS } from '../src/workoutLibrary';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

function resolved(json: unknown, values: ParamValues = {}) {
  const d = parseWorkout(json);
  if (!d.ok) throw new Error(d.error);
  const r = resolveWorkout(d.value, values);
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

async function rig(
  opts: { store?: MemoryStore; profile?: ProfileStore; trainer?: MockTrainer } = {},
) {
  const trainer = opts.trainer ?? new MockTrainer({ cadence: 90 });
  const profile = opts.profile ?? new ProfileStore(mem());
  const c = new Controller({
    settings: { ...DEFAULT_SETTINGS },
    store: opts.store ?? new MemoryStore(),
    profile,
    createTrainer: async () => trainer,
    createStrap: async () => {
      throw new Error('no strap');
    },
  });
  c.softStart = false;
  await c.connect('trainer');
  await vi.advanceTimersByTimeAsync(300);
  return { c, trainer, profile };
}
const run = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

const RAMP = {
  name: 'Ramp',
  segments: [
    { type: 'steady', name: 'Warm-up', seconds: 10, watts: 100 },
    { type: 'ramp', name: 'Ramp', seconds: 300, from: 100, perMinute: 60, ftpEstimate: true },
    { type: 'free', name: 'Cool-down', seconds: 10, gradient: 0 },
  ],
};

describe('a ramp against the mock trainer', () => {
  it('moves the target in 1 W steps, at most once a second, and stays on the line', async () => {
    const { c, trainer } = await rig();
    c.selectWorkout(resolved(RAMP));
    c.toggleRecording();
    await run(10);
    const from = trainer.targetLog.length;
    await run(60);
    const log = trainer.targetLog.slice(from);
    expect(c.currentStep?.kind).toBe('ramp');
    expect(c.ergActive).toBe(true);
    // the target now: 100 + 60 W/min * 60 s / 60
    expect(c.currentTarget).toBeGreaterThanOrEqual(158);
    expect(c.currentTarget).toBeLessThanOrEqual(162);
    expect(Math.abs(trainer.targetPower! - c.currentTarget!)).toBeLessThanOrEqual(8);
    const distinct = [...new Set(log)];
    // monotonic, and no jump bigger than the 1 s slope (1 W per second here)
    for (let i = 1; i < distinct.length; i++) {
      expect(distinct[i]! - distinct[i - 1]!).toBeGreaterThan(0);
      expect(distinct[i]! - distinct[i - 1]!).toBeLessThanOrEqual(2);
    }
    // about one send per second, never more than that for the ramp (plus keep-alives)
    expect(log.length).toBeLessThanOrEqual(75);
    // recorded targets follow the line
    const samples = c.recorder.ride!.samples;
    expect(samples[40]!.target).toBe(Math.round(100 + (30 / 60) * 60));
    c.dispose();
  });

  it('shows no ERG target in a sim ramp but keeps showing the target', async () => {
    const { c, trainer } = await rig();
    c.selectWorkout(
      resolved({
        name: 's',
        segments: [{ type: 'ramp', seconds: 100, from: 100, to: 200, control: 'sim' }],
      }),
    );
    c.toggleRecording();
    await run(50);
    expect(c.ergActive).toBe(false);
    expect(trainer.targetPower).toBeUndefined();
    expect(c.currentTarget).toBe(150);
    c.dispose();
  });

  it('restores the position and the ERG target after a reload', async () => {
    const store = new MemoryStore();
    const a = await rig({ store });
    a.c.selectWorkout(resolved(RAMP));
    a.c.toggleRecording();
    await run(70); // 60 s into the ramp
    await a.c.recorder.flush();
    a.c.dispose();

    const trainer = new MockTrainer({ cadence: 90 });
    const b = await rig({ store, trainer });
    await vi.advanceTimersByTimeAsync(0);
    b.c.resumeRecovered();
    await run(2);
    expect(b.c.currentStep?.kind).toBe('ramp');
    expect(b.c.currentTarget).toBeGreaterThanOrEqual(160);
    expect(trainer.targetPower).toBeGreaterThanOrEqual(158);
    expect(trainer.targetPower).toBeLessThanOrEqual(166);
    b.c.dispose();
  });

  it('resends the ramp target after a dropped connection', async () => {
    const { c, trainer } = await rig();
    c.selectWorkout(resolved(RAMP));
    c.toggleRecording();
    await run(40);
    trainer.dropConnection();
    await run(2);
    await trainer.connect(1000);
    await run(2);
    expect(trainer.targetPower).toBeGreaterThanOrEqual(100 + 30 - 4);
    c.dispose();
  });

  it('writes one lap per ramp to the .fit file', async () => {
    const { c } = await rig();
    c.selectWorkout(resolved(RAMP));
    c.toggleRecording();
    await run(10 + 300 + 15);
    const ride = (await c.stop())!;
    const { messages, errors } = new Decoder(
      Stream.fromByteArray(Array.from(buildFit(ride))),
    ).read();
    expect(errors).toEqual([]);
    expect(messages.lapMesgs!.map((l) => l.totalTimerTime).slice(0, 3)).toEqual([10, 300, 10]);
    c.dispose();
  });
});

describe('the ramp test result (FR-13.12)', () => {
  const finish = async (skipAt?: number, profile?: ProfileStore) => {
    const r = await rig({ profile });
    r.c.selectWorkout(resolved(RAMP));
    r.c.toggleRecording();
    await run(10 + (skipAt ?? 300) + 1);
    if (skipAt) r.c.skip();
    return r;
  };

  it('shows the best minute and 75 % of it, and stores only on "Set as my threshold power"', async () => {
    const { c, profile } = await finish();
    const res = c.ftpResult!;
    expect(res.kind).toBe('ramp');
    expect(res.best60).toBeGreaterThan(300);
    expect(res.estimate).toBe(Math.round(res.best60! * 0.75));
    expect(profile.threshold).toBeUndefined(); // nothing stored yet
    c.dismissFtpResult();
    expect(profile.threshold).toBeUndefined();
    c.dispose();
  });

  it('accepts the estimate as a tested threshold power', async () => {
    const { c, profile } = await finish(200);
    const est = c.ftpResult!.estimate!;
    expect(est).toBeGreaterThan(0);
    c.acceptFtpResult();
    expect(c.ftpResult).toBeUndefined();
    expect(profile.profile.ability).toMatchObject({
      cp: est,
      measured: false,
      source: 'tested',
      date: '2026-12-01',
    });
    c.dispose();
  });

  it('keeps the current value on "Keep my current value"', async () => {
    const profile = new ProfileStore(mem());
    profile.enter(222, 'entered');
    const { c } = await finish(200, profile);
    c.dismissFtpResult();
    expect(profile.threshold).toBe(222);
    c.dispose();
  });

  it('says there is no estimate for a ramp under 120 s', async () => {
    const { c } = await finish(100);
    c.dispose();
    const r = await rig();
    r.c.selectWorkout(resolved(RAMP));
    r.c.toggleRecording();
    await run(10 + 90);
    r.c.skip();
    expect(r.c.ftpResult?.estimate).toBeUndefined();
    expect(r.c.ftpResult?.seconds).toBeLessThan(120);
    r.c.dispose();
  });
});

describe('a threshold power offer after a ride (FR-13.11)', () => {
  const ride = async (watts: number, minutes: number, current?: number) => {
    const profile = new ProfileStore(mem());
    if (current) profile.enter(current, 'entered');
    const { c } = await rig({ profile });
    c.selectWorkout(
      resolved({ name: 'x', segments: [{ type: 'steady', seconds: minutes * 60, watts }] }),
    );
    c.toggleRecording();
    await run(minutes * 60 + 2);
    await c.stop();
    return { c, profile };
  };

  it('offers 190 W after 30 min with a best 20 min of 200 W and no threshold power', async () => {
    const { c, profile } = await ride(200, 30);
    expect(c.thresholdOffer).toBe(190);
    c.acceptThresholdOffer();
    expect(profile.profile.ability).toMatchObject({ cp: 190, source: 'estimated' });
    expect(c.thresholdOffer).toBeUndefined();
    c.dispose();
  });

  it('keeps nothing on "Not now"', async () => {
    const { c, profile } = await ride(200, 30);
    c.dismissThresholdOffer();
    expect(profile.threshold).toBeUndefined();
    c.dispose();
  });

  it('offers nothing with a threshold power, which the ride raises itself (FR-28.3)', async () => {
    const low = await ride(200, 30, 250);
    expect(low.c.thresholdOffer).toBeUndefined();
    expect(low.c.rise).toBeUndefined();
    expect(low.profile.threshold).toBe(250);
    low.c.dispose();
    const { c, profile } = await ride(200, 30, 150);
    expect(c.thresholdOffer).toBeUndefined();
    // 200 W for 20 min, less the 15 kJ of W′ spread over them
    expect(profile.threshold).toBeGreaterThan(150);
    expect(c.rise).toMatchObject({ was: 150, now: profile.threshold });
    c.dispose();
  });
});

describe('a CP test series over three days (FR-13.13)', () => {
  const cpTest = BUILT_INS.find((b) => b.id === 'builtin:critical-power-test')!;

  const ride = async (profile: ProfileStore, cadence: number) => {
    const values = prefillValues(cpTest.def.parameters, { profile: profile.profile });
    const minutes = values.effort!;
    const trainer = new MockTrainer({ cadence: 60 });
    const { c } = await rig({ profile, trainer });
    c.selectWorkout(resolved(cpTest.def, values));
    c.toggleRecording();
    await run(600); // warm-up
    trainer.cadence = cadence;
    await run(minutes * 60 + 2);
    return { c, minutes };
  };

  it('pre-fills 3, 12, then 7 min, and estimates when the right efforts exist', async () => {
    const profile = new ProfileStore(mem());
    const seen: number[] = [];
    const cadences = [110, 90, 100];
    for (let day = 0; day < 3; day++) {
      vi.setSystemTime(new Date(Date.UTC(2026, 11, 1 + day * 2, 10)));
      const { c, minutes } = await ride(profile, cadences[day]!);
      seen.push(minutes);
      const res = c.ftpResult!;
      expect(res.kind).toBe('cp');
      expect(res.cp?.problem).toBeUndefined();
      expect(res.cp?.effort?.seconds).toBe(minutes * 60);
      expect(profile.profile.efforts).toHaveLength(day + 1);
      if (day === 0) expect(res.cp?.sameDay).toBe(false);
      c.dismissFtpResult();
      await c.stop();
      c.dispose();
    }
    expect(seen).toEqual([3, 12, 7]);
    expect(profile.threshold).toBeUndefined(); // nothing stored without the rider's choice
  });

  it('stores nothing from an effort that is cut short, and says why', async () => {
    const profile = new ProfileStore(mem());
    const trainer = new MockTrainer({ cadence: 100 });
    const { c } = await rig({ profile, trainer });
    c.selectWorkout(resolved(cpTest.def, { ftp: 150, effort: 3 }));
    c.toggleRecording();
    await run(600 + 60);
    c.skip();
    expect(c.ftpResult?.cp?.problem).toMatch(/stopped after 1:00 of 3:00/);
    expect(profile.profile.efforts).toHaveLength(0);
    c.dispose();
  });

  it('notes a second effort on the same day on the card', async () => {
    const profile = new ProfileStore(mem());
    profile.addEffort({ seconds: 180, watts: 300, at: new Date().toISOString(), source: 'ride' });
    const { c } = await ride(profile, 90);
    expect(c.ftpResult?.cp?.sameDay).toBe(true);
    expect(profile.profile.efforts).toHaveLength(2);
    c.dispose();
  });

  it('stores threshold power and W′ on "Set as my threshold power", counting an effort from elsewhere', async () => {
    const profile = new ProfileStore(mem());
    profile.addEffort({ seconds: 180, watts: 1, at: '2026-11-28T10:00:00Z', source: 'entered' });
    const { c } = await ride(profile, 100); // next effort: 12 min
    const eff = profile.profile.efforts.find((e) => e.seconds === 720)!;
    expect(eff.watts).toBeGreaterThan(60);
    // a 3 min effort at 1.5 times the 12 min power, entered by hand, replaces the placeholder
    profile.addEffort({
      seconds: 180,
      watts: Math.round(eff.watts * 1.5),
      at: '2026-11-30T10:00:00Z',
      source: 'entered',
    });
    c.acceptFtpResult();
    expect(profile.profile.ability).toMatchObject({ source: 'tested', measured: false });
    expect(profile.threshold).toBeCloseTo(eff.watts * 0.83, -1);
    expect(profile.profile.ability!.wprime).toBeGreaterThan(0);
    c.dispose();
  });
});
