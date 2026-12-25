import { describe, expect, it } from 'vitest';
import {
  buildRideCard,
  cardFigures,
  cardFilename,
  cardKind,
  CARD_H,
  CARD_W,
  MARGIN_X,
  MARGIN_Y,
  testResultLine,
} from '../src/rideImage';
import { bandColor, type RouteFile } from '../src/route';
import type { Ride, RideFtpResult, Sample } from '../src/types';
import { parseWorkout, resolveWorkout, type ResolvedWorkout } from '../src/workout';

const T0 = new Date(2026, 11, 21, 10, 0, 0).getTime();

function samples(n: number, make: (i: number) => Partial<Sample> = () => ({})): Sample[] {
  return Array.from({ length: n }, (_, i) => ({
    t: T0 + i * 1000,
    power: 200,
    cadence: 90,
    speed: 6,
    distance: i * 6,
    gear: 12,
    gradient: 0.03,
    ...make(i),
  }));
}

type Opts = Partial<Ride> & { n?: number; make?: (i: number) => Partial<Sample> };

function ride(over: Opts): Ride {
  const { n = 300, make, ...rest } = over;
  return {
    id: 'r',
    startedAt: T0,
    samples: samples(n, make),
    events: [
      { t: T0, type: 'start' },
      { t: T0 + n * 1000, type: 'stop' },
    ],
    status: 'stopped',
    ...rest,
  };
}

const routeFile = (name = 'Col de la Madone'): RouteFile =>
  ({
    format: 'trainer-app-route',
    version: 1,
    name,
    step: 10,
    elevation: [0, 1],
    lat: [0, 0],
    lon: [0, 0],
  }) as unknown as RouteFile;

const routeRide = (over: Opts = {}) =>
  ride({
    route: { file: routeFile(), difficulty: 100 },
    make: (i) => ({ altitude: 100 + i }),
    ...over,
  });

