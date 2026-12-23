import type { ComponentChildren } from 'preact';
import { ZONE_COLORS } from '../zones';

export function Tile(props: {
  label: string;
  value: string;
  sub?: string;
  /** The power to hold now, shown large beside the value */
  target?: { watts: number; easing: boolean; zone?: number };
  big?: boolean;
  /** W′ running short (FR-21.17) */
  warn?: 'tight' | 'empty';
  graph?: ComponentChildren;
  /** The zone of the value, and how many zones of its kind there are (FR-22.5) */
  zone?: { n: number; of: number };
}) {
  return (
    <div class={`tile${props.big ? ' big' : ''}${props.warn ? ` w-${props.warn}` : ''}`}>
      {props.graph}
      {props.zone && (
        // filled up to the zone of the value: how far it reaches tells the zone, not only the color
        <span class="zscale" aria-hidden="true">
          {Array.from({ length: props.zone.of }, (_, i) => (
            <span
              key={i}
              class={i < props.zone!.n ? 'on' : undefined}
              style={i < props.zone!.n ? { background: ZONE_COLORS[props.zone!.n - 1] } : undefined}
            />
          ))}
        </span>
      )}
      <div class="label">
        <span class="lname">{props.label}</span>
        {props.zone && <span class="zlabel">Z{props.zone.n}</span>}
      </div>
      <div class="vrow">
        {/* 5: a clock past one hour is too wide for the normal size */}
        <div
          class={`value${props.value.length > 5 ? ' long' : props.value.length === 5 ? ' mid' : ''}`}
        >
          {props.value}
        </div>
        {props.target && (
          <div class="target">
            <div class="label">
              {props.target.easing ? 'Target W, easing in' : 'Target W'}
              {props.target.zone && ` · Z${props.target.zone}`}
            </div>
            <div class="tval">{props.target.watts}</div>
          </div>
        )}
      </div>
      {props.sub && <div class="sub">{props.sub}</div>}
    </div>
  );
}
