import { describe, expect, it } from 'vitest';
import {
  checkValues,
  defaultValues,
  expandWorkout,
  lapsFor,
  parseWorkout,
  planWorkout,
  positionAt,
  resolveWorkout,
  totalSeconds,
  type WorkoutDef,
} from '../src/workout';
import { prefillValues } from '../src/powerProfile';
import { BUILT_INS, WorkoutLibrary, builtInId } from '../src/workoutLibrary';

const intervals = {
  name: 'Intervals',
  parameters: [
    { id: 'ftp', label: 'FTP', unit: 'W', default: 200, min: 80, max: 500 },
    { id: 'reps', label: 'Reps', default: 5, min: 1, max: 12 },
    { id: 'hard', label: 'Hard', unit: 'min', default: 3, min: 1, max: 10 },
  ],
  segments: [
    { type: 'steady', name: 'Warm-up', seconds: 600, watts: { param: 'ftp', factor: 0.55 } },
    {
      type: 'repeat',
      count: { param: 'reps' },
      segments: [
        {
          type: 'steady',
          name: 'Hard',
          seconds: { param: 'hard', factor: 60 },
          watts: { param: 'ftp', factor: 1.05 },
        },
        { type: 'steady', name: 'Easy', seconds: 120, watts: { param: 'ftp', factor: 0.5 } },
      ],
    },
    { type: 'free', name: 'Cool-down', seconds: 300 },
  ],
};

function def(json: unknown): WorkoutDef {
  const r = parseWorkout(json);
  if (!r.ok) throw new Error(r.error);
  return r.value;
}
const err = (json: unknown) => {
  const r = parseWorkout(json);
  if (r.ok) throw new Error('expected an error');
  return r.error;
};
const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};
const simple = (segments: unknown[], extra: object = {}) => ({ name: 'x', segments, ...extra });

describe('the built-in set (FR-13.14)', () => {
  it('has a type and a description for every workout, and eight types', () => {
    expect(BUILT_INS).toHaveLength(17);
    for (const b of BUILT_INS) {
      expect(b.def.category, b.def.name).toBeDefined();
      expect(b.def.description, b.def.name).toBeTruthy();
      expect(b.attention, b.def.name).toBe(false);
    }
    expect(new Set(BUILT_INS.map((b) => b.category)).size).toBe(8);
  });

  it('gives every built-in a stable id from its file name', () => {
    expect(BUILT_INS.map((b) => b.id)).toContain('builtin:sweet-spot-blocks');
    expect(BUILT_INS.map((b) => b.id)).toContain('builtin:30-30-intervals');
    expect(new Set(BUILT_INS.map((b) => b.id)).size).toBe(17);
    expect(builtInId('../workouts/03-critical-power-test.json')).toBe(
      'builtin:critical-power-test',
    );
  });

  it('gives FTP and CP parameters a source and a 150 W default', () => {
    for (const b of BUILT_INS) {
      for (const p of b.def.parameters.filter((x) => x.source === 'ftp' && !x.scale)) {
        expect(p.default, `${b.def.name} ${p.id}`).toBe(150);
      }
    }
    const noNumbers = BUILT_INS.filter((b) => !b.needsNumbers).map((b) => b.id);
    expect(noNumbers.sort()).toEqual(['builtin:endurance-by-feel', 'builtin:intervals-by-feel']);
  });

  it('has one critical power test with a cpEffort of 3 min and a next-effort parameter', () => {
    const cp = BUILT_INS.find((b) => b.id === 'builtin:critical-power-test')!;
    const steps = planWorkout(cp.def, defaultValues(cp.def));
    if (!steps.ok) throw new Error(steps.error);
    expect(steps.value.map((s) => s.kind)).toEqual(['steady', 'max', 'free']);
    expect(steps.value[1]).toMatchObject({ seconds: 180, cpEffort: true });
    expect(cp.def.parameters.find((p) => p.id === 'effort')?.source).toBe('cpNextEffort');
  });

  it('starts the ramp test at 40 % of FTP and rises 8 % per minute', () => {
    const rt = BUILT_INS.find((b) => b.id === 'builtin:ramp-test')!;
    const start = rt.def.parameters.find((p) => p.id === 'start')!;
    expect(
      prefillValues(rt.def.parameters, {
        profile: {
          efforts: [],
          ability: {
            cp: 250,
            wprime: 15,
            measured: false,
            source: 'entered',
            date: '2026-12-01',
            confirmedAt: '2026-12-01T00:00:00.000Z',
          },
        },
      }),
    ).toMatchObject({ start: 100, rate: 20 });
    expect(start.default).toBe(100);
    expect(rt.seconds).toBe(300 + 25 * 60 + 300);
  });

  it('derives control mode and duration once', () => {
    const by = (id: string) => BUILT_INS.find((b) => b.id === id)!;
    expect(by('builtin:tempo-ride').control).toBe('mixed'); // free cool-down
    expect(by('builtin:endurance-by-feel').control).toBe('sim');
    expect(by('builtin:easy-spin').control).toBe('erg');
    expect(by('builtin:easy-spin').seconds).toBe(1800);
    const lib = new WorkoutLibrary(mem());
    expect(lib.list()).toBe(lib.list());
  });
});

