import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RACE_COURSES } from '../src/courses';
import {
  convert,
  equivalentPower,
  parOf,
  parPower,
  positionAt,
  steadyRide,
  timeAt,
  totalOf,
} from '../src/par';
import { bodyOf } from '../src/physics';
import { parseRouteText, type Route } from '../src/route';
import {
  beyondBoard,
  bestOf,
  boardOf,
  formatScore,
  placeOf,
  raceForm,
  scoreOf,
  unofficialOf,
  type BoardEntry,
} from '../src/score';
import { DEFAULT_SETTINGS } from '../src/types';
import { buildRoutes } from '../build/routesPlugin';

const route = (file: string): Route => {
  const r = parseRouteText(readFileSync(`routes/${file}.gpx`, 'utf8'), file);
  if (!r.ok) throw new Error(r.error);
  return r.value.route;
};
const body = bodyOf(DEFAULT_SETTINGS);
const rider = { cp: 200, wprime: 15 };

describe('par (FR-29.1)', () => {
  it('is the time at the one power the ability predicts for it', () => {
    for (const file of ['Tokyo', 'Montreal']) {
      const par = parOf(route(file), rider, body);
      expect(par.power).toBeCloseTo(parPower(rider, par.seconds), 0);
      expect(totalOf(steadyRide(route(file), par.power, body))).toBeCloseTo(par.seconds, 5);
    }
  });

  it('allows for fading beyond 40 minutes', () => {
    expect(parPower(rider, 1200)).toBeCloseTo(200 + 15000 / 1200, 6);
    expect(parPower(rider, 4800)).toBeCloseTo((200 + 15000 / 4800) * 0.25 ** 0.11, 6);
  });

  it('is shorter with more threshold power, and longer with more mass on a climb', () => {
    const climb = route('Col de la Madone');
    const par = parOf(climb, rider, body).seconds;
    expect(parOf(climb, { ...rider, cp: 220 }, body).seconds).toBeLessThan(par);
    expect(parOf(climb, rider, { ...body, massKg: body.massKg + 5 }).seconds).toBeGreaterThan(par);
  });

  it('knows the time at every position, and the position at every time', () => {
    const par = parOf(route('Montreal'), rider, body);
    expect(timeAt(par, par.length)).toBe(par.seconds);
    expect(timeAt(par, 0)).toBe(0);
    for (const x of [10, 1000, 4321, 7990]) {
      expect(positionAt(par, timeAt(par, x))).toBeCloseTo(x, 3);
    }
    expect(positionAt(par, par.seconds + 60)).toBe(par.length);
  });

  it('gives the equivalent power of a time back', () => {
    const r = route('Montreal');
    const seconds = totalOf(steadyRide(r, 230, body));
    expect(equivalentPower(r, seconds, body)).toBeCloseTo(230, 0);
  });

  it('changes a score by under 1 % for 5 kg at the same power, on every race course', () => {
    const built = buildRoutes('routes');
    for (const id of RACE_COURSES) {
      const r = built.find((b) => `builtin:${b.id}` === id)!.route;
      // the same power as the lighter rider's par
      const light = parOf(r, rider, body);
      const heavy = { ...body, massKg: body.massKg + 5 };
      const change = scoreOf(
        totalOf(steadyRide(r, light.power, heavy)),
        parOf(r, rider, heavy).seconds,
      );
      expect(Math.abs(change), id).toBeLessThan(0.01);
    }
  });

  it('places a performance on your par with exactly its score', () => {
    const r = route('Montreal');
    const theirPar = parOf(r, { cp: 280, wprime: 20 }, body);
    const theirs = steadyRide(r, 300, body);
    const yourPar = parOf(r, rider, body);
    const ghost = convert(theirs, theirPar, yourPar);
    expect(scoreOf(totalOf(ghost), yourPar.seconds)).toBeCloseTo(
      scoreOf(totalOf(theirs), theirPar.seconds),
      10,
    );
    // and position by position
    const x = 3000;
    expect(timeAt(ghost, x) / timeAt(yourPar, x)).toBeCloseTo(
      timeAt(theirs, x) / timeAt(theirPar, x),
      4,
    );
  });
});

