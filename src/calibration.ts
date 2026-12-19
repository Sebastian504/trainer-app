import { G, cwOf, simulationParams, type InclinationRange } from './gearing';
import type { Settings } from './types';

/** PRD calibration ride: step through all gears at a steady cadence and log the power. */
export const TARGET_CADENCE = 90;
export const CADENCE_TOLERANCE = 5;
export const STEP_SECONDS = 25;
/** Readings from the first part of each step are dropped while the trainer settles */
export const SETTLE_SECONDS = 10;
/** Time to get the flywheel and your legs up to speed before gear 1 starts counting */
export const LEAD_IN_SECONDS = 30;
/** Gradients offered for the ride. 0 % is what the PRD acceptance criterion is about. */
export const GRADIENT_CHOICES = [0, 0.01, 0.02, 0.03, 0.05];
/** Below this the rider is freewheeling; those seconds are left out of the averages */
export const MIN_PEDALLING_RPM = 20;
/** A step needs this many pedalling seconds to count */
export const MIN_VALID_SAMPLES = 5;
/** PRD acceptance: each step changes power by 5-20% */
export const MIN_STEP_PCT = 5;
export const MAX_STEP_PCT = 20;

export interface Reading {
  power?: number;
  cadence?: number;
  /** Real (trainer) speed, m/s */
  realSpeed?: number;
}

export interface StepResult {
  gear: number;
  ratio: number;
  k: number;
  /** Average over the measuring part of the step; undefined when no data came in */
  power?: number;
  cadence?: number;
  realSpeed?: number;
  /** Pedalling seconds that went into the averages */
  samples: number;
  cadenceOk: boolean;
  /** Enough pedalling at about the target cadence; invalid steps get no delta or comparison */
  valid: boolean;
  /** Power scaled to the target cadence with the model, so a few rpm of drift do not matter */
  powerNorm?: number;
  /** Change in normalised power against the previous gear, percent (both steps valid) */
  deltaPct?: number;
  stepOk?: boolean;
  /** Power the trainer should produce if it applies the simulation exactly as modelled */
  predicted?: number;
  /** measured / predicted */
  vsPredicted?: number;
  limited: boolean;
}