describe('parsing and validation', () => {
  it('accepts the built-ins and the PRD examples', () => {
    expect(BUILT_INS[0]!.def.name).toBe('Threshold test 20 min');
    expect(parseWorkout(JSON.stringify(intervals)).ok).toBe(true);
  });

  it('rejects bad JSON and wrong shapes with the place of the problem', () => {
    expect(err('{nope')).toMatch(/^Not valid JSON/);
    expect(err([])).toBe('workout: must be an object');
    expect(err({ segments: [] })).toBe('name: must be a non-empty text');
    expect(err({ name: 'x', segments: [] })).toBe(
      'segments: must be a list with at least one segment',
    );
    expect(err(simple([{ type: 'sprint' }]))).toMatch(/^segments\[0\]\.type: must be/);
  });

  it('checks ranges, naming the field', () => {
    expect(err(simple([{ type: 'steady', seconds: 60, watts: 0 }]))).toBe(
      'segments[0].watts: must be a whole number from 1 to 2000 (got 0)',
    );
    expect(err(simple([{ type: 'steady', seconds: 60, watts: 2001 }]))).toMatch(/watts/);
    expect(err(simple([{ type: 'free', seconds: 0 }]))).toMatch(/segments\[0\]\.seconds/);
    expect(err(simple([{ type: 'free', seconds: 21_601 }]))).toMatch(/seconds/);
    expect(err(simple([{ type: 'free', seconds: 1.5 }]))).toMatch(/whole number/);
    expect(
      err(simple([{ type: 'repeat', count: 100, segments: [{ type: 'free', seconds: 1 }] }])),
    ).toMatch(/segments\[0\]\.count/);
    expect(err(simple([{ type: 'steady', seconds: 60, watts: 100, control: 'x' }]))).toMatch(
      /control/,
    );
  });

  it('limits the whole workout to 6 hours', () => {
    const e = err(
      simple([
        { type: 'free', seconds: 21_600 },
        { type: 'free', seconds: 1 },
      ]),
    );
    expect(e).toMatch(/at most 6 hours/);
  });

  it('does not let repeats nest and needs repeat contents', () => {
    const inner = { type: 'repeat', count: 2, segments: [{ type: 'free', seconds: 5 }] };
    expect(err(simple([{ type: 'repeat', count: 2, segments: [inner] }]))).toMatch(
      /segments\[0\]\.segments\[0\]\.type: repeats do not nest/,
    );
    expect(err(simple([{ type: 'repeat', count: 2, segments: [] }]))).toMatch(
      /segments\[0\]\.segments/,
    );
  });

  it('ignores unknown fields', () => {
    expect(
      parseWorkout(simple([{ type: 'free', seconds: 5, colour: 'red' }], { extra: 1 })).ok,
    ).toBe(true);
  });

  it('validates parameters', () => {
    const p = { id: 'a', label: 'A', default: 5, min: 1, max: 10 };
    const seg = [{ type: 'free', seconds: { param: 'a' } }];
    expect(parseWorkout(simple(seg, { parameters: [p] })).ok).toBe(true);
    expect(err(simple(seg, { parameters: [{ ...p, id: 'A1' }] }))).toMatch(/parameters\[0\]\.id/);
    expect(err(simple(seg, { parameters: [{ ...p, default: 11 }] }))).toMatch(
      /min ≤ default ≤ max/,
    );
    expect(err(simple(seg, { parameters: [{ ...p, step: 0 }] }))).toMatch(/step/);
    expect(err(simple(seg, { parameters: [p, p] }))).toMatch(/declared twice/);
    expect(
      err(
        simple(seg, { parameters: Array.from({ length: 9 }, (_, i) => ({ ...p, id: `p${i}` })) }),
      ),
    ).toMatch(/at most 8/);
  });

  it('rejects unused and undeclared parameters and bad factors', () => {
    const p = { id: 'reps', label: 'R', default: 2, min: 1, max: 3 };
    expect(err(simple([{ type: 'free', seconds: 10 }], { parameters: [p] }))).toBe(
      'parameters[0]: "reps" is never used',
    );
    expect(err(simple([{ type: 'free', seconds: { param: 'nope' } }]))).toMatch(
      /not a declared parameter/,
    );
    expect(
      err(simple([{ type: 'free', seconds: { param: 'reps', factor: 0 } }], { parameters: [p] })),
    ).toMatch(/factor: must be a number greater than 0/);
  });

  it('checks each parameter alone at min and max', () => {
    const p = { id: 'm', label: 'M', default: 10, min: 1, max: 400 };
    const e = err(
      simple([{ type: 'free', seconds: { param: 'm', factor: 60 } }], { parameters: [p] }),
    );
    expect(e).toMatch(/^with "m" at its maximum \(400\): segments\[0\]\.seconds/);
    const q = { id: 'w', label: 'W', default: 100, min: 0, max: 200 };
    expect(
      err(simple([{ type: 'steady', seconds: 5, watts: { param: 'w' } }], { parameters: [q] })),
    ).toMatch(/at its minimum \(0\)/);
  });
});

