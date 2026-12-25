import { deflateRawSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import {
  acceptHandOvers,
  CoachLinks,
  decodeCustom,
  handOver,
  inflateLimited,
  MAX_CUSTOM_BYTES,
  parseLinkHash,
  resolveLink,
  toBase64Url,
  type LinkHost,
  type LinkSelection,
  type ResolveContext,
  type TabChannel,
} from '../src/coachLink';
import { Controller } from '../src/controller';
import { MockTrainer } from '../src/ble/mock';
import { emptyProfile } from '../src/powerProfile';
import { summarizeRide } from '../src/rideSummary';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';
import { WorkoutLibrary } from '../src/workoutLibrary';
import type { BuiltInRoute } from '../src/routeLibrary';
import { parseRouteText } from '../src/route';

/** localStorage stand-in that counts the writes after it was made */
function recordingStorage() {
  const m = new Map<string, string>();
  const writes: string[] = [];
  return {
    writes,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      writes.push(k);
      m.set(k, v);
    },
  };
}

const GPX = `<?xml version="1.0"?><gpx version="1.1"><trk><name>Test hill</name><trkseg>${Array.from(
  { length: 60 },
  (_, i) => `<trkpt lat="${46 + i * 0.001}" lon="7"><ele>${400 + i * 5}</ele></trkpt>`,
).join('')}</trkseg></trk></gpx>`;

function context(over: Partial<ResolveContext> = {}) {
  const storage = recordingStorage();
  const workouts = new WorkoutLibrary(storage);
  const route = (() => {
    const r = parseRouteText(GPX, 'Test hill', new DOMParser());
    if (!r.ok) throw new Error(r.error);
    return r.value.route;
  })();
  const built = [
    { id: 'builtin:test-hill', name: 'Test hill', file: 'test-hill.json' },
  ] as BuiltInRoute[];
  const ctx: ResolveContext = {
    workouts,
    routes: {
      list: () => [],
      builtIns: async () => built,
      loadBuiltIn: async () => ({ ok: true, value: route }),
    },
    profile: emptyProfile(),
    folderReady: false,
    ...over,
  };
  return { ctx, storage };
}

const link = (hash: string) => parseLinkHash(hash);

// 20 blocks of 1 to 20 minutes: each alone is valid, both at the maximum is over 6 hours
const BIG = {
  name: 'Big',
  parameters: [
    { id: 'n', label: 'N', default: 2, min: 1, max: 20 },
    { id: 'm', label: 'M', unit: 'min', default: 5, min: 1, max: 20 },
  ],
  segments: [
    {
      type: 'repeat',
      count: { param: 'n' },
      segments: [{ type: 'steady', seconds: { param: 'm', factor: 60 }, watts: 100 }],
    },
  ],
};
const SIMPLE = {
  name: 'Over-unders',
  segments: [
    { type: 'steady', name: 'Over', seconds: 120, watts: 250 },
    { type: 'free', name: 'Cool-down', seconds: 60 },
  ],
};

describe('parsing', () => {
  it('reads pairs, with or without the #, and decodes them', () => {
    const l = link('#workout=builtin%3Asweet-spot-blocks&p.ftp=250&p.blocks=4');
    expect(l.subject).toEqual({ key: 'workout', value: 'builtin:sweet-spot-blocks' });
    expect([...l.params]).toEqual([
      ['ftp', '250'],
      ['blocks', '4'],
    ]);
    expect(parseLinkHash('route=builtin:mt-ventoux').subject?.value).toBe('builtin:mt-ventoux');
  });

  it('the first subject wins, in either order, and says what it ignored', () => {
    const a = link('route=builtin:mt-ventoux&workout=builtin:sweet-spot-blocks');
    expect(a.subject?.key).toBe('route');
    expect(a.notes.join()).toContain('workout was ignored');
    const b = link('workout=builtin:sweet-spot-blocks&route=builtin:mt-ventoux');
    expect(b.subject?.key).toBe('workout');
  });

  it('counts the first of a repeated key, ignores unknown keys, and a p. value may come first', () => {
    const l = link('p.ftp=200&workout=a&workout=b&p.ftp=300&colour=red');
    expect(l.subject?.value).toBe('a');
    expect(l.params.get('ftp')).toBe('200');
    expect(l.notes.join('\n')).toContain('colour');
  });

  it('never throws on broken input', () => {
    for (const h of ['', '#', '&&&', '=', 'workout', 'workout=%E0%A4%A', '%zz=1', 'p.=3']) {
      expect(() => parseLinkHash(h)).not.toThrow();
    }
    expect(link('custom=%E0%A4%A').subject?.undecodable).toBe(true);
  });
});

