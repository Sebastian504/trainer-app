import type { Wind } from '../route';

/** The wind on the map: an arrow the way it blows (the maps are north up) and its speed (FR-24.8) */
export function WindMark({ wind }: { wind: Wind }) {
  const kmh = Math.round(wind.speed * 3.6);
  return (
    <div class="wind-mark" role="img" aria-label={`Wind ${kmh} km/h`}>
      <svg viewBox="0 0 24 24" aria-hidden="true" style={{ rotate: `${wind.from + 180}deg` }}>
        <path d="M12 2l7 9h-4.5v11h-5V11H5z" />
      </svg>
      {kmh} km/h
    </div>
  );
}
