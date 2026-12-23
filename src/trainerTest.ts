/**
 * The test ride of a trainer (FR-26.4 and FR-26.5). It sends gradients directly, without the gear
 * model. The fit, its checks, and the end of the gradient test are pure functions.
 */
import { G } from './gearing';
import type { MaxGradient } from './trainerProfile';

/** Part 1: gradients in percent, up and down so that drift cancels */
export const MASS_STEPS = [1, 2, 3, 4, 3, 2, 1];
export const MASS_STEP_S = 30;
export const SETTLE_S = 10;
/** Time to get up to speed before the first step */
export const LEAD_IN_S = 20;
export const TARGET_SPEED_KMH = 18;
const MIN_STEP_SAMPLES = 10;
const MAX_SPEED_DEVIATION = 0.15;
const MIN_R2 = 0.9;
const MAX_UP_DOWN = 0.15;
export const MIN_MASS = 30;
export const MAX_MASS = 150;

/** Part 2 */
export const GRADIENT_STEP_PCT = 2;
export const GRADIENT_STEP_S = 20;
/** The test goes this far past the reported maximum */
export const BEYOND_REPORTED_PCT = 4;
/** A step raises the force if it adds this share of what the trainer mass says it should */
const MIN_RISE = 0.5;

/** Slower than this is standing still */
const MIN_SPEED_MPS = 1;

/** One second of riding */
export interface TestReading {
  /** Watts */
  power: number;
  /** Wheel speed, m/s */
  speed: number;
}

export interface MassReading extends TestReading {
  /** Index into MASS_STEPS */
  step: number;
}

export type MassResult = { ok: true; mass: number; r2: number } | { ok: false; reason: string };

interface Point {
  x: number;
  y: number;
}

/** Least squares line through the points */
export function fitLine(points: Point[]): { slope: number; r2: number } {
  const n = points.length;
  const mx = points.reduce((a, p) => a + p.x, 0) / n;
  const my = points.reduce((a, p) => a + p.y, 0) / n;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const { x, y } of points) {
    xx += (x - mx) ** 2;
    xy += (x - mx) * (y - my);
    yy += (y - my) ** 2;
  }
  const slope = xx > 0 ? xy / xx : 0;
  return { slope, r2: xx > 0 && yy > 0 ? (xy * xy) / (xx * yy) : 0 };
}

const refuse = (reason: string): MassResult => ({ ok: false, reason });

/** The trainer mass from the measured seconds of part 1, or why it cannot be told */
export function fitMass(readings: MassReading[]): MassResult {
  const moving = readings.filter((r) => r.speed >= MIN_SPEED_MPS && r.power > 0);
  if (MASS_STEPS.some((_, i) => moving.filter((r) => r.step === i).length < MIN_STEP_SAMPLES)) {
    return refuse('There were not enough readings. Keep pedaling through every step.');
  }
  // the 5th and 95th percentile, so that one odd second does not spoil the test
  const speeds = moving.map((r) => r.speed).sort((a, b) => a - b);
  const at = (q: number) => speeds[Math.round(q * (speeds.length - 1))] as number;
  const median = at(0.5);
  if (Math.max(median - at(0.05), at(0.95) - median) > MAX_SPEED_DEVIATION * median) {
    return refuse('The speed varied by more than 15 %. Keep it steady.');
  }
  const point = (r: MassReading): Point => ({
    x: (MASS_STEPS[r.step] as number) / 100,
    y: r.power / r.speed,
  });
  const all = fitLine(moving.map(point));
  if (all.r2 < MIN_R2) {
    return refuse('The readings do not fit a straight line well enough.');
  }
  const top = MASS_STEPS.indexOf(Math.max(...MASS_STEPS));
  const up = fitLine(moving.filter((r) => r.step <= top).map(point)).slope;
  const down = fitLine(moving.filter((r) => r.step >= top).map(point)).slope;
  if (Math.abs(up - down) > MAX_UP_DOWN * Math.abs(all.slope)) {
    return refuse('The steps up and the steps down disagree by more than 15 %.');
  }
  const mass = all.slope / G;
  if (!(mass >= MIN_MASS && mass <= MAX_MASS)) {
    return refuse(`The result, ${Math.round(mass)} kg, is outside ${MIN_MASS} to ${MAX_MASS} kg.`);
  }
  return { ok: true, mass: Math.round(mass * 10) / 10, r2: all.r2 };
}