describe('decoding a custom workout', () => {
  const text = JSON.stringify(SIMPLE);

  it('reads custom and customz to the same workout', async () => {
    const plain = await decodeCustom(link(`custom=${encodeURIComponent(text)}`).subject!, 10);
    const z = toBase64Url(deflateRawSync(Buffer.from(text)));
    const packed = await decodeCustom(link(`customz=${z}`).subject!, 10);
    expect(plain).toEqual({ ok: true, value: SIMPLE });
    expect(packed).toEqual({ ok: true, value: SIMPLE });
  });

  it('takes base64 with padding and the standard alphabet', async () => {
    const z = deflateRawSync(Buffer.from(text)).toString('base64');
    expect((await decodeCustom(link(`customz=${encodeURIComponent(z)}`).subject!, 1)).ok).toBe(
      true,
    );
  });

  it('a cut-off customz is unreadable', async () => {
    const z = toBase64Url(deflateRawSync(Buffer.from(text.repeat(20))));
    const r = await decodeCustom(link(`customz=${z.slice(0, z.length - 12)}`).subject!, 50);
    expect(r).toMatchObject({ ok: false, failure: { code: 'link.custom-unreadable' } });
  });

  it('not base64, broken percent-encoding, and cut-off JSON are unreadable', async () => {
    for (const h of [
      'customz=!!!!',
      'custom=%E0%A4%A',
      `custom=${encodeURIComponent(text.slice(0, 40))}`,
    ]) {
      const r = await decodeCustom(link(h).subject!, h.length);
      expect(r).toMatchObject({ ok: false, failure: { code: 'link.custom-unreadable' } });
    }
  });

  it('stops inflating at the limit instead of expanding without bound', async () => {
    const bomb = deflateRawSync(Buffer.alloc(50 * 1024 * 1024, 0x20), { level: 9 });
    expect(bomb.length).toBeLessThan(100_000);
    const r = await inflateLimited(new Uint8Array(bomb));
    expect(r).toEqual({ ok: false, reason: 'too-large' });
    const d = await decodeCustom(link(`customz=${toBase64Url(bomb)}`).subject!, 99);
    expect(d).toMatchObject({ ok: false, failure: { code: 'link.custom-too-large' } });
  });

  it('refuses a plain custom workout over the limit', async () => {
    const big = JSON.stringify({ name: 'x'.repeat(MAX_CUSTOM_BYTES) });
    const r = await decodeCustom(link(`custom=${encodeURIComponent(big)}`).subject!, 1);
    expect(r).toMatchObject({ ok: false, failure: { code: 'link.custom-too-large' } });
  });
});

