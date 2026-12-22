import type { Controller } from '../controller';
import type { Step } from '../workout';
import { targetAt, totalSeconds } from '../workout';
import { powerZone } from '../zones';
import { clock, dash, num } from './format';
import { WorkoutGraph } from './WorkoutGraph';

export const CUE_S = 10;

/** With `mode`, the control mode is named (the current step shows it as a badge instead) */
const describe = (s: Step, now?: number, mode = true): string => {
  const who = mode ? ` · ${s.control === 'erg' ? 'ERG' : 'Free'}` : '';
  if (s.rampTo !== undefined && s.watts !== undefined) {
    // Running: the target now and where the ramp ends. Preview: from and to.
    return now === undefined
      ? `${s.watts} to ${s.rampTo} W${who}`
      : `${targetAt(s, now)} W, ramp to ${s.rampTo} W${who}`;
  }
  if (s.watts !== undefined) return `${s.watts} W${who}`;
  if (s.kind === 'max') return 'Maximum effort';
  return 'No target';
};
const title = (s: Step) => (s.round ? `${s.name} ${s.round.n}/${s.round.of}` : s.name);

/** Target graph, countdown and next-step preview below the gear tile (FR-10.9). */
export function WorkoutCard({ c }: { c: Controller }) {
  const w = c.workout;
  const pos = c.position;
  if (!w || !pos) return null;
  const running = c.workoutRunning;
  const now = running ? c.recorder.timerSeconds : 0;
  const step = pos.complete ? undefined : w.steps[pos.index];
  const next = pos.complete ? undefined : w.steps[pos.index + 1];
  const left = step ? Math.max(0, (pos.starts[pos.index] ?? 0) + step.seconds - now) : 0;
  const cue = running && !!step && left <= CUE_S;
  const zone = running && step ? powerZone(c.currentTarget, c.zones) : undefined;
  const stats = step?.kind === 'max' ? c.stepStats() : undefined;
  // The plan, unless the trainer cannot hold a power: ERG starts only with the ride
  const erg = step?.control === 'erg' && c.ergAvailable;
  // Position on the graph in planned time: the start of the current step plus time in it
  const graphNow = step ? step.start + (step.seconds - left) : totalSeconds(w.steps);

  return (
    <div class="wcard">
      <div class="wname">
        {w.resolved.name}
        <span class="hint"> · {clock(totalSeconds(w.steps))}</span>
      </div>
      <WorkoutGraph steps={w.steps} now={running ? graphNow : undefined} />
      {step ? (
        <>
          <div class={`wnow ${erg ? 'erg' : 'free'}${cue ? ' cue' : ''}`}>
            <div class="wstep">
              <span class="wtitle">{title(step)}</span>
              <span class={`wmode ${erg ? 'erg' : 'free'}`}>{erg ? 'ERG' : 'Free'}</span>
              <span class="hint">
                {describe(step, running ? step.seconds - left : undefined, false)}
                {zone && ` · Z${zone}`}
              </span>
            </div>
            {step.note && <div class="wnote">{step.note}</div>}
            <div class={`wcount${cue ? ' cue' : ''}`} aria-label="Time left in step">
              {clock(left)}
            </div>
            {stats && (
              <div class="hint">
                average {num(stats.avg)} W · max {num(stats.max)} W
              </div>
            )}
          </div>
          <div class={`wnext${cue ? ' cue' : ''}`}>
            {next ? (
              <>
                Next: {title(next)} · {clock(next.seconds)} · {describe(next)}
                {next.note ? ` · ${next.note}` : ''}
              </>
            ) : (
              <>Next: end of workout</>
            )}
          </div>
        </>
      ) : (
        <div class="wstep">
          <span class="wtitle">Workout complete</span>
          <span class="hint">{dash}</span>
        </div>
      )}
    </div>
  );
}
