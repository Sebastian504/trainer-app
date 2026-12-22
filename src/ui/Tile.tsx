import type { ComponentChildren } from 'preact';

export function Tile(props: {
  label: string;
  value: string;
  sub?: string;
  /** The power to hold now, shown large beside the value */
  target?: { watts: number; easing: boolean };
  big?: boolean;
  /** W′ running short (FR-21.17) */
  warn?: 'tight' | 'empty';
  graph?: ComponentChildren;
}) {
  return (
    <div class={`tile${props.big ? ' big' : ''}${props.warn ? ` w-${props.warn}` : ''}`}>
      {props.graph}
      <div class="label">{props.label}</div>
      <div class="vrow">
        {/* 5: a clock past one hour is too wide for the normal size */}
        <div
          class={`value${props.value.length > 5 ? ' long' : props.value.length === 5 ? ' mid' : ''}`}
        >
          {props.value}
        </div>
        {props.target && (
          <div class="target">
            <div class="label">{props.target.easing ? 'Target W, easing in' : 'Target W'}</div>
            <div class="tval">{props.target.watts}</div>
          </div>
        )}
      </div>
      {props.sub && <div class="sub">{props.sub}</div>}
    </div>
  );
}