describe('resolving a link', () => {
  it('selects a library workout with its default values, and the profile fills FTP', async () => {
    const { ctx } = context({
      profile: {
        efforts: [],
        ability: {
          cp: 200,
          wprime: 15,
          measured: false,
          source: 'entered',
          date: '2026-12-01',
          confirmedAt: '2026-12-01T00:00:00.000Z',
        },
      },
    });
    const r = await resolveLink(link('workout=builtin:sweet-spot-blocks'), ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.name).toBe('Sweet spot blocks');
    expect(r.value.selection).toMatchObject({ kind: 'workout', id: 'builtin:sweet-spot-blocks' });
    expect((r.value.selection as { values: Record<string, number> }).values.ftp).toBe(200);
    expect(r.value.notes).toEqual([]);
  });

  it('a p. value replaces the profile value, even though the profile has one', async () => {
    const { ctx } = context({
      profile: {
        efforts: [],
        ability: {
          cp: 200,
          wprime: 15,
          measured: false,
          source: 'entered',
          date: '2026-12-01',
          confirmedAt: '2026-12-01T00:00:00.000Z',
        },
      },
    });
    const r = await resolveLink(
      link('workout=builtin:sweet-spot-blocks&p.ftp=250&p.blocks=4'),
      ctx,
    );
    if (!r.ok) throw new Error(r.failure.code);
    expect((r.value.selection as { values: Record<string, number> }).values).toMatchObject({
      ftp: 250,
      blocks: 4,
    });
  });

  it('does not read the values the rider saved for the workout, and does not store anything', async () => {
    const { ctx, storage } = context();
    const lib = ctx.workouts as WorkoutLibrary;
    lib.saveValues('builtin:sweet-spot-blocks', { ftp: 300, blocks: 6, minutes: 20 });
    storage.writes.length = 0;
    const r = await resolveLink(link('workout=builtin:sweet-spot-blocks&p.ftp=250'), ctx);
    if (!r.ok) throw new Error(r.failure.code);
    expect((r.value.selection as { values: Record<string, number> }).values).toMatchObject({
      ftp: 250,
      blocks: 3,
      minutes: 12,
    });
    expect(storage.writes).toEqual([]);
  });

  it('moves a value to its limit, and ignores unknown ids and non-numbers, saying so', async () => {
    const { ctx } = context();
    const r = await resolveLink(
      link('workout=builtin:sweet-spot-blocks&p.ftp=900&p.nope=1&p.blocks=abc&p.minutes=13'),
      ctx,
    );
    if (!r.ok) throw new Error(r.failure.code);
    const values = (r.value.selection as { values: Record<string, number> }).values;
    expect(values).toMatchObject({ ftp: 600, blocks: 3, minutes: 13 });
    const notes = r.value.notes.join('\n');
    expect(notes).toContain('p.ftp=900 was moved to 600');
    expect(notes).toContain('p.nope');
    expect(notes).toContain('p.blocks=abc was ignored');
  });

  it('moves a value between two steps to the nearest step', async () => {
    const { ctx } = context();
    const r = await resolveLink(link('workout=builtin:sweet-spot-blocks&p.ftp=253'), ctx);
    if (!r.ok) throw new Error(r.failure.code);
    expect((r.value.selection as { values: Record<string, number> }).values.ftp).toBe(255);
  });

  it('values that do not work together select nothing', async () => {
    const { ctx } = context();
    const z = toBase64Url(deflateRawSync(Buffer.from(JSON.stringify(BIG))));
    const ok = await resolveLink(link(`customz=${z}&p.n=20&p.m=5`), ctx);
    expect(ok.ok).toBe(true);
    const r = await resolveLink(link(`customz=${z}&p.n=20&p.m=20`), ctx);
    expect(r).toMatchObject({ ok: false, failure: { code: 'link.params-invalid' } });
    if (!r.ok) expect(r.failure.details.join()).toContain('n=20, m=20');
  });

  it('a custom workout is selected with the link origin and no id', async () => {
    const { ctx, storage } = context();
    const r = await resolveLink(link(`custom=${encodeURIComponent(JSON.stringify(SIMPLE))}`), ctx);
    if (!r.ok) throw new Error(r.failure.code);
    expect(r.value.selection).toMatchObject({ kind: 'workout', origin: 'link' });
    expect((r.value.selection as { id?: string }).id).toBeUndefined();
    expect(storage.writes).toEqual([]);
    expect(ctx.workouts.list().some((e) => e.def.name === 'Over-unders' && !e.builtIn)).toBe(false);
  });

  it('an invalid custom workout gives the parser’s message', async () => {
    const { ctx } = context();
    const bad = { name: 'Bad', segments: [{ type: 'steady', seconds: 0, watts: 100 }] };
    const r = await resolveLink(link(`custom=${encodeURIComponent(JSON.stringify(bad))}`), ctx);
    expect(r).toMatchObject({ ok: false, failure: { code: 'link.custom-invalid' } });
    if (!r.ok) expect(r.failure.details[0]).toContain('seconds');
  });

  it('selects a built-in route, and ignores p. values with a note', async () => {
    const { ctx } = context();
    const r = await resolveLink(link('route=builtin:test-hill&p.ftp=3'), ctx);
    if (!r.ok) throw new Error(r.failure.code);
    expect(r.value.selection).toMatchObject({ kind: 'route', id: 'builtin:test-hill' });
    expect(r.value.name).toBe('Test hill');
    expect(r.value.notes.join()).toContain('p. values were ignored');
  });

  it('an unknown id lists the ids in the library; the inbox hint needs a folder', async () => {
    const a = await resolveLink(link('workout=user:9'), context().ctx);
    expect(a).toMatchObject({ ok: false, failure: { code: 'link.unknown-workout' } });
    if (!a.ok) {
      expect(a.failure.plain).not.toContain('Press Start');
      expect(a.failure.details.join('\n')).toContain('builtin:vo2max-intervals');
    }
    const b = await resolveLink(link('workout=user:9'), context({ folderReady: true }).ctx);
    if (!b.ok) expect(b.failure.plain).toContain('Press Start to add what your coach put');
    const c = await resolveLink(link('route=builtin:nowhere'), context().ctx);
    expect(c).toMatchObject({ ok: false, failure: { code: 'link.unknown-route' } });
    if (!c.ok) expect(c.failure.details.join()).toContain('builtin:test-hill');
  });

  it('a link with nothing to open, or one that is too long, is an error', async () => {
    const { ctx } = context();
    expect(await resolveLink(link('p.ftp=3'), ctx)).toMatchObject({
      ok: false,
      failure: { code: 'link.empty' },
    });
    expect(await resolveLink(link(`custom=${'a'.repeat(16_001)}`), ctx)).toMatchObject({
      ok: false,
      failure: { code: 'link.custom-too-large' },
    });
  });

  it('never throws, even when the library does', async () => {
    const { ctx } = context();
    ctx.routes.builtIns = async () => {
      throw new Error('boom');
    };
    const r = await resolveLink(link('route=builtin:x'), ctx);
    expect(r.ok).toBe(false);
  });
});