function resolved(json: unknown): ResolvedWorkout {
  const d = parseWorkout(json);
  if (!d.ok) throw new Error(d.error);
  const r = resolveWorkout(d.value, {});
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

const WORKOUT = resolved({
  name: 'Intervals',
  segments: [
    { type: 'steady', name: 'A', seconds: 100, watts: 150 },
    { type: 'steady', name: 'B', seconds: 100, watts: 200, control: 'sim' },
    { type: 'max', name: 'Max', seconds: 100 },
    { type: 'free', name: 'Free', seconds: 100, gradient: 2 },
  ],
});
const workoutRide = (over: Opts = {}) =>
  ride({ workout: { resolved: WORKOUT, values: {}, skips: [] }, ...over });

const texts = (svg: string) =>
  [
    ...svg.matchAll(
      /<text x="([\d.]+)" y="([\d.]+)" font-size="(\d+)"[^>]*text-anchor="(\w+)">([^<]*)<\/text>/g,
    ),
  ].map((m) => ({ x: +m[1]!, y: +m[2]!, px: +m[3]!, anchor: m[4]!, body: m[5]! }));

describe('ride card', () => {
  it('draws only the samples with an altitude, and only the ridden distance', () => {
    const full = buildRideCard(routeRide())!;
    const half = buildRideCard(routeRide({ n: 150 }))!;
    expect(full).toContain('0.0 km');
    expect(full).toContain('1.8 km'); // 299 s at 6 m/s
    expect(half).toContain('0.9 km');
    expect(half).not.toContain('1.8 km');
    // samples without an altitude do not move the end of the profile
    const gap = buildRideCard(routeRide({ make: (i) => (i < 100 ? { altitude: 5 + i } : {}) }))!;
    expect(gap).toContain('0.6 km');
    expect(gap).toContain('5 – 104 m');
  });

  it('stands distance and ascent on milestones over the profile, which stays below them', () => {
    // a climb that ends at its highest point, right under the milestones
    const svg = buildRideCard(routeRide({ make: (i) => ({ altitude: i }) }))!;
    const drawn = texts(svg);
    for (const body of ['Distance', 'Ascent', 'km', 'm']) {
      expect(drawn.map((t) => t.body)).toContain(body);
    }
    expect(svg.match(/fill="#fb923c"/g)!.length).toBeGreaterThanOrEqual(2);
    const bottom = drawn.find((t) => t.body === 'km')!.y;
    for (const [, d] of svg.matchAll(/<path d="(M[\d.,L]+Z)"/g)) {
      for (const [, x, y] of d!.matchAll(/([\d.]+),([\d.]+)/g)) {
        if (+x! > 750) expect(+y!).toBeGreaterThan(bottom);
      }
    }
    // a workout card has none
    expect(buildRideCard(workoutRide())).not.toContain('Ascent');
  });

  it('picks gradient colours like the app', () => {
    for (const g of [-0.02, 0.02, 0.06, 0.1, 0.14]) {
      const svg = buildRideCard(routeRide({ make: (i) => ({ altitude: i, gradient: g }) }))!;
      expect(svg).toContain(`fill="${bandColor(g * 100)}"`);
    }
  });

  it('leaves out figures without a value and spreads the rest evenly', () => {
    const r = routeRide();
    const labels = (x: Ride, ftp?: number) => cardFigures(x, 'route', { ftp }).map((f) => f.label);
    expect(labels(r)).not.toContain('Avg heart rate');
    expect(labels(r)).toContain('Norm. power W');
    expect(labels(routeRide({ n: 61 }), 200)).toContain('Norm. power W');
    const hr = routeRide({ make: (i) => ({ altitude: i, heartRate: 140 }) });
    expect(labels(hr)).toContain('Avg heart rate');
    // under 30 s of power: no normalised power, and no TSS on a workout card
    const short = workoutRide({ n: 25 });
    expect(cardFigures(short, 'workout', { ftp: 200 }).map((f) => f.label)).not.toContain('TSS');
    expect(cardFigures(workoutRide(), 'workout').map((f) => f.label)).not.toContain('TSS');
    expect(cardFigures(workoutRide(), 'workout', { ftp: 200 }).map((f) => f.label)).toContain(
      'TSS',
    );

    const svg = buildRideCard(routeRide({ make: (i) => ({ altitude: i, power: undefined }) }))!;
    const figs = texts(svg).filter((t) => t.px === 66);
    expect(figs.length).toBe(2); // time and speed: distance and ascent stand on milestones
    const rows = new Map<number, number[]>();
    for (const t of figs) rows.set(t.y, [...(rows.get(t.y) ?? []), t.x]);
    for (const xs of rows.values()) {
      const w = (1080 - 2 * MARGIN_X) / xs.length;
      xs.forEach((x, i) => expect(x).toBeCloseTo(MARGIN_X + (i + 0.5) * w, 0));
    }
  });

  it('has no card for a free ride or a ride under 60 s', () => {
    expect(buildRideCard(ride({}))).toBeUndefined();
    expect(buildRideCard(routeRide({ n: 59 }))).toBeUndefined();
    expect(buildRideCard(workoutRide({ n: 59 }))).toBeUndefined();
    expect(
      buildRideCard(routeRide({ make: (i) => (i === 0 ? { altitude: 3 } : {}) })),
    ).toBeUndefined();
    expect(cardKind(routeRide())).toBe('route');
    expect(cardKind(workoutRide())).toBe('workout');
  });

  it('dims workout steps that were not reached and draws a max effort full height in red', () => {
    const svg = buildRideCard(workoutRide({ n: 150 }))!;
    const op = (i: number) => new RegExp(`opacity="([\\d.]+)" data-step="${i}"`).exec(svg)![1];
    expect(op(0)).toBe('1');
    expect(op(1)).toBe('1'); // 150 s: half way into B
    expect(op(2)).toBe('0.25');
    expect(op(3)).toBe('0.25');
    const max = new RegExp('<rect[^>]*fill="#f87171"[^>]*data-step="2"').exec(svg)![0];
    const h = +/height="([\d.]+)"/.exec(max)![1]!;
    const others = [
      ...svg.matchAll(
        /<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="([\d.]+)" fill="(#b58cff|#60a5fa)"/g,
      ),
    ];
    expect(h).toBeGreaterThan(Math.max(...others.map((m) => +m[1]!)));
    const whole = buildRideCard(workoutRide({ n: 400 }))!;
    expect(whole).not.toContain('opacity="0.25"');
  });

  it('is 1080 × 698 with all text inside the safe area', () => {
    const cases = [
      routeRide({
        route: {
          file: routeFile('A very long route name that goes on and on and on'),
          difficulty: 80,
        },
      }),
      workoutRide({
        make: () => ({ heartRate: 150 }),
        n: 4000,
        ftpResults: [{ name: 'T', seconds: 1, plannedSeconds: 1, estimate: 232 }],
      }),
    ];
    for (const r of cases) {
      const svg = buildRideCard(r, { ftp: 250 })!;
      expect(svg).toContain(`width="${CARD_W}" height="${CARD_H}"`);
      for (const t of texts(svg)) {
        // Barlow Semi Condensed is narrow: about half an em a character
        const w = t.body.length * t.px * 0.52;
        const [a, b] =
          t.anchor === 'start'
            ? [t.x, t.x + w]
            : t.anchor === 'end'
              ? [t.x - w, t.x]
              : [t.x - w / 2, t.x + w / 2];
        expect(a).toBeGreaterThanOrEqual(MARGIN_X);
        expect(b).toBeLessThanOrEqual(CARD_W - MARGIN_X);
        expect(t.y - t.px).toBeGreaterThanOrEqual(MARGIN_Y - 10);
        expect(t.y).toBeLessThanOrEqual(CARD_H - MARGIN_Y);
        expect(t.px).toBeGreaterThanOrEqual(30);
      }
    }
  });

  it('says so when the difficulty is below 100 %', () => {
    expect(buildRideCard(routeRide({ route: { file: routeFile(), difficulty: 80 } }))).toContain(
      'Difficulty 80 %',
    );
    expect(buildRideCard(routeRide())).not.toContain('Difficulty');
  });

  it('shows the test result line for FTP, ramp and CP rides only', () => {
    const res = (r: Partial<RideFtpResult>): RideFtpResult => ({
      name: 'T',
      seconds: 1,
      plannedSeconds: 1,
      ...r,
    });
    expect(testResultLine(workoutRide({ ftpResults: [res({ estimate: 232 })] }))).toBe(
      'Estimated threshold power 232 W',
    );
    expect(
      testResultLine(workoutRide({ ftpResults: [res({ kind: 'ramp', estimate: 250 })] })),
    ).toBe('Estimated threshold power 250 W');
    expect(testResultLine(workoutRide({ ftpResults: [res({ kind: 'cp', cpWatts: 310 })] }))).toBe(
      'Test series effort 310 W',
    );
    expect(testResultLine(workoutRide())).toBeUndefined();
    expect(buildRideCard(workoutRide({ ftpResults: [res({ estimate: 232 })] }))).toContain(
      'Estimated threshold power 232 W',
    );
    expect(buildRideCard(workoutRide())).not.toContain('Estimated');
  });

  it('names the file after the ride and the card kind', () => {
    expect(cardFilename(routeRide())).toBe('2026-12-21-1000-col-de-la-madone-route.png');
    expect(cardFilename(workoutRide())).toBe('2026-12-21-1000-intervals-workout.png');
    expect(cardFilename(ride({}))).toBeUndefined();
  });

  it('holds no personal detail', () => {
    const svg = buildRideCard(workoutRide({ n: 400 }), { ftp: 250 })!;
    expect(svg).not.toContain('250 W');
  });
});