/** Average force of the pedaled seconds of one step, N; undefined with too few of them */
export function stepForce(readings: TestReading[]): number | undefined {
  const moving = readings.filter((r) => r.speed >= MIN_SPEED_MPS && r.power > 0);
  if (moving.length < MIN_STEP_SAMPLES) return undefined;
  return moving.reduce((a, r) => a + r.power / r.speed, 0) / moving.length;
}

export interface GradientStep {
  pct: number;
  /** N */
  force: number;
}

/** The steps of part 2 in percent: from the flat to the reported maximum plus 4 % */
export function gradientSteps(reportedMaxPct: number): number[] {
  const limit = reportedMaxPct + BEYOND_REPORTED_PCT;
  const steps = [0];
  for (let p = GRADIENT_STEP_PCT; p < limit; p += GRADIENT_STEP_PCT) steps.push(p);
  if (limit > 0) steps.push(limit);
  return steps;
}

/** The last gradient that raised the force, in the steps measured so far */
function lastRaise(measured: GradientStep[], mass: number) {
  let top = measured[0];
  for (let i = 1; i < measured.length; i++) {
    const step = measured[i] as GradientStep;
    const wanted = (mass * G * (step.pct - (top as GradientStep).pct)) / 100;
    if (step.force - (top as GradientStep).force < MIN_RISE * wanted) {
      return { pct: (top as GradientStep).pct, flat: true };
    }
    top = step;
  }
  return { pct: top?.pct ?? 0, flat: false };
}

/**
 * Is part 2 over after these steps? `stopped`: the rider, or a refused command, ends it here.
 * No result when the rider stopped before any step raised the force.
 */
export function gradientResult(
  measured: GradientStep[],
  steps: number[],
  mass: number,
  stopped?: 'rider' | 'trainer',
): { done: boolean; result?: MaxGradient } {
  const { pct, flat } = lastRaise(measured, mass);
  if (flat || measured.length >= steps.length || stopped === 'trainer') {
    return { done: true, ...(measured.length ? { result: { pct } } : {}) };
  }
  if (stopped === 'rider') {
    return { done: true, ...(measured.length > 1 ? { result: { pct, atLeast: true } } : {}) };
  }
  return { done: false };
}

/** The two tests, each run on its own */
export type TestKind = 'mass' | 'gradient';
export type TestPhase = TestKind | 'done' | 'cancelled';

export interface TrainerTestDeps {
  /** Bluetooth name of the trainer under test */
  name: string;
  reportedMaxPct: number;
  /** The mass in the profile: the gradient test judges by it how much a step should add */
  trainerMass: number;
  /** Send this gradient; rejects when the trainer refuses it */
  send: (gradientPct: number) => void | Promise<void>;
  read: () => Partial<TestReading>;
  onChange: () => void;
}

