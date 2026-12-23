import { describe, expect, it } from 'vitest';
import {
  checkValues,
  defaultValues,
  lapsFor,
  parseWorkout,
  planWorkout,
  targetAt,
  type ParamValues,
  type WorkoutDef,
} from '../src/workout';

const wo = (segments: unknown[], extra: object = {}) => ({ name: 'x', segments, ...extra });
const ok = (json: unknown): WorkoutDef => {
  const r = parseWorkout(json);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const err = (json: unknown) => {
  const r = parseWorkout(json);
  if (r.ok) throw new Error('expected an error');
  return r.error;
};
const steps = (json: unknown, values: ParamValues = {}) => {
  const d = ok(json);
  const r = planWorkout(d, { ...defaultValues(d), ...values });
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe('category and note', () => {
  it('reads a known category and treats anything else as none', () => {
    expect(ok(wo([{ type: 'free', seconds: 5 }], { category: 'threshold' })).category).toBe(
      'threshold',
    );
    expect(ok(wo([{ type: 'free', seconds: 5 }], { category: 'zumba' })).category).toBeUndefined();
    expect(ok(wo([{ type: 'free', seconds: 5 }], { category: 7 })).category).toBeUndefined();
    expect(ok(wo([{ type: 'free', seconds: 5 }])).category).toBeUndefined();
  });

  it('keeps a note on any segment, up to 120 characters', () => {
    const s = steps(
      wo([
        { type: 'steady', seconds: 5, watts: 100, note: ' spin ' },
        { type: 'free', seconds: 5, note: 'hello' },
        { type: 'max', seconds: 5, note: 'go' },
        {
          type: 'ramp',
          seconds: 60,
          from: 100,
          to: 200,
          note: 'up',
        },
      ]),
    );
    expect(s.map((x) => x.note)).toEqual(['spin', 'hello', 'go', 'up']);
    expect(err(wo([{ type: 'free', seconds: 5, note: 'x'.repeat(121) }]))).toMatch(/at most 120/);
    expect(err(wo([{ type: 'free', seconds: 5, note: 3 }]))).toMatch(/note: must be text/);
    expect(ok(wo([{ type: 'free', seconds: 5, note: 'x'.repeat(120) }]))).toBeTruthy();
  });
});

describe('gradient on a steady step', () => {
  it('is carried into the step', () => {
    const [s] = steps(
      wo([{ type: 'steady', seconds: 5, watts: 100, control: 'sim', gradient: 6 }]),
    );
    expect(s).toMatchObject({ control: 'sim', gradient: 6, watts: 100 });
    expect(err(wo([{ type: 'steady', seconds: 5, watts: 100, gradient: 40 }]))).toMatch(/gradient/);
  });
});

describe('ramp segments', () => {
  const ramp = (extra: object) => wo([{ type: 'ramp', seconds: 120, from: 100, ...extra }]);

  it('moves in a straight line, rounded to whole watts', () => {
    const [s] = steps(ramp({ to: 220 }));
    expect(s).toMatchObject({ kind: 'ramp', control: 'erg', watts: 100, rampTo: 220 });
    expect([0, 1, 30, 60, 119, 120, 500].map((t) => targetAt(s!, t))).toEqual([
      100, 101, 130, 160, 219, 220, 220,
    ]);
    const [down] = steps(wo([{ type: 'ramp', seconds: 100, from: 200, to: 100 }]));
    expect(targetAt(down!, 50)).toBe(150);
  });

  it('takes perMinute as the watts gained per minute', () => {
    const [s] = steps(ramp({ perMinute: 30 }));
    expect(s).toMatchObject({ watts: 100, rampTo: 160 });
  });

  it('needs exactly one of to and perMinute, and different ends', () => {
    expect(err(ramp({}))).toMatch(/exactly one/);
    expect(err(ramp({ to: 200, perMinute: 5 }))).toMatch(/exactly one/);
    expect(err(ramp({ to: 100 }))).toMatch(/different power/);
    expect(err(wo([{ type: 'ramp', seconds: 120, from: 100, to: 0 }]))).toMatch(/from 1 to 2000/);
    expect(err(wo([{ type: 'ramp', seconds: 120, from: 100, to: 2001 }]))).toMatch(
      /from 1 to 2000/,
    );
    expect(err(ramp({ perMinute: 0 }))).toMatch(/from 1 to 2000/);
    expect(err(wo([{ type: 'ramp', seconds: 120, from: 1900, perMinute: 500 }]))).toMatch(/2000/);
    expect(err(wo([{ type: 'ramp', seconds: 0, from: 100, to: 200 }]))).toMatch(/seconds/);
    expect(err(ramp({ to: 200, control: 'x' }))).toMatch(/control/);
  });

  it('takes parameter references with a factor, and may sit in a repeat', () => {
    const j = wo(
      [
        {
          type: 'repeat',
          count: 2,
          segments: [
            {
              type: 'ramp',
              seconds: { param: 'm', factor: 60 },
              from: { param: 'ftp', factor: 0.5 },
              to: { param: 'ftp', factor: 1 },
            },
          ],
        },
      ],
      {
        parameters: [
          { id: 'ftp', label: 'FTP', default: 200, min: 100, max: 400 },
          { id: 'm', label: 'Min', default: 2, min: 1, max: 5 },
        ],
      },
    );
    const s = steps(j);
    expect(s).toHaveLength(2);
    expect(s[0]).toMatchObject({ watts: 100, rampTo: 200, seconds: 120, round: { n: 1, of: 2 } });
    // from and to must differ at every parameter value: min 100 gives 50 and 100, fine
    expect(steps(j, { ftp: 400 })[1]).toMatchObject({ watts: 200, rampTo: 400 });
  });

  it('refuses a workout whose ramp would not move at some parameter value', () => {
    const j = wo([{ type: 'ramp', seconds: 120, from: { param: 'a' }, to: 100 }], {
      parameters: [{ id: 'a', label: 'A', default: 50, min: 50, max: 100 }],
    });
    expect(err(j)).toMatch(/maximum.*different power/);
  });

  it('is one lap, and a skip ends it', () => {
    const s = steps(
      wo([
        { type: 'ramp', seconds: 120, from: 100, to: 200 },
        { type: 'free', seconds: 10 },
      ]),
    );
    expect(lapsFor(s, 35, [30])).toEqual([
      { step: 0, from: 0, to: 30 },
      { step: 1, from: 30, to: 35 },
    ]);
  });
});

describe('parameter sources', () => {
  const p = (extra: object) =>
    wo([{ type: 'steady', seconds: 5, watts: { param: 'w' } }], {
      parameters: [{ id: 'w', label: 'W', default: 150, min: 50, max: 400, ...extra }],
    });
  it('accepts the four sources and a scale on the first three', () => {
    for (const source of ['ftp', 'cp', 'wprime', 'cpNextEffort']) {
      expect(ok(p({ source })).parameters[0]!.source).toBe(source);
    }
    expect(ok(p({ source: 'ftp', scale: 0.4 })).parameters[0]!.scale).toBe(0.4);
  });
  it('refuses an unknown source, and a scale without or with the wrong one', () => {
    expect(err(p({ source: 'hr' }))).toMatch(/source: must be one of/);
    expect(err(p({ scale: 0.5 }))).toMatch(/scale: is only allowed/);
    expect(err(p({ source: 'cpNextEffort', scale: 2 }))).toMatch(/scale: is only allowed/);
    expect(err(p({ source: 'ftp', scale: 0 }))).toMatch(/greater than 0/);
  });
});

describe('cpEffort', () => {
  const cp = (seconds: unknown, extra: object = {}) =>
    wo([{ type: 'max', seconds, cpEffort: true }], extra);
  it('lasts 2 to 20 minutes after resolution', () => {
    expect(steps(cp(180))[0]).toMatchObject({ cpEffort: true, seconds: 180 });
    expect(err(cp(119))).toMatch(/2 to 20 minutes/);
    expect(err(cp(1201))).toMatch(/2 to 20 minutes/);
    const param = cp(
      { param: 'm', factor: 60 },
      { parameters: [{ id: 'm', label: 'M', default: 3, min: 1, max: 20 }] },
    );
    expect(err(param)).toMatch(/minimum.*2 to 20/);
    const d = ok(
      cp(
        { param: 'm', factor: 60 },
        { parameters: [{ id: 'm', label: 'M', default: 3, min: 2, max: 20 }] },
      ),
    );
    expect(checkValues(d, { m: 21 }).m).toBeDefined();
  });
  it('is allowed once per workout and not in a repeat', () => {
    expect(
      err(
        wo([
          { type: 'max', seconds: 180, cpEffort: true },
          { type: 'max', seconds: 180, cpEffort: true },
        ]),
      ),
    ).toMatch(/at most one/);
    expect(
      err(
        wo([
          { type: 'repeat', count: 2, segments: [{ type: 'max', seconds: 180, cpEffort: true }] },
        ]),
      ),
    ).toMatch(/repeat/);
  });
});

describe('format is backward compatible', () => {
  it('treats a file without any new field as before', () => {
    const s = steps(wo([{ type: 'steady', seconds: 10, watts: 150 }]));
    expect(s[0]).toEqual({
      index: 0,
      start: 0,
      seconds: 10,
      kind: 'steady',
      control: 'erg',
      name: 'Steady',
      watts: 150,
    });
  });
});
