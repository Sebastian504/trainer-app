import { WARMUP_S, warmupPhase, warmupPrompt, warmupSteps } from '../src/abilityRace';
import { describe, expect, it } from 'vitest';
import {
  fitAbility,
  measuredAbility,
  powerAt,
  raiseBy,
  withEfforts,
  stateOf,
  valuesAt,
  withRide,
  type Ability,
} from '../src/ability';
import { coaching, COURSES, whyNotCalibrated } from '../src/abilityRace';
import {
  currentCalibration,
  FROM_TEST,
  ProfileStore,
  type CalibrationEffort,
} from '../src/powerProfile';
import type { Ride, Sample } from '../src/types';

const DAY = 86_400_000;
const T0 = Date.parse('2026-01-01T10:00:00Z');

const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v),
  };
};
const measured = (cp = 217, wprime = 13.2): Ability => measuredAbility({ cp, wprime }, T0);
const flat = (watts: number, seconds: number) => Array.from({ length: seconds }, () => watts);

describe('the first measurement (FR-28.2)', () => {
  it('fits 3 min at 290 W and 12 min at 235 W', () => {
    const f = fitAbility({ seconds: 180, watts: 290 }, { seconds: 720, watts: 235 });
    expect(f.ok && Math.round(f.cp)).toBe(217);
    expect(f.ok && f.wprime).toBeCloseTo(13.2, 1);
  });
  it('asks to repeat the short race when the long one is as strong', () => {
    const f = fitAbility({ seconds: 180, watts: 235 }, { seconds: 720, watts: 235 });
    expect(f).toMatchObject({ ok: false, reason: 'order' });
    expect(!f.ok && f.message).toMatch(/short race again/);
  });
  it('limits W′ and takes CP from the long effort', () => {
    const f = fitAbility({ seconds: 120, watts: 700 }, { seconds: 900, watts: 200 });
    expect(f.ok && f.wprime).toBe(50);
    expect(f.ok && f.cp).toBeCloseTo(200 - 50000 / 900);
  });
  it('rejects a CP that is not plausible', () => {
    const f = fitAbility({ seconds: 150, watts: 800 }, { seconds: 900, watts: 700 });
    expect(f).toMatchObject({ ok: false, reason: 'limits' });
  });
});

describe('raising (FR-28.3)', () => {
  const v = { cp: 217, wprime: 13.2 };
  it('raises W′ from a 3 min best and leaves CP', () => {
    const r = raiseBy(v, { seconds: 180, watts: 310 });
    expect(r.cp).toBe(217);
    expect(r.wprime).toBeCloseTo((93 * 180) / 1000);
  });
  it('gives what exceeds 50 kJ of W′ to CP', () => {
    const r = raiseBy(v, { seconds: 180, watts: 600 });
    expect(r.wprime).toBe(50);
    expect(r.cp).toBeCloseTo(600 - 50000 / 180);
  });
  it('raises CP from a 20 min best and leaves W′', () => {
    const r = raiseBy(v, { seconds: 1200, watts: 250 });
    expect(r.wprime).toBe(13.2);
    expect(r.cp).toBeCloseTo(250 - 13200 / 1200);
  });
  it('never lowers either value', () => {
    for (const seconds of [180, 420, 720, 1200]) {
      for (let watts = 100; watts <= 900; watts += 7) {
        const r = raiseBy(v, { seconds, watts });
        expect(r.cp).toBeGreaterThanOrEqual(v.cp);
        expect(r.wprime).toBeGreaterThanOrEqual(v.wprime);
      }
    }
  });
});

describe('the fade beyond 20 minutes (FR-29)', () => {
  const v = { cp: 217, wprime: 13.2 };
  const HOUR = 3600;
  const atHour = powerAt(v, HOUR);

  it('leaves efforts up to 20 minutes on CP + W′ / T', () => {
    expect(powerAt(v, 1200)).toBeCloseTo(217 + 13200 / 1200, 6);
    expect(atHour).toBeCloseTo((217 + 13200 / HOUR) * (1 / 3) ** 0.11, 6);
  });

  it('takes an hour ridden at the curve as a confirmation, not as a rise', () => {
    const later = T0 + 130 * DAY;
    const a = withEfforts(measured(), [{ seconds: HOUR, watts: atHour * 0.99 }], later);
    expect(a.confirmedAt).toBe(new Date(later).toISOString());
    expect(a.cp).toBeCloseTo(217 * 0.99, 6);
  });

  it('raises CP by what a long effort is worth without the fade', () => {
    const up = raiseBy(v, { seconds: HOUR, watts: atHour * 1.05 });
    expect(powerAt(up, HOUR)).toBeCloseTo(atHour * 1.05, 6);
    expect(up.wprime).toBe(v.wprime);
  });

  it('fits a long race of more than 20 minutes to the same curve', () => {
    const f = fitAbility(
      { seconds: 180, watts: powerAt(v, 180) },
      { seconds: 1800, watts: powerAt(v, 1800) },
    );
    expect(f.ok && f.cp).toBeCloseTo(217, 6);
    expect(f.ok && f.wprime).toBeCloseTo(13.2, 6);
  });
});