/** Runs the test, one tick a second. Nothing is stored here: the rider saves the result. */
export class TrainerTest {
  phase: TestPhase;
  mass?: MassResult;
  maxGradient?: MaxGradient;
  /** Seconds into the lead-in, then into the step */
  private elapsed = 0;
  private step = -1;
  private readings: MassReading[] = [];
  private stepReadings: TestReading[] = [];
  private measured: GradientStep[] = [];
  private steps: number[] = [];
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    readonly kind: TestKind,
    private deps: TrainerTestDeps,
  ) {
    this.phase = kind;
  }

  get name(): string {
    return this.deps.name;
  }

  get running(): boolean {
    return this.phase === 'mass' || this.phase === 'gradient';
  }

  /** Still getting up to speed before part 1 */
  get leadIn(): boolean {
    return this.phase === 'mass' && this.step < 0;
  }

  /** The gradient in force, percent */
  get gradient(): number {
    if (this.phase === 'gradient') return this.steps[this.step] ?? 0;
    return MASS_STEPS[Math.max(0, this.step)] as number;
  }

  get remainingSeconds(): number {
    const left = MASS_STEPS.length - 1 - this.step;
    return left * MASS_STEP_S + (this.leadIn ? LEAD_IN_S : MASS_STEP_S) - this.elapsed;
  }

  start(): void {
    if (this.kind === 'mass') return this.begin('mass', -1);
    this.steps = gradientSteps(this.deps.reportedMaxPct);
    this.begin('gradient', 0);
  }

  /** There is something to keep */
  get hasResult(): boolean {
    return this.phase === 'done' && (!!this.mass?.ok || !!this.maxGradient);
  }

  /** The rider ends the test. The mass test is then lost, the gradient test gives "at least". */
  stop(): void {
    if (this.phase === 'gradient') this.finishGradient('rider');
    else if (this.phase === 'mass') this.cancel();
  }

  cancel(): void {
    this.end('cancelled');
  }

  private begin(phase: 'mass' | 'gradient', step: number): void {
    this.phase = phase;
    this.step = step;
    this.elapsed = 0;
    this.stepReadings = [];
    this.timer = setInterval(() => this.tick(), 1000);
    this.command();
    this.deps.onChange();
  }

  private end(phase: TestPhase): void {
    clearInterval(this.timer);
    this.phase = phase;
    this.deps.onChange();
  }

  private command(): void {
    const phase = this.phase;
    const step = this.step;
    const failed = (e: unknown) => {
      if (this.phase !== phase || this.step !== step) return;
      // a gradient the trainer refuses is one it does not deliver
      if (phase === 'gradient') return this.finishGradient('trainer');
      const why = e instanceof Error ? e.message : String(e);
      this.mass = { ok: false, reason: `The trainer did not take the command: ${why}` };
      this.end('done');
    };
    try {
      void Promise.resolve(this.deps.send(this.gradient)).catch(failed);
    } catch (e) {
      failed(e);
    }
  }

  private tick(): void {
    this.elapsed++;
    if (this.leadIn) {
      if (this.elapsed >= LEAD_IN_S) this.next();
    } else {
      const { power, speed } = this.deps.read();
      if (this.elapsed > SETTLE_S && power !== undefined && speed !== undefined) {
        if (this.phase === 'mass') this.readings.push({ step: this.step, power, speed });
        else this.stepReadings.push({ power, speed });
      }
      if (this.phase === 'mass') {
        if (this.elapsed >= MASS_STEP_S) this.next();
      } else if (this.elapsed >= GRADIENT_STEP_S) {
        // a step the rider did not pedal through goes on until there is enough of it
        const force = stepForce(this.stepReadings);
        if (force !== undefined) {
          this.measured.push({ pct: this.gradient, force });
          if (this.finishGradient()) return;
          this.next();
        }
      }
    }
    if (this.running) {
      this.command();
      this.deps.onChange();
    }
  }

  private next(): void {
    this.step++;
    this.elapsed = 0;
    this.stepReadings = [];
    if (this.phase === 'mass' && this.step >= MASS_STEPS.length) {
      this.mass = fitMass(this.readings);
      this.end('done');
    }
  }

  private finishGradient(stopped?: 'rider' | 'trainer'): boolean {
    const { done, result } = gradientResult(
      this.measured,
      this.steps,
      this.deps.trainerMass,
      stopped,
    );
    if (!done) return false;
    this.maxGradient = result;
    this.end('done');
    return true;
  }
}