/** Power a trainer applying the simulation parameters exactly would give at a real speed. */
export function predictedPower(
  settings: Settings,
  gear: number,
  realSpeed: number,
  range: InclinationRange,
  gradient = 0,
): number {
  const { params } = simulationParams({
    settings,
    gear,
    baseGradient: gradient,
    realSpeedMps: realSpeed,
    range,
  });
  const force =
    settings.trainerMass * G * (params.gradientPct / 100 + params.crr) +
    params.cw * realSpeed * realSpeed;
  return Math.max(0, force * realSpeed);
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

export const isPedalling = (r: Reading) =>
  r.cadence !== undefined && r.cadence >= MIN_PEDALLING_RPM;

/** Average the pedalling readings of one step; freewheeling seconds are ignored. */
export function summariseStep(all: Reading[]) {
  const readings = all.filter(isPedalling);
  const pick = (f: (r: Reading) => number | undefined) =>
    readings.map(f).filter((v): v is number => v !== undefined);
  const power = pick((r) => r.power);
  return {
    power: mean(power),
    cadence: mean(pick((r) => r.cadence)),
    realSpeed: mean(pick((r) => r.realSpeed)),
    samples: power.length,
  };
}

export function stepDelta(prev: number | undefined, power: number | undefined) {
  if (prev === undefined || power === undefined || prev <= 0) return {};
  const deltaPct = (power / prev - 1) * 100;
  return { deltaPct, stepOk: deltaPct >= MIN_STEP_PCT && deltaPct <= MAX_STEP_PCT };
}

export interface Summary {
  steps: number;
  withDelta: number;
  inRange: number;
  rising: boolean;
  /** Steps with too little pedalling or the wrong cadence */
  invalid: number;
  /** Median measured / predicted over steps with data */
  medianVsPredicted?: number;
}

export function summarise(results: StepResult[]): Summary {
  const deltas = results.filter((r) => r.deltaPct !== undefined);
  const ratios = results
    .map((r) => r.vsPredicted)
    .filter((v): v is number => v !== undefined)
    .sort((a, b) => a - b);
  return {
    steps: results.length,
    withDelta: deltas.length,
    inRange: deltas.filter((r) => r.stepOk).length,
    rising: deltas.every((r) => (r.deltaPct as number) > 0),
    medianVsPredicted: ratios.length ? ratios[Math.floor(ratios.length / 2)] : undefined,
    invalid: results.filter((r) => !r.valid).length,
  };
}

const f = (v: number | undefined, d: number) => (v === undefined ? '' : v.toFixed(d));

export function toCsv(
  results: StepResult[],
  settings: Settings,
  gradient = 0,
  date = new Date(),
): string {
  const meta =
    `# calibration ${date.toISOString()} mode=${settings.gearingMode} gradient=${(gradient * 100).toFixed(1)}% ` +
    `trainerMass=${settings.trainerMass} riderMass=${settings.riderMass} bikeMass=${settings.bikeMass} ` +
    `chainring=${settings.chainring} cog=${settings.cog} crr=${settings.crr} ` +
    `cda=${settings.cda} cw=${cwOf(settings.cda).toFixed(3)}`;
  const header =
    'gear,ratio,k,power_w,power_at_target_cadence_w,cadence_rpm,real_speed_kmh,delta_pct,predicted_w,measured_over_predicted,limited,valid';
  const rows = results.map((r) =>
    [
      r.gear,
      r.ratio.toFixed(2),
      r.k.toFixed(3),
      f(r.power, 1),
      f(r.powerNorm, 1),
      f(r.cadence, 1),
      f(r.realSpeed === undefined ? undefined : r.realSpeed * 3.6, 2),
      f(r.deltaPct, 1),
      f(r.predicted, 1),
      f(r.vsPredicted, 3),
      r.limited ? 'yes' : 'no',
      r.valid ? 'yes' : 'no',
    ].join(','),
  );
  return [meta, header, ...rows].join('\n') + '\n';
}

export type CalibrationStatus = 'idle' | 'running' | 'done' | 'cancelled';

export interface CalibrationDeps {
  settings: () => Settings;
  range: () => InclinationRange;
  /** Base gradient for the whole ride, as a fraction */
  gradient: number;
  setGear: (gear: number) => void;
  read: () => Reading;
  ratio: (gear: number) => number;
  k: (gear: number) => number;
  limited: () => boolean;
  onChange: () => void;
  gears?: number;
  stepSeconds?: number;
  settleSeconds?: number;
  leadInSeconds?: number;
}

/** Drives the gears from 1 up, one second per tick. Uses setInterval, so fake timers work. */
export class Calibration {
  status: CalibrationStatus = 'idle';
  results: StepResult[] = [];
  gear = 1;
  /** Seconds into the current step */
  elapsed = 0;
  /** Seconds left before gear 1 starts counting */
  leadIn = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private window: Reading[] = [];
  private readonly gears: number;
  private readonly stepSeconds: number;
  private readonly settleSeconds: number;

  constructor(private d: CalibrationDeps) {
    this.gears = d.gears ?? 24;
    this.stepSeconds = d.stepSeconds ?? STEP_SECONDS;
    this.settleSeconds = d.settleSeconds ?? SETTLE_SECONDS;
  }

  get gradient(): number {
    return this.d.gradient;
  }
  get running(): boolean {
    return this.status === 'running';
  }
  get totalSeconds(): number {
    return this.gears * this.stepSeconds;
  }
  get remainingSeconds(): number {
    if (!this.running) return 0;
    return (
      this.leadIn + (this.gears - this.gear) * this.stepSeconds + (this.stepSeconds - this.elapsed)
    );
  }
  get measuring(): boolean {
    return this.running && this.leadIn === 0 && this.elapsed >= this.settleSeconds;
  }

  start(): void {
    this.results = [];
    this.status = 'running';
    this.leadIn = this.d.leadInSeconds ?? LEAD_IN_SECONDS;
    this.beginStep(1);
    this.timer = setInterval(() => this.tick(), 1000);
    this.d.onChange();
  }

  cancel(): void {
    if (!this.running) return;
    this.finish('cancelled');
  }

  private beginStep(gear: number): void {
    this.gear = gear;
    this.elapsed = 0;
    this.window = [];
    this.d.setGear(gear);
  }

  private tick(): void {
    if (this.leadIn > 0) {
      this.leadIn--;
      this.d.onChange();
      return;
    }
    this.elapsed++;
    if (this.elapsed > this.settleSeconds) this.window.push(this.d.read());
    if (this.elapsed >= this.stepSeconds) {
      this.results.push(this.closeStep());
      if (this.gear >= this.gears) this.finish('done');
      else this.beginStep(this.gear + 1);
    }
    this.d.onChange();
  }

  /** One reading's power, scaled to the target cadence with the model's own speed dependence. */
  private normalised(r: Reading): number | undefined {
    if (r.power === undefined || r.cadence === undefined || r.realSpeed === undefined)
      return undefined;
    const settings = this.d.settings();
    const range = this.d.range();
    const here = predictedPower(settings, this.gear, r.realSpeed, range, this.d.gradient);
    const target = predictedPower(
      settings,
      this.gear,
      (r.realSpeed * TARGET_CADENCE) / r.cadence,
      range,
    );
    return here > 1 ? r.power * (target / here) : undefined;
  }

  private closeStep(): StepResult {
    const s = summariseStep(this.window);
    const norm = this.window
      .filter(isPedalling)
      .map((r) => this.normalised(r))
      .filter((v): v is number => v !== undefined);
    const powerNorm = mean(norm);
    const cadenceOk =
      s.cadence !== undefined && Math.abs(s.cadence - TARGET_CADENCE) <= CADENCE_TOLERANCE;
    const valid = s.samples >= MIN_VALID_SAMPLES && cadenceOk;
    const prev = this.results.at(-1);
    const predicted =
      s.realSpeed === undefined
        ? undefined
        : predictedPower(
            this.d.settings(),
            this.gear,
            s.realSpeed,
            this.d.range(),
            this.d.gradient,
          );
    return {
      gear: this.gear,
      ratio: this.d.ratio(this.gear),
      k: this.d.k(this.gear),
      ...s,
      cadenceOk,
      valid,
      powerNorm,
      ...(valid && prev?.valid ? stepDelta(prev.powerNorm, powerNorm) : {}),
      predicted,
      vsPredicted: valid && predicted && s.power !== undefined ? s.power / predicted : undefined,
      limited: this.d.limited(),
    };
  }

  private finish(status: 'done' | 'cancelled'): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.status = status;
    this.d.onChange();
  }
}
