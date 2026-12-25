import { describe, expect, it } from 'vitest';
import {
  EXPIRY_DAYS,
  ProfileStore,
  averagePower,
  bandOf,
  bestAverage,
  checkEffort,
  estimateCp,
  fitCp,
  ftpFromLevel,
  thresholdOfferFromRide,
  nextEffortMinutes,
  prefillValues,
  rampEstimate,
  readProfile,
  recentEffort,
  replacedBy,
  seriesState,
  sourceNote,
  type CpEffort,
  type PowerProfile,
} from '../src/powerProfile';
import type { ParamDef } from '../src/workout';

let n = 0;
const effort = (minutes: number, watts: number, at = '2026-12-01T10:00:00Z'): CpEffort => ({
  id: `e${n++}`,
  seconds: minutes * 60,
  watts,
  at,
  source: 'ride',
});
const day = (d: number) => `2026-11-${String(d).padStart(2, '0')}T10:00:00Z`;
const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    m,
  };
};

describe('bands', () => {
  it('puts the edges in the right band', () => {
    const b = (min: number) => bandOf(min * 60);
    expect([1.9, 2, 4, 4.9, 5, 9, 9.9, 10, 20, 20.1].map(b)).toEqual([
      undefined,
      'short',
      'short',
      'short',
      'medium',
      'medium',
      'medium',
      'long',
      'long',
      undefined,
    ]);
  });
});

describe('the CP fit', () => {
  // CP 250 W, W′ 20 kJ: work = 250 t + 20000
  const exact = (min: number) => Math.round(250 + 20000 / (min * 60));
  it('gives the line exactly through two efforts', () => {
    const f = fitCp([
      { seconds: 180, watts: 250 + 20000 / 180 },
      { seconds: 720, watts: 250 + 20000 / 720 },
    ]);
    expect(f.cp).toBeCloseTo(250, 6);
    expect(f.wprimeJ).toBeCloseTo(20000, 4);
  });
  it('is provisional with two efforts and complete with three, against a hand calculation', () => {
    const two = estimateCp([effort(3, exact(3)), effort(12, exact(12))]);
    expect(two).toMatchObject({ ok: true, complete: false });
    if (two.ok) {
      expect(two.cp).toBeCloseTo(250, 0);
      expect(two.wprime).toBeCloseTo(20, 0);
    }
    const three = estimateCp([effort(3, exact(3)), effort(7, exact(7)), effort(12, exact(12))]);
    expect(three).toMatchObject({ ok: true, complete: true });
  });
  it('uses least squares for three efforts (hand-computed)', () => {
    // points (t, work): (180, 180*400=72000), (420, 420*330=138600), (720, 720*300=216000)
    // mean t = 440, mean w = 142200; Sxx = 260²+20²+280² = 67600+400+78400 = 146400
    // Sxy = (-260)(-70200)+(-20)(-3600)+(280)(73800) = 18252000+72000+20664000 = 38988000
    // CP = 38988000/146400 = 266.311..., W′ = 142200 - CP*440 = 25030.1 J
    const r = estimateCp([effort(3, 400), effort(7, 330), effort(12, 300)]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.cp).toBe(266);
      expect(r.wprime).toBe(25);
    }
  });
  it('needs a short and a long effort', () => {
    expect(estimateCp([effort(3, 400), effort(7, 330)])).toMatchObject({
      ok: false,
      reason: 'not-enough',
    });
    expect(estimateCp([])).toMatchObject({ ok: false });
  });
  it('refuses powers that do not fall with duration and names the shorter effort', () => {
    const r = estimateCp([effort(3, 280), effort(12, 300)]);
    expect(r).toMatchObject({ ok: false, reason: 'order' });
    if (!r.ok) expect(r.message).toMatch(/Redo the 3 min effort/);
    const r3 = estimateCp([effort(3, 400), effort(7, 290), effort(12, 300)]);
    expect(r3).toMatchObject({ ok: false, reason: 'order' });
    if (!r3.ok) expect(r3.redo?.seconds).toBe(420);
  });
  it('refuses CP or W′ outside the limits', () => {
    // CP 700, W′ 10 kJ
    const hi = estimateCp([
      effort(3, Math.round(700 + 10000 / 180)),
      effort(12, Math.round(700 + 10000 / 720)),
    ]);
    expect(hi).toMatchObject({ ok: false, reason: 'limits' });
    // W′ 1 kJ
    const lo = estimateCp([
      effort(3, Math.round(250 + 1000 / 180)),
      effort(12, Math.round(250 + 1000 / 720)),
    ]);
    expect(lo).toMatchObject({ ok: false, reason: 'limits' });
    // W′ 60 kJ
    const big = estimateCp([
      effort(3, Math.round(250 + 60000 / 180)),
      effort(12, Math.round(250 + 60000 / 720)),
    ]);
    expect(big).toMatchObject({ ok: false, reason: 'limits' });
  });
});

