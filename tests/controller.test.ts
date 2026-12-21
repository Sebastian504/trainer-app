import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockStrap, MockTrainer } from '../src/ble/mock';
import { Controller } from '../src/controller';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

async function rig() {
  const trainer = new MockTrainer();
  const c = new Controller({
    settings: { ...DEFAULT_SETTINGS },
    store: new MemoryStore(),
    createTrainer: async () => trainer,
    createStrap: async () => {
      throw new Error('no strap');
    },
  });
  await c.connect('trainer');
  await vi.advanceTimersByTimeAsync(0);
  return { c, trainer };
}

describe('Controller', () => {
  it('starts in gear 12 and keeps the index within 1..24', async () => {
    const { c } = await rig();
    expect(c.state.gear).toBe(12);
    for (let i = 0; i < 40; i++) c.shift(1);
    expect(c.state.gear).toBe(24);
    for (let i = 0; i < 40; i++) c.shift(-1);
    expect(c.state.gear).toBe(1);
  });

  it('sends a shift immediately, and merges bursts to at most 4 per second', async () => {
    const { c, trainer } = await rig();
    await vi.advanceTimersByTimeAsync(300);
    const before = trainer.commandLog.length;
    c.shift(1);
    expect(trainer.commandLog.length).toBe(before + 1); // sent synchronously, well under 100 ms
    for (let i = 0; i < 10; i++) c.shift(1); // burst
    await vi.advanceTimersByTimeAsync(1000);
    const sent = trainer.commandLog.length - before;
    expect(sent).toBeLessThanOrEqual(1 + 4);
    // the last command carries the final gear
    expect(c.lastSim).toEqual(trainer.lastSim);
    expect(c.state.gear).toBe(23);
  });

  it('resends every 5 s as a keep-alive', async () => {
    const { c, trainer } = await rig();
    await vi.advanceTimersByTimeAsync(300);
    const before = trainer.commandLog.length;
    await vi.advanceTimersByTimeAsync(11_000);
    expect(trainer.commandLog.length - before).toBeGreaterThanOrEqual(2);
    c.dispose();
  });

  it('limits the gradient to -5%..+15% in 0.5% steps', async () => {
    const { c } = await rig();
    for (let i = 0; i < 100; i++) c.changeGradient(1);
    expect(c.state.gradient).toBeCloseTo(0.15, 10);
    for (let i = 0; i < 100; i++) c.changeGradient(-1);
    expect(c.state.gradient).toBeCloseTo(-0.05, 10);
  });

  it('flags limited resistance when the gradient exceeds the trainer range', async () => {
    const { c } = await rig();
    c.state.gear = 24;
    c.changeGradient(30); // +15% at k ≈ 2: far above +20% after scaling
    await vi.advanceTimersByTimeAsync(300);
    expect(c.limited).toBe(true);
    c.changeGradient(-30);
    c.shift(-1);
    await vi.advanceTimersByTimeAsync(300);
  });

  it('reconnects with backoff, resends the settings, and keeps recording', async () => {
    const { c, trainer } = await rig();
    c.toggleRecording();
    await vi.advanceTimersByTimeAsync(5000);
    trainer.dropConnection();
    expect(c.status.trainer).toBe('reconnecting');
    const before = trainer.commandLog.length;
    await vi.advanceTimersByTimeAsync(1100);
    expect(c.status.trainer).toBe('connected');
    expect(trainer.commandLog.length).toBeGreaterThan(before);
    expect(c.recorder.status).toBe('running');
    expect(c.reconnectLog.some((l) => l.includes('retry 1 in 1 s'))).toBe(true);
  });

  it('backs off 1, 2, 4, 8, then every 10 s while the trainer stays away', async () => {
    const { c, trainer } = await rig();
    trainer.refuseControl = true;
    trainer.dropConnection();
    await vi.advanceTimersByTimeAsync(40_000);
    const delays = c.reconnectLog
      .map((l) => /in (\d+) s/.exec(l)?.[1])
      .filter(Boolean)
      .map(Number);
    expect(delays.slice(0, 6)).toEqual([1, 2, 4, 8, 10, 10]);
    c.disconnect('trainer');
  });

  it('keeps trainer and strap errors apart, and a cancelled chooser silent', async () => {
    const cancel = Object.assign(new Error('User cancelled the requestDevice() chooser.'), {
      name: 'NotFoundError',
    });
    const c = new Controller({
      settings: { ...DEFAULT_SETTINGS },
      store: new MemoryStore(),
      createTrainer: async () => {
        throw new Error('trainer boom');
      },
      createStrap: async () => {
        throw new Error('strap boom');
      },
    });
    await c.connect('trainer');
    await c.connect('strap');
    expect(c.errorList).toHaveLength(2);
    expect(c.errors.trainer).toMatch(/trainer boom/);
    expect(c.errors.strap).toMatch(/strap boom/);
    c.dismissError('strap');
    expect(c.errorEntries.map(([k]) => k)).toEqual(['trainer']);
    await c.connect('strap'); // retrying the strap leaves the trainer error alone
    expect(c.errors.trainer).toMatch(/trainer boom/);

    const d = new Controller({
      settings: { ...DEFAULT_SETTINGS },
      store: new MemoryStore(),
      createTrainer: async () => {
        throw cancel;
      },
      createStrap: async () => {
        throw cancel;
      },
    });
    await d.connect('trainer');
    expect(d.errorList).toHaveLength(0);
  });

  it('hands the session log to the coach folder after a connection error', async () => {
    const logs: string[] = [];
    const c = new Controller({
      settings: { ...DEFAULT_SETTINGS },
      store: new MemoryStore(),
      createTrainer: async () => {
        throw new Error('GATT Error: boom');
      },
      createStrap: async () => new MockStrap(),
      onDiagnostics: (text) => {
        logs.push(text);
      },
    });
    await c.connect('trainer');
    expect(logs).toHaveLength(0); // written after a short delay, not on every event
    await vi.advanceTimersByTimeAsync(1500);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatch(/Session started: 2026-12-19T10:00:00/);
    expect(logs[0]).toMatch(/Trainer: disconnected/);
    expect(logs[0]).toMatch(/ERROR \[trainer\].*could not connect.*GATT Error: boom/);
    expect(logs[0]).toMatch(/2026-12-19T10:00:00.*trainer connecting/);
  });

  it('shows a clear error when the trainer refuses control, and does not retry', async () => {
    const trainer = new MockTrainer();
    trainer.refuseControl = true;
    const c = new Controller({
      settings: { ...DEFAULT_SETTINGS },
      store: new MemoryStore(),
      createTrainer: async () => trainer,
      createStrap: async () => {
        throw new Error('no strap');
      },
    });
    await c.connect('trainer');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(c.error).toMatch(/refused control/);
    expect(c.status.trainer).toBe('disconnected');
    expect(c.reconnectLog).toHaveLength(0);
  });

  it('works with only the trainer: a failed strap never blocks recording', async () => {
    const { c } = await rig();
    await c.connect('strap');
    expect(c.status.strap).toBe('disconnected');
    c.toggleRecording();
    await vi.advanceTimersByTimeAsync(3000);
    expect(c.recorder.status).toBe('running');
  });
});