describe('decline (FR-28.4)', () => {
  it('starts after 90 days, by 1 % for each further 30', () => {
    const a = measured(200, 20);
    expect(valuesAt(a, T0 + 119 * DAY).cp).toBe(200);
    expect(valuesAt(a, T0 + 120 * DAY)).toEqual({ cp: 198, wprime: 19.8 });
    expect(valuesAt(a, T0 + 150 * DAY).cp).toBeCloseTo(196);
  });
  it('stops at a confirmation, which keeps the values of that day', () => {
    const at = T0 + 150 * DAY;
    const a = measured(200, 20);
    const power = flat(0.98 * powerAt({ cp: 196, wprime: 19.6 }, 1200), 1200);
    const b = withRide(a, power, at);
    expect(valuesAt(b, at + 90 * DAY).cp).toBeCloseTo(196);
  });
  it('goes on through an easy ride', () => {
    const a = withRide(measured(200, 20), flat(100, 1300), T0 + 100 * DAY);
    expect(valuesAt(a, T0 + 120 * DAY).cp).toBe(198);
  });
  it('is provisional after 180 days without a ride, and stays so after one', () => {
    const a = measured();
    expect(stateOf(a, T0 + 179 * DAY)).toBe('measured');
    expect(stateOf(a, T0 + 180 * DAY)).toBe('provisional');
    const b = withRide(a, flat(100, 600), T0 + 200 * DAY);
    expect(stateOf(b, T0 + 201 * DAY)).toBe('provisional');
  });
  it('leaves an entered value alone', () => {
    const a = { ...measured(200, 20), measured: false };
    expect(valuesAt(a, T0 + 400 * DAY).cp).toBe(200);
  });
});

describe('the calibration efforts', () => {
  const effort = (watts: number, seconds: number, at = T0): CalibrationEffort => ({
    watts,
    seconds,
    at: new Date(at).toISOString(),
    course: COURSES.tokyo,
  });
  const store = (now = T0) => new ProfileStore(mem(), () => new Date(now));

  it('measures from both, and replaces an entered value', () => {
    const p = store();
    p.enter(300, 'entered');
    expect(p.addCalibration('short', effort(290, 180)).now).toBeUndefined();
    expect(p.addCalibration('long', effort(235, 720))).toMatchObject({ now: 217, measured: true });
    expect(p.state).toBe('measured');
    expect(p.enter(250, 'entered')).toMatch(/cannot be edited/);
  });
  it('replaces an effort only if it is higher', () => {
    const p = store();
    p.addCalibration('short', effort(290, 180));
    expect(p.addCalibration('short', effort(270, 180))).toMatchObject({ kept: 290 });
    expect(p.profile.calibration?.short?.watts).toBe(290);
  });
  it('can only raise what is measured', () => {
    const p = store();
    p.addCalibration('short', effort(290, 180));
    p.addCalibration('long', effort(235, 720));
    p.addCalibration('long', effort(180, 720));
    expect(p.threshold).toBe(217);
    p.addCalibration('long', effort(250, 720));
    expect(p.threshold).toBeGreaterThan(217);
  });
  describe('tests already ridden', () => {
    const test = (p: ProfileStore, minutes: number, watts: number, at = T0) =>
      p.addEffort({
        seconds: minutes * 60,
        watts,
        at: new Date(at).toISOString(),
        source: 'ride',
      });

    it('count a 3 min test as the short race', () => {
      const p = store();
      test(p, 3, 290);
      expect(p.measureFromTests()).toBeUndefined();
      expect(currentCalibration(p.profile, T0 + 1).short).toMatchObject({
        watts: 290,
        course: FROM_TEST,
      });
      expect(p.addCalibration('long', effort(235, 720, T0 + 1))).toMatchObject({ measured: true });
      expect(p.threshold).toBe(217);
    });
    it('measure without a race when both were ridden, once', () => {
      const p = store(T0 + DAY);
      p.enter(300, 'entered');
      test(p, 3, 290);
      test(p, 12, 235);
      expect(p.measureFromTests()).toEqual({ now: 217 });
      expect(p.state).toBe('measured');
      expect(p.measureFromTests()).toBeUndefined();
    });
    it('do not count when entered by hand, or ridden half a year ago', () => {
      const p = store(T0 + 181 * DAY);
      test(p, 3, 290);
      p.addEffort({
        seconds: 720,
        watts: 235,
        at: new Date(T0 + 180 * DAY).toISOString(),
        source: 'entered',
      });
      expect(currentCalibration(p.profile, T0 + 181 * DAY)).toEqual({});
    });
  });
  it('measures a provisional ability afresh, lower too', () => {
    let now = T0;
    const p = new ProfileStore(mem(), () => new Date(now));
    p.addCalibration('short', effort(290, 180));
    p.addCalibration('long', effort(235, 720));
    now = T0 + 200 * DAY;
    expect(p.state).toBe('provisional');
    expect(p.addCalibration('short', effort(240, 180, now)).measured).toBeUndefined();
    expect(p.addCalibration('long', effort(190, 720, now))).toMatchObject({ measured: true });
    expect(p.threshold).toBeLessThan(180);
    expect(p.state).toBe('measured');
  });
});