describe('applying links', () => {
  function rig() {
    const { ctx, storage } = context();
    let ride = false;
    let blocked = false;
    let selected: unknown;
    const picked: LinkSelection[] = [];
    const log: string[] = [];
    const host: LinkHost = {
      rideOn: () => ride,
      blocked: () => blocked,
      select: (s) => {
        picked.push(s);
        selected = {};
        return selected;
      },
      current: () => selected,
      log: (l) => log.push(l),
    };
    const links = new CoachLinks(host, () => ctx);
    return {
      links,
      picked,
      log,
      storage,
      set: (v: { ride?: boolean; blocked?: boolean }) => {
        ride = v.ride ?? ride;
        blocked = v.blocked ?? blocked;
      },
      reselect: () => (selected = {}),
    };
  }

  it('applies a link and shows the banner until the selection changes', async () => {
    const t = rig();
    t.links.submit('workout=builtin:vo2max-intervals');
    await t.links.flush();
    expect(t.picked).toHaveLength(1);
    expect(t.links.notice).toMatchObject({
      kind: 'ok',
      text: 'Opened from a link: VO2max intervals',
    });
    expect(t.links.selected).toBe(true);
    t.reselect(); // the rider picked something else
    expect(t.links.notice).toBeUndefined();
    expect(t.log.join()).toContain('coach link applied');
  });

  it('waits while a dialog is open, and then applies', async () => {
    const t = rig();
    t.set({ blocked: true });
    t.links.submit('workout=builtin:vo2max-intervals');
    await t.links.flush();
    expect(t.picked).toHaveLength(0);
    t.set({ blocked: false });
    await t.links.flush();
    expect(t.picked).toHaveLength(1);
  });

  it('leaves a ride that is on alone, and works again after Stop', async () => {
    const t = rig();
    t.set({ ride: true });
    t.links.submit('workout=builtin:vo2max-intervals');
    await t.links.flush();
    expect(t.picked).toHaveLength(0);
    expect(t.links.notice).toMatchObject({ kind: 'busy', code: 'link.busy' });
    expect(t.log.join()).toContain('link.busy');
    t.set({ ride: false });
    t.links.dismiss();
    t.links.submit('workout=builtin:vo2max-intervals');
    await t.links.flush();
    expect(t.picked).toHaveLength(1);
  });

  it('a failed link is a dialog with the report, and goes to the log', async () => {
    const t = rig();
    t.links.submit('workout=builtin:nope');
    await t.links.flush();
    const n = t.links.notice!;
    expect(n.kind).toBe('error');
    expect(n.text).toBe('This link points to a workout that is not in your library.');
    expect(n.report).toContain('link.unknown-workout');
    expect(n.report).toContain('workout=builtin:nope');
    expect(t.log.join()).toContain('link.unknown-workout');
    expect(t.picked).toHaveLength(0);
  });

  it('writes nothing to storage', async () => {
    const t = rig();
    t.links.submit('workout=builtin:vo2max-intervals&p.ftp=250');
    t.links.submit('route=builtin:test-hill');
    t.links.submit('workout=builtin:nope');
    await t.links.flush();
    expect(t.storage.writes).toEqual([]);
  });
});