describe('the series', () => {
  it('uses the newest effort of a band', () => {
    const old = effort(3, 400, day(1));
    const fresh = effort(4, 390, day(10));
    const st = seriesState([old, fresh]);
    expect(st.used.short).toBe(fresh);
  });
  it('expires an effort more than 42 days older than the newest', () => {
    const d = (days: number) =>
      new Date(Date.parse('2026-12-01T10:00:00Z') - days * 86_400_000).toISOString();
    const st = seriesState([effort(3, 400, d(EXPIRY_DAYS)), effort(12, 300, d(0))]);
    expect(st.expired).toEqual([]);
    const st2 = seriesState([effort(3, 400, d(EXPIRY_DAYS + 1)), effort(12, 300, d(0))]);
    expect(st2.expired).toEqual(['short']);
    expect(st2.missing).toEqual(['short', 'medium']);
    expect(estimateCp([effort(3, 400, d(43)), effort(12, 300, d(0))])).toMatchObject({ ok: false });
  });
  it('suggests 3, then 12, then 7 min, then the oldest band', () => {
    expect(nextEffortMinutes([])).toBe(3);
    expect(nextEffortMinutes([effort(3, 400, day(1))])).toBe(12);
    expect(nextEffortMinutes([effort(3, 400, day(1)), effort(12, 300, day(2))])).toBe(7);
    expect(nextEffortMinutes([effort(12, 300, day(2))])).toBe(3);
    const all = [effort(7, 330, day(5)), effort(3, 400, day(3)), effort(12, 300, day(4))];
    expect(nextEffortMinutes(all)).toBe(3);
    expect(
      nextEffortMinutes([effort(7, 330, day(3)), effort(3, 400, day(5)), effort(12, 300, day(4))]),
    ).toBe(7);
  });
  it('warns about an effort in the last 24 hours, and about replacing a band', () => {
    const e = effort(3, 400, '2026-12-01T10:00:00Z');
    expect(recentEffort([e], Date.parse('2026-12-02T09:59:00Z'))).toBe(e);
    expect(recentEffort([e], Date.parse('2026-12-02T10:01:00Z'))).toBeUndefined();
    expect(replacedBy([e], 4)).toBe(e);
    expect(replacedBy([e], 12)).toBeUndefined();
  });
});

describe('effort checks', () => {
  const full = Array.from({ length: 180 }, () => 300);
  it('needs the full length and 90 % of the seconds with power', () => {
    expect(checkEffort(full, 180, 180)).toBeUndefined();
    expect(checkEffort(full.slice(0, 100), 180, 100)).toMatch(/stopped after 1:40 of 3:00/);
    expect(
      checkEffort(
        full.map((p, i) => (i < 18 ? undefined : p)),
        180,
        180,
      ),
    ).toBeUndefined(); // exactly 90 %
    expect(
      checkEffort(
        full.map((p, i) => (i < 19 ? undefined : p)),
        180,
        180,
      ),
    ).toMatch(/90 %/);
  });
});