describe('Controller export', () => {
  it('opens the post-ride dialog on stop without downloading, and reports export errors', async () => {
    const trainer = new MockTrainer();
    const downloaded: string[] = [];
    let fail = false;
    const c = new Controller({
      settings: { ...DEFAULT_SETTINGS },
      store: new MemoryStore(),
      createTrainer: async () => trainer,
      createStrap: async () => {
        throw new Error('no strap');
      },
      download: (ride) => {
        if (fail) throw new Error('boom');
        downloaded.push(ride.id);
      },
    });
    await c.connect('trainer');
    c.toggleRecording();
    await vi.advanceTimersByTimeAsync(5000);
    const ride = await c.stop();
    expect(downloaded).toEqual([]);
    expect(c.postRide?.id).toBe(ride!.id);
    c.exportRide(ride!);
    expect(downloaded).toEqual([ride!.id]);
    c.closePostRide();
    expect(c.postRide).toBeUndefined();
    expect((await c.history()).map((r) => r.id)).toEqual([ride!.id]);
    fail = true;
    c.exportRide(ride!);
    expect(c.error).toMatch(/Export failed: boom/);
  });

  describe('history graphs', () => {
    it('samples before Start, from the live snapshot, and shows a trainer drop as a gap', async () => {
      const { c, trainer } = await rig();
      expect(c.recorder.status).toBe('idle');
      await vi.advanceTimersByTimeAsync(10_000);
      const before = c.graphHistory.points.length;
      expect(before).toBeGreaterThanOrEqual(9);
      expect(c.graphHistory.points.at(-1)?.power).toBe(Math.round(trainer.power));

      trainer.cadence = 90;
      trainer.dropConnection();
      // The mock stays away until the first backoff (1 s) passes; keep it away longer
      c.disconnect('trainer');
      await vi.advanceTimersByTimeAsync(20_000);
      expect(c.graphHistory.points.length).toBe(before + 0);
      expect(c.graphHistory.now - (c.graphHistory.points.at(-1)?.t ?? 0)).toBeGreaterThanOrEqual(
        19_000,
      );
    });

    it('leaves a gap during a pause and does not freeze time', async () => {
      const { c } = await rig();
      c.toggleRecording();
      await vi.advanceTimersByTimeAsync(5000);
      c.toggleRecording(); // pause
      const n = c.graphHistory.points.length;
      await vi.advanceTimersByTimeAsync(5000);
      expect(c.graphHistory.points.length).toBe(n);
      c.toggleRecording(); // resume
      await vi.advanceTimersByTimeAsync(2000);
      const ts = c.graphHistory.points.map((p) => p.t);
      expect(Math.max(...ts.slice(1).map((t, i) => t - (ts[i] as number)))).toBeGreaterThanOrEqual(
        5000,
      );
    });

    it('keeps strap values flowing while the trainer is away', async () => {
      const trainer = new MockTrainer();
      const strap = new MockStrap({ bpm: 140 });
      const c = new Controller({
        settings: { ...DEFAULT_SETTINGS },
        store: new MemoryStore(),
        createTrainer: async () => trainer,
        createStrap: async () => strap,
      });
      await c.connect('trainer');
      await c.connect('strap');
      await vi.advanceTimersByTimeAsync(10_000);
      c.disconnect('trainer');
      await vi.advanceTimersByTimeAsync(10_000);
      const last = c.graphHistory.points.at(-1);
      expect(last?.heartRate).toBe(140);
      expect(last?.power).toBeUndefined();
      expect(last?.cadence).toBeUndefined();
      expect(last?.speed).toBeUndefined();
    });
  });
});