describe('one app tab', () => {
  /** Tabs of one browser: a message goes to every channel but the sender's */
  function hub() {
    const all = new Set<(m: unknown) => void>();
    return (): TabChannel => {
      let mine: (m: unknown) => void = () => undefined;
      return {
        post: (m) => {
          for (const f of [...all]) if (f !== mine) f(m);
        },
        subscribe: (fn) => {
          mine = fn;
          all.add(fn);
          return () => all.delete(fn);
        },
      };
    };
  }

  it('hands the link to the tab that is open', async () => {
    const make = hub();
    const got: string[] = [];
    acceptHandOvers(make(), (h) => got.push(h));
    expect(await handOver(make(), 'workout=builtin:x', 50)).toBe(true);
    expect(got).toEqual(['workout=builtin:x']);
  });

  it('the first tab to answer gets the link, and only that one', async () => {
    const make = hub();
    const a: string[] = [];
    const b: string[] = [];
    acceptHandOvers(make(), (h) => a.push(h));
    acceptHandOvers(make(), (h) => b.push(h));
    expect(await handOver(make(), 'route=builtin:y', 50)).toBe(true);
    expect(a.length + b.length).toBe(1);
  });

  it('applies the link itself when no tab answers in time', async () => {
    const make = hub();
    vi.useFakeTimers();
    const p = handOver(make(), 'workout=builtin:x', 400);
    await vi.advanceTimersByTimeAsync(401);
    expect(await p).toBe(false);
    vi.useRealTimers();
  });
});

describe('a ride of a custom workout', () => {
  it('is recorded with origin link, and a library workout is not', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
    try {
      const trainer = new MockTrainer({ cadence: 90 });
      const c = new Controller({
        settings: { ...DEFAULT_SETTINGS },
        store: new MemoryStore(),
        createTrainer: async () => trainer,
        createStrap: async () => {
          throw new Error('no strap');
        },
      });
      c.softStart = false;
      const { ctx } = context();
      const custom = await resolveLink(
        parseLinkHash(`custom=${encodeURIComponent(JSON.stringify(SIMPLE))}`),
        ctx,
      );
      const lib = await resolveLink(parseLinkHash('workout=builtin:easy-spin'), ctx);
      if (!custom.ok || !lib.ok) throw new Error('resolve');
      const ride = async (r: typeof custom) => {
        const s = r.value.selection;
        if (s.kind !== 'workout') throw new Error('kind');
        c.selectWorkout(s.resolved, s.values, s.id, s.origin);
        c.toggleRecording();
        await vi.advanceTimersByTimeAsync(5000);
        return (await c.stop())!;
      };
      const a = await ride(custom);
      expect(a.workout?.origin).toBe('link');
      expect(summarizeRide(a, DEFAULT_SETTINGS).workout?.origin).toBe('link');
      const b = await ride(lib);
      expect(b.workout?.origin).toBeUndefined();
      expect(summarizeRide(b, DEFAULT_SETTINGS).workout).not.toHaveProperty('origin');
      c.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
