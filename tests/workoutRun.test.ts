import { Decoder, Stream } from '@garmin/fitsdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockTrainer } from '../src/ble/mock';
import { Controller } from '../src/controller';
import { buildFit } from '../src/fit';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';
import { parseWorkout, resolveWorkout, type ParamValues } from '../src/workout';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

const FTP_TEST = {
  name: 'FTP test',
  parameters: [{ id: 'warmup', label: 'Warm-up', default: 120, min: 50, max: 300 }],
  segments: [
    { type: 'steady', name: 'Warm-up', seconds: 20, watts: { param: 'warmup' } },
    { type: 'max', name: 'Test', seconds: 40, ftpEstimate: true },
    { type: 'free', name: 'Cool-down', seconds: 10, gradient: 2 },
  ],
};
const MIXED = {
  name: 'Mixed',
  segments: [
    { type: 'steady', name: 'A', seconds: 10, watts: 150 },
    { type: 'steady', name: 'B', seconds: 10, watts: 180, control: 'sim' },
    { type: 'repeat', count: 2, segments: [{ type: 'steady', name: 'C', seconds: 5, watts: 200 }] },
  ],
};

function resolved(json: unknown, values: ParamValues = {}) {
  const d = parseWorkout(json);
  if (!d.ok) throw new Error(d.error);
  const r = resolveWorkout(d.value, values);
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

async function rig(store = new MemoryStore(), trainer = new MockTrainer({ cadence: 90 })) {
  const c = new Controller({
    settings: { ...DEFAULT_SETTINGS },
    store,
    createTrainer: async () => trainer,
    createStrap: async () => {
      throw new Error('no strap');
    },
  });
  c.softStart = false;
  await c.connect('trainer');
  await vi.advanceTimersByTimeAsync(300);
  return { c, trainer, store };
}
const run = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

describe('workout run against the mock trainer', () => {
  it('runs an ERG step, then a simulation step that restores the gear', async () => {
    const { c, trainer } = await rig();
    c.state.gear = 8;
    c.selectWorkout(resolved(MIXED));
    c.toggleRecording();
    await run(1);
    expect(c.currentStep?.name).toBe('A');
    expect(c.ergActive).toBe(true);
    expect(trainer.targetPower).toBe(150);
    // the power follows the target, not the cadence
    trainer.cadence = 60;
    await run(2);
    expect(c.state.snapshot().power).toBe(150);

    const gear = c.state.gear;
    c.shift(1);
    c.changeGradient(2);
    expect(c.state.gear).toBe(gear);
    expect(c.state.gradient).toBe(0);

    await run(10);
    expect(c.currentStep?.name).toBe('B');
    expect(c.ergActive).toBe(false);
    expect(trainer.targetPower).toBeUndefined(); // back in simulation
    expect(c.state.gear).toBe(gear);
    expect(c.currentTarget).toBe(180); // shown and recorded, not enforced
    c.shift(1);
    expect(c.state.gear).toBe(gear + 1);
    c.dispose();
  });

  it('resends the target every 5 s and after a reconnect', async () => {
    const { c, trainer } = await rig();
    c.selectWorkout(
      resolved({ name: 'x', segments: [{ type: 'steady', seconds: 100, watts: 200 }] }),
    );
    c.toggleRecording();
    await run(1);
    const n = trainer.targetLog.length;
    await run(11);
    expect(trainer.targetLog.length - n).toBeGreaterThanOrEqual(2);
    expect(new Set(trainer.targetLog)).toEqual(new Set([200]));

    trainer.dropConnection();
    await run(1);
    const before = trainer.targetLog.length;
    await trainer.connect(1000);
    await run(2);
    expect(trainer.targetLog.length).toBeGreaterThan(before);
    expect(c.position?.index).toBe(0); // a drop does not move the workout on
    c.dispose();
  });

  it('stops the workout clock while paused', async () => {
    const { c } = await rig();
    c.selectWorkout(resolved(MIXED));
    c.toggleRecording();
    await run(5);
    c.toggleRecording(); // pause
    await run(600);
    expect(c.currentStep?.name).toBe('A');
    expect(c.recorder.timerSeconds).toBeLessThanOrEqual(6);
    c.toggleRecording();
    await run(6);
    expect(c.currentStep?.name).toBe('B');
    c.dispose();
  });

  it('skips mid-step and on the last step, which completes the workout', async () => {
    const { c, trainer } = await rig();
    c.selectWorkout(resolved(MIXED));
    c.toggleRecording();
    await run(4);
    c.skip();
    expect(c.currentStep?.name).toBe('B');
    expect(c.ergActive).toBe(false);
    c.skip();
    expect(c.currentStep?.name).toBe('C');
    c.skip();
    expect(c.position?.index).toBe(3); // the last step
    c.skip();
    expect(c.position?.complete).toBe(true);
    expect(c.workoutComplete).toBe(true);
    expect(c.currentStep).toBeUndefined();
    expect(trainer.targetPower).toBeUndefined();
    await run(3);
    expect(c.recorder.status).toBe('running'); // recording continues
    c.skip(); // nothing to skip
    expect(c.recorder.ride?.workout?.skips).toHaveLength(4);
    c.dispose();
  });

  it('completes by time and keeps the last gear and gradient', async () => {
    const { c, trainer } = await rig();
    c.selectWorkout(resolved({ name: 'x', segments: [{ type: 'free', seconds: 5, gradient: 3 }] }));
    c.toggleRecording();
    await run(1);
    expect(c.state.gradient).toBeCloseTo(0.03);
    await run(6);
    expect(c.workoutComplete).toBe(true);
    expect(c.state.gradient).toBeCloseTo(0.03);
    expect(trainer.lastSim.gradient).toBeGreaterThan(0);
    c.dispose();
  });

  it('records the target in each sample', async () => {
    const { c } = await rig();
    c.selectWorkout(resolved(MIXED));
    c.toggleRecording();
    await run(25);
    const t = c.recorder.ride!.samples.map((s) => s.target);
    expect(t.slice(0, 10)).toEqual(Array(10).fill(150));
    expect(t.slice(10, 20)).toEqual(Array(10).fill(180));
    expect(t[20]).toBe(200);
    c.dispose();
  });

  it('shows a free ride with nothing changed', async () => {
    const { c } = await rig();
    c.toggleRecording();
    await run(3);
    expect(c.workout).toBeUndefined();
    expect(c.ergActive).toBe(false);
    expect(c.recorder.ride!.samples[0]!.target).toBeUndefined();
    c.skip();
    expect(c.recorder.ride!.workout).toBeUndefined();
    c.dispose();
  });

  it('cannot change the workout during a ride', async () => {
    const { c } = await rig();
    c.selectWorkout(resolved(MIXED));
    c.toggleRecording();
    c.selectWorkout(undefined);
    expect(c.workout).toBeDefined();
    c.dispose();
  });

  it('runs ERG steps as simulation steps when the trainer rejects the command', async () => {
    const trainer = new MockTrainer({ cadence: 90 });
    trainer.rejectTargetPower = true;
    const { c } = await rig(new MemoryStore(), trainer);
    c.selectWorkout(resolved(MIXED));
    c.toggleRecording();
    await run(2);
    expect(c.notice).toMatch(/did not accept/);
    expect(c.ergActive).toBe(false);
    c.shift(1); // the rider is in charge now
    expect(c.state.gear).toBe(13);
    expect(c.currentTarget).toBe(150);
    await run(20);
    expect(c.currentStep?.name).toBe('C'); // the workout carried on
    c.dispose();
  });

  it('does not use ERG when the trainer does not support it', async () => {
    const trainer = new MockTrainer({ cadence: 90 });
    trainer.supportsTargetPower = false;
    const { c } = await rig(new MemoryStore(), trainer);
    expect(c.ergAvailable).toBe(false);
    c.selectWorkout(resolved(MIXED));
    c.toggleRecording();
    await run(3);
    expect(trainer.targetLog).toEqual([]);
    expect(c.ergActive).toBe(false);
    c.dispose();
  });

  it('limits the target to the trainer power range', async () => {
    const trainer = new MockTrainer({ cadence: 90 });
    trainer.powerRange = { min: 50, max: 160 };
    const { c } = await rig(new MemoryStore(), trainer);
    c.selectWorkout(
      resolved({ name: 'x', segments: [{ type: 'steady', seconds: 30, watts: 400 }] }),
    );
    c.toggleRecording();
    await run(2);
    expect(trainer.targetPower).toBe(160);
    c.dispose();
  });

  it('shows the FTP result card: 95 % of the average of the full step', async () => {
    const { c, trainer } = await rig();
    c.selectWorkout(resolved(FTP_TEST, { warmup: 100 }));
    c.toggleRecording();
    await run(21);
    expect(c.currentStep?.name).toBe('Test');
    trainer.cadence = 90;
    await run(40);
    expect(c.currentStep?.name).toBe('Cool-down');
    const r = c.ftpResult!;
    expect(r.seconds).toBe(40);
    expect(r.avg).toBeGreaterThan(0);
    expect(r.estimate).toBe(Math.round(r.avg! * 0.95));
    expect(r.max).toBeGreaterThanOrEqual(r.avg!);
    // the result stays with the ride, for the coach folder
    expect(c.recorder.ride!.ftpResults).toEqual([r]);
    c.dispose();
  });

  it('says the test was not completed when it is skipped early', async () => {
    const { c } = await rig();
    c.selectWorkout(resolved(FTP_TEST, { warmup: 100 }));
    c.toggleRecording();
    await run(30);
    c.skip();
    expect(c.ftpResult?.estimate).toBeUndefined();
    expect(c.ftpResult?.seconds).toBeLessThan(40);
    c.dispose();
  });

  it('recovers after a reload at the right place without asking for parameters', async () => {
    const store = new MemoryStore();
    const a = await rig(store);
    a.c.selectWorkout(resolved(MIXED));
    a.c.toggleRecording();
    await run(14);
    a.c.skip(); // ends B at 14 s
    await run(2);
    await a.c.recorder.flush();
    a.c.dispose();

    const trainer = new MockTrainer({ cadence: 90 });
    const b = await rig(store, trainer);
    await vi.advanceTimersByTimeAsync(0);
    expect(b.c.recovered?.workout).toBeDefined();
    b.c.resumeRecovered();
    await run(1);
    expect(b.c.currentStep?.name).toBe('C');
    expect(b.c.position?.starts).toEqual([0, 10, 14]);
    expect(b.c.ergActive).toBe(true);
    expect(trainer.targetPower).toBe(200);
    b.c.dispose();
  });

  it('exports one lap per executed step, shorter when skipped', async () => {
    const { c } = await rig();
    c.selectWorkout(resolved(MIXED));
    c.toggleRecording();
    await run(4);
    c.skip(); // A lasts 4 s
    await run(30); // B 10 s, C 5 s, C 5 s, then 10 s after completion
    const ride = (await c.stop())!;
    const { messages, errors } = new Decoder(
      Stream.fromByteArray(Array.from(buildFit(ride, { fitSubSport: 'indoor_cycling' }))),
    ).read();
    expect(errors).toEqual([]);
    const laps = messages.lapMesgs!;
    expect(laps.map((l) => l.totalTimerTime)).toEqual([4, 10, 5, 5, laps[4]!.totalTimerTime]);
    expect(laps).toHaveLength(5);
    expect(laps[0]!.avgPower).toBeGreaterThan(0);
    expect(messages.sessionMesgs![0]!.numLaps).toBe(5);
    const total = laps.reduce((a, l) => a + (l.totalTimerTime as number), 0);
    expect(total).toBe(ride.samples.length);
    expect(laps.reduce((a, l) => a + (l.totalDistance as number), 0)).toBeCloseTo(
      ride.samples.at(-1)!.distance,
      1,
    );
    c.dispose();
  });
});