describe('FTP from rides and tests', () => {
  it('finds the best average with gaps and ties', () => {
    expect(bestAverage([1, 2, 3, 4], 2)).toBe(3.5);
    expect(bestAverage([undefined, 10, 10, undefined], 2)).toBe(10);
    expect(bestAverage([5, undefined, 5], 3)).toBeCloseTo(10 / 3);
    expect(bestAverage([1, 2], 3)).toBeUndefined();
    expect(bestAverage([4, 4, 4], 2)).toBe(4);
  });
  it('offers 95 % of the best 20 minutes', () => {
    const ride = Array.from({ length: 1800 }, (_, i) => (i < 1200 ? 200 : 100));
    expect(thresholdOfferFromRide(ride)).toBe(190);
    expect(thresholdOfferFromRide(ride.slice(0, 1100))).toBeUndefined();
    const gappy = ride.map((p, i) => (i % 2 ? undefined : p));
    expect(thresholdOfferFromRide(gappy)).toBeUndefined(); // under 20 min of readings
  });
  it('estimates from the best minute of a ramp, with the 120 s minimum', () => {
    const power = Array.from({ length: 300 }, (_, i) => 100 + i);
    expect(rampEstimate(power, 300)).toEqual({ best60: 370, estimate: 278 });
    expect(rampEstimate(power.slice(0, 100), 100)).toEqual({ best60: 170, estimate: undefined });
    expect(rampEstimate(power.slice(0, 30), 30)).toEqual({});
  });
  it('multiplies W/kg by mass and rounds to 5 W', () => {
    expect(ftpFromLevel(2.5, 75)).toBe(190);
    expect(ftpFromLevel(3.0, 78)).toBe(235);
    expect(ftpFromLevel(1.5, 61)).toBe(90);
  });
  it('averages the readings it has', () => {
    expect(averagePower([100, undefined, 200])).toBe(150);
    expect(averagePower([undefined])).toBeUndefined();
  });
});

describe('pre-filling parameters', () => {
  const param = (extra: Partial<ParamDef> = {}): ParamDef => ({
    id: 'ftp',
    label: 'FTP',
    default: 150,
    min: 40,
    max: 600,
    step: 5,
    source: 'ftp',
    ...extra,
  });
  const prof = (ftp?: number): PowerProfile => ({
    efforts: [],
    ...(ftp
      ? {
          ability: {
            cp: ftp,
            wprime: 15,
            measured: false,
            source: 'entered' as const,
            date: '2026-12-01',
            confirmedAt: '2026-12-01T00:00:00.000Z',
          },
        }
      : {}),
  });
  it('prefers the profile, then the last used value, then the default', () => {
    expect(prefillValues([param()], { profile: prof(250), lastUsed: { ftp: 200 } })).toEqual({
      ftp: 250,
    });
    expect(prefillValues([param()], { profile: prof(), lastUsed: { ftp: 200 } })).toEqual({
      ftp: 200,
    });
    expect(prefillValues([param()], { profile: prof() })).toEqual({ ftp: 150 });
  });
  it('scales, rounds to the step, and limits to min and max', () => {
    const p = param({ scale: 0.4, min: 30, max: 400 });
    expect(prefillValues([p], { profile: prof(252) })).toEqual({ ftp: 100 });
    expect(
      prefillValues([param({ scale: 0.08, step: 1, min: 5, max: 60 })], { profile: prof(250) }),
    ).toEqual({ ftp: 20 });
    expect(prefillValues([param()], { profile: prof(600), lastUsed: {} })).toEqual({ ftp: 600 });
    expect(prefillValues([param({ max: 300 })], { profile: prof(500) })).toEqual({ ftp: 300 });
    expect(prefillValues([param({ min: 100 })], { profile: prof(40) })).toEqual({ ftp: 100 });
    expect(prefillValues([param({ step: 10, min: 40 })], { profile: prof(247) })).toEqual({
      ftp: 250,
    });
  });
  it('fills cp, wprime and the next CP effort from their sources', () => {
    const profile: PowerProfile = {
      efforts: [effort(3, 400, day(1))],
      ability: {
        cp: 262,
        wprime: 18.4,
        measured: false,
        source: 'tested',
        date: '2026-12-01',
        confirmedAt: '2026-12-01T00:00:00.000Z',
      },
    };
    const ps: ParamDef[] = [
      param({ id: 'cp', source: 'cp', step: 1 }),
      param({ id: 'w', source: 'wprime', min: 2, max: 50, step: 0.1 }),
      param({ id: 'e', source: 'cpNextEffort', default: 3, min: 2, max: 20, step: 1 }),
    ];
    expect(prefillValues(ps, { profile })).toEqual({ cp: 262, w: 18.4, e: 12 });
  });
  it('leaves a parameter without a source as it was', () => {
    expect(
      prefillValues([{ id: 'r', label: 'R', default: 5, min: 1, max: 12, step: 1 }], {
        profile: prof(),
        lastUsed: { r: 7 },
      }),
    ).toEqual({ r: 7 });
  });
});

