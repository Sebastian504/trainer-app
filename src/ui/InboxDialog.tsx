import type { InboxItem } from '../coachFolder';

/** New workouts and routes found in the coach folder's inbox */
export function InboxDialog(props: { items: InboxItem[]; onAdd: () => void; onLater: () => void }) {
  const n = props.items.length;
  return (
    <div class="overlay confirm" role="dialog" aria-label="New in the coach folder">
      <div class="panel confirm-panel">
        <h2>{n === 1 ? '1 new item' : `${n} new items`} in the coach folder</h2>
        <ul class="inbox-list">
          {props.items.map((i) => (
            <li key={i.file}>
              <strong>{i.title}</strong>
              <span class="hint">
                {' '}
                · {i.kind === 'route' ? 'Route' : 'Workout'} · {i.detail}
              </span>
            </li>
          ))}
        </ul>
        <div class="row">
          <button onClick={props.onLater}>Later</button>
          <button class="primary" autofocus onClick={props.onAdd}>
            Add to my library
          </button>
        </div>
      </div>
    </div>
  );
}