let n = 0;
const entry = (over: Partial<BoardEntry> = {}): BoardEntry => {
  n++;
  return {
    id: `e${n}`,
    course: 'a',
    route: 'builtin:tokyo',
    name: 'Tokyo',
    date: n,
    seconds: 300,
    par: 300,
    score: 0,
    equivalent: 200,
    share: 1,
    model: 1,
    parVersion: 1,
    cp: 200,
    wprimeKj: 15,
    riderMass: 75,
    bikeMass: 9,
    cda: 0.32,
    crr: 0.005,
    trace: [],
    step: 25,
    length: 1000,
    parTimes: [],
    ...over,
  };
};

describe('scores and boards (FR-29.3, FR-29.5, FR-29.7)', () => {
  it('reads as time and percent, with a sign', () => {
    expect(formatScore(2232, 2280)).toBe('−0:48 · −2.1 %');
    expect(formatScore(312, 300)).toBe('+0:12 · +4.0 %');
    expect(formatScore(300, 300)).toBe('±0:00 · ±0.0 %');
  });

  it('ranks only a measured ability, and not a ride far under par', () => {
    expect(unofficialOf('measured', 1.05)).toBeUndefined();
    expect(unofficialOf('measured', 1.051)).toBe('far');
    expect(unofficialOf('entered', 1)).toBe('entered');
    expect(unofficialOf('provisional', 1)).toBe('provisional');
  });

  it('keeps unofficial scores apart, and says the place they would have had', () => {
    const list = [entry({ score: -0.02 }), entry({ score: 0.01 })];
    const mine = entry({ score: 0, unofficial: 'entered' });
    expect(placeOf(list, mine)).toBe(2);
    const board = boardOf([...list, mine]);
    expect(board.ranked.map((e) => e.score)).toEqual([-0.02, 0.01]);
    expect(board.unofficial).toEqual([mine]);
    expect(bestOf([...list, mine])!.score).toBe(-0.02);
    expect(bestOf([mine])).toBe(mine);
    expect(bestOf([entry({ unofficial: 'far' })])).toBeUndefined();
  });

  it('does not rank entries of another model or formula', () => {
    const old = entry({ parVersion: 0, score: -0.5 });
    expect(boardOf([old]).earlier).toEqual([old]);
    expect(boardOf([old]).ranked).toEqual([]);
  });

  it('still ranks a score of the first formula where its par has not changed', () => {
    const short = entry({ parVersion: 1, par: 1200 });
    const long = entry({ parVersion: 1, par: 1201 });
    expect(boardOf([short, long]).ranked).toEqual([short]);
    expect(boardOf([short, long]).earlier).toEqual([long]);
  });

  it('takes form from the best 5 of the last 10 ranked races, and needs 3', () => {
    const shares = [1.2, 0.9, 0.91, 0.92, 0.93, 0.94, 0.95, 0.96, 0.97, 0.98, 0.99];
    const list = shares.map((share, i) => entry({ share, date: i, course: `c${i % 2}` }));
    expect(raceForm(list.slice(0, 2))).toBeUndefined();
    // the first, strongest, race is the eleventh from the end
    expect(raceForm(list)).toBeCloseTo((0.95 + 0.96 + 0.97 + 0.98 + 0.99) / 5, 10);
  });

  it('keeps 10 a course, and the last 10 ranked races', () => {
    // the worse the score, the older
    const good = Array.from({ length: 12 }, (_, i) => entry({ score: -1 + i / 100, date: 12 - i }));
    const late = entry({ score: 1, date: 100 });
    // the latest race is the worst, but race form needs it; the two next worst go
    expect(beyondBoard([...good, late]).map((e) => e.date)).toEqual([2, 1]);
    // ten newer races elsewhere, and it is only one too many on its own board
    const newer = Array.from({ length: 10 }, (_, i) => entry({ course: 'b', date: 200 + i }));
    expect(beyondBoard([...good, late, ...newer]).map((e) => e.date)).toEqual([2, 1, 100]);
  });
});