describe('whether a calibration race counts (FR-28.7)', () => {
  const race = (change: (r: Ride) => void = () => {}, seconds = 150): Ride => {
    const samples: Sample[] = Array.from({ length: seconds }, (_, i) => ({
      t: T0 + (i + 1) * 1000,
      power: 250,
      distance: i * 9,
      gear: 12,
      gradient: 0,
    }));
    const ride = {
      id: 'x',
      startedAt: T0,
      samples,
      events: [{ t: T0, type: 'start' }],
      status: 'running',
      calibration: { kind: 'short', course: COURSES.tokyo },
      route: {
        difficulty: 100,
        race: { startedAt: T0, seconds },
      },
    } as unknown as Ride;
    change(ride);
    return ride;
  };

  it('counts a race ridden in one piece', () => {
    expect(whyNotCalibrated(race())).toBeUndefined();
  });
  it('does not count a pause, a skip, or less than 100 %', () => {
    const paused = race((r) => r.events.push({ t: T0 + 60_000, type: 'stop' }));
    expect(whyNotCalibrated(paused)).toMatch(/paused/);
    expect(whyNotCalibrated(race((r) => (r.route!.skipped = 50)))).toMatch(/skipped/);
    expect(whyNotCalibrated(race((r) => (r.route!.eased = true)))).toMatch(/100 %/);
  });
  it('does not count a gap in the power readings', () => {
    const short = race((r) => r.samples.slice(10, 12).forEach((s) => delete s.power));
    expect(whyNotCalibrated(short)).toBeUndefined();
    const long = race((r) => r.samples.slice(10, 13).forEach((s) => delete s.power));
    expect(whyNotCalibrated(long)).toMatch(/power readings/);
  });
  it('asks for Zurich when Tokyo is finished under 2:00', () => {
    expect(whyNotCalibrated(race(undefined, 119))).toMatch(/Zurich/);
  });
});

describe('coaching (FR-28.8)', () => {
  it('follows the position on the course', () => {
    expect(coaching('short', 0.1, undefined, 300).prompt).toMatch(/Build up/);
    expect(coaching('short', 0.8, 200, 300)).toEqual({ prompt: 'Now everything you have.' });
    expect(coaching('long', 0.93, 200, 100).prompt).toBe('Empty the tank.');
  });
  it('shows the target in the first half, and says to ease off above it', () => {
    expect(coaching('long', 0.2, 230, 240)).toEqual({ prompt: 'Settle in. Breathe.', target: 230 });
    expect(coaching('long', 0.2, 230, 250).prompt).toBe('Ease off: 230 W is enough for now.');
  });
});

describe('the warm-up (FR-28.13)', () => {
  it('builds up, pushes shortly, and eases off before the start', () => {
    const steps = warmupSteps(200);
    expect(steps.map((s) => [s.start, s.watts])).toEqual([
      [0, 90],
      [40, 120],
      [80, 150],
      [120, 200],
      [150, 90],
    ]);
    expect(steps.reduce((a, s) => a + s.seconds, 0)).toBe(WARMUP_S);
    const prompts = [0, 119, 120, 150, 180].map((t) => warmupPrompt(warmupPhase(steps, t)));
    expect(prompts).toEqual([
      'Build up gently',
      'Build up gently',
      'Short push',
      'Get ready',
      'Get ready',
    ]);
  });
});