describe('resolution and expansion', () => {
  const d = def(intervals);

  it('resolves factor, rounding and minutes to seconds', () => {
    const r = resolveWorkout(d, { ftp: 250, reps: 3, hard: 2.5 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [warm, rep] = r.value.segments;
    expect(warm).toMatchObject({ seconds: 600, watts: 138 }); // 137.5 rounds up
    expect(rep).toMatchObject({ count: 3 });
    expect((rep as { segments: { seconds: number; watts: number }[] }).segments[0]).toMatchObject({
      seconds: 150,
      watts: 263,
    });
  });

  it('expands repeats into flat steps with start times', () => {
    const steps = expandWorkout(
      (resolveWorkout(d, defaultValues(d)) as { ok: true; value: never }).value,
    );
    expect(steps).toHaveLength(1 + 10 + 1);
    expect(steps[1]).toMatchObject({
      name: 'Hard',
      start: 600,
      seconds: 180,
      watts: 210,
      round: { n: 1, of: 5 },
    });
    expect(steps[2]).toMatchObject({ name: 'Easy', start: 780, watts: 100 });
    expect(steps[11]).toMatchObject({ kind: 'free', control: 'sim', start: 600 + 5 * 300 });
    expect(totalSeconds(steps)).toBe(600 + 1500 + 300);
    steps.forEach((s, i) => expect(s.index).toBe(i));
  });

  it('gives different targets for different FTP values with the same file', () => {
    const a = planWorkout(d, { ftp: 200, reps: 5, hard: 3 });
    const b = planWorkout(d, { ftp: 300, reps: 5, hard: 3 });
    expect(a.ok && b.ok && a.value[1]?.watts !== b.value[1]?.watts).toBe(true);
  });

  it('refuses a combination of values that makes the workout invalid', () => {
    const r = planWorkout(
      def(
        simple(
          [
            {
              type: 'repeat',
              count: { param: 'n' },
              segments: [{ type: 'free', seconds: { param: 'm', factor: 60 } }],
            },
          ],
          {
            parameters: [
              { id: 'n', label: 'n', default: 1, min: 1, max: 99 },
              { id: 'm', label: 'm', default: 1, min: 1, max: 60 },
            ],
          },
        ),
      ),
      { n: 99, m: 60 },
    );
    expect(r.ok).toBe(false);
  });

  it('checks values against min, max and step', () => {
    const dd = def(
      simple([{ type: 'free', seconds: { param: 'm', factor: 60 } }], {
        parameters: [{ id: 'm', label: 'm', default: 2, min: 1, max: 5, step: 0.5 }],
      }),
    );
    expect(checkValues(dd, { m: 2.5 })).toEqual({});
    expect(checkValues(dd, { m: 2.3 }).m).toMatch(/multiple of 0.5/);
    expect(checkValues(dd, { m: 6 }).m).toMatch(/from 1 to 5/);
    expect(checkValues(dd, { m: NaN }).m).toBeDefined();
  });
});

describe('position', () => {
  const steps = expandWorkout(
    (
      resolveWorkout(
        def(
          simple([
            { type: 'steady', seconds: 10, watts: 100 },
            { type: 'free', seconds: 20 },
            { type: 'steady', seconds: 30, watts: 200 },
          ]),
        ),
        {},
      ) as { ok: true; value: never }
    ).value,
  );

  it('advances with timer seconds', () => {
    expect(positionAt(steps, 0, [])).toMatchObject({ index: 0, complete: false });
    expect(positionAt(steps, 9, []).index).toBe(0);
    expect(positionAt(steps, 10, []).index).toBe(1);
    expect(positionAt(steps, 59, []).index).toBe(2);
    const done = positionAt(steps, 60, []);
    expect(done).toMatchObject({ index: 3, complete: true, starts: [0, 10, 30, 60] });
  });

  it('shifts later steps after a skip', () => {
    const p = positionAt(steps, 14, [4]); // skipped step 0 at 4 s
    expect(p).toMatchObject({ index: 1, starts: [0, 4] });
    expect(positionAt(steps, 24, [4]).index).toBe(2);
    expect(positionAt(steps, 24, [4]).starts).toEqual([0, 4, 24]);
  });

  it('completes when the last step is skipped, and ignores later skips', () => {
    const p = positionAt(steps, 50, [5, 8, 20]);
    expect(p.complete).toBe(true);
    expect(p.starts).toEqual([0, 5, 8, 20]);
    expect(positionAt(steps, 70, [5, 8, 20, 30]).starts).toEqual([0, 5, 8, 20]);
  });

  it('gives one lap per executed step, shorter when skipped, plus time after completion', () => {
    expect(lapsFor(steps, 15, [4])).toEqual([
      { step: 0, from: 0, to: 4 },
      { step: 1, from: 4, to: 15 },
    ]);
    expect(lapsFor(steps, 75, [])).toEqual([
      { step: 0, from: 0, to: 10 },
      { step: 1, from: 10, to: 30 },
      { step: 2, from: 30, to: 60 },
      { step: -1, from: 60, to: 75 },
    ]);
    expect(lapsFor(steps, 0, [])).toEqual([]);
  });
});

describe('library', () => {
  it('adds, lists, survives a reload and deletes imported workouts, never built-ins', () => {
    const s = mem();
    const lib = new WorkoutLibrary(s);
    expect(lib.list()).toHaveLength(17);
    const r = lib.add(JSON.stringify(simple([{ type: 'free', seconds: 30 }])));
    expect(r.ok).toBe(true);
    expect(new WorkoutLibrary(s).list().at(-1)!.def.name).toBe('x');
    lib.remove('builtin:ftp-test');
    expect(lib.list()).toHaveLength(18);
    lib.remove((r as { ok: true; value: { id: string } }).value.id);
    expect(lib.list()).toHaveLength(17);
  });

  it('changes nothing for a malformed workout', () => {
    const lib = new WorkoutLibrary(mem());
    const r = lib.add('{"name":"x","segments":[{"type":"steady","seconds":5}]}');
    expect(r.ok).toBe(false);
    expect(lib.list()).toHaveLength(17);
  });

  it('remembers the last values per workout and forgets them on delete', () => {
    const lib = new WorkoutLibrary(mem());
    const e = lib.list().find((x) => x.id === 'builtin:vo2max-intervals')!;
    expect(lib.valuesFor(e)).toEqual({ ftp: 150, repeats: 5, minutes: 3, rest: 3 });
    lib.saveValues(e.id, { ftp: 250, repeats: 4, minutes: 2, rest: 3 });
    expect(lib.valuesFor(e).ftp).toBe(250);
    const mine = lib.add(JSON.stringify(intervals));
    const id = (mine as { ok: true; value: { id: string } }).value.id;
    lib.saveValues(id, { ftp: 300, reps: 2, hard: 1 });
    lib.remove(id);
    lib.add(JSON.stringify(intervals)); // new id: same slot number is reused only if free
    expect(lib.valuesFor(lib.list().at(-1)!).ftp).toBe(200);
  });
});