describe('source notes', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  it('says where a value came from', () => {
    const p = (source: 'tested' | 'estimated', date: string): PowerProfile => ({
      efforts: [],
      ability: {
        cp: 200,
        wprime: 15,
        measured: false,
        source,
        date,
        confirmedAt: `${date}T00:00:00.000Z`,
      },
    });
    expect(sourceNote('ftp', p('tested', '2026-10-12'), now).text).toBe(
      'your threshold power, tested 12 Oct, consider retesting',
    );
    expect(sourceNote('ftp', p('tested', '2026-12-10'), now).text).toBe(
      'your threshold power, tested 10 Dec',
    );
    expect(sourceNote('ftp', p('estimated', '2026-12-10'), now).text).toBe(
      'your threshold power, rough estimate',
    );
    expect(sourceNote('ftp', { efforts: [] }, now)).toMatchObject({ missing: true, link: true });
    expect(sourceNote('ftp', { efforts: [] }, now).text).toBe(
      'no threshold power set, easy example value',
    );
  });
});

describe('the profile store', () => {
  it('reads the old FTP key as a tested, entered value', () => {
    const s = mem();
    s.setItem('trainer-app.ftp', JSON.stringify({ watts: 232, testedAt: '2026-12-12' }));
    expect(readProfile(s).ability).toMatchObject({
      cp: 232,
      wprime: 15,
      measured: false,
      source: 'tested',
      date: '2026-12-12',
    });
  });
  it('takes over the CP with its W′, else the FTP (FR-28.1)', () => {
    const value = (v: number) => ({ value: v, source: 'tested', date: '2026-12-01' });
    const s = mem();
    s.setItem(
      'trainer-app.profile',
      JSON.stringify({ ftp: value(250), cp: value(262), wprime: value(18.4), efforts: [] }),
    );
    expect(readProfile(s).ability).toMatchObject({ cp: 262, wprime: 18.4, measured: false });
    s.setItem('trainer-app.profile', JSON.stringify({ ftp: value(250), efforts: [] }));
    expect(readProfile(s).ability).toMatchObject({ cp: 250, wprime: 15 });
  });
  it('keeps limits and persists across a reload', () => {
    const s = mem();
    const p = new ProfileStore(s, () => new Date('2026-12-20T10:00:00Z'));
    expect(p.enter(39, 'entered')).toMatch(/40 to 600/);
    expect(p.enter(601, 'entered')).toBeDefined();
    expect(p.enter(245, 'entered', 51)).toMatch(/kJ/);
    expect(p.enter(245, 'entered')).toBeUndefined();
    const e = p.addEffort({ seconds: 180, watts: 400, at: '2026-12-20T10:00:00Z', source: 'ride' });
    const again = new ProfileStore(s);
    expect(again.profile.ability).toMatchObject({ cp: 245, wprime: 15, date: '2026-12-20' });
    expect(again.profile.efforts).toHaveLength(1);
    again.removeEffort(e.id);
    expect(again.profile.efforts).toHaveLength(0);
    again.clearEntered();
    expect(new ProfileStore(s).profile.ability).toBeUndefined();
  });
  it('keeps the threshold power when the efforts are deleted', () => {
    const p = new ProfileStore(mem());
    p.enter(262, 'tested', 18);
    const e = p.addEffort({
      seconds: 180,
      watts: 400,
      at: new Date().toISOString(),
      source: 'ride',
    });
    p.removeEffort(e.id);
    p.clearEfforts();
    expect(p.threshold).toBe(262);
    expect(p.profile.ability?.wprime).toBe(18);
  });
  it('drops values that are not valid', () => {
    const s = mem();
    s.setItem(
      'trainer-app.profile',
      JSON.stringify({ ftp: { value: 5, source: 'entered', date: 'x' }, efforts: [{}] }),
    );
    expect(readProfile(s)).toEqual({ efforts: [] });
  });
});
