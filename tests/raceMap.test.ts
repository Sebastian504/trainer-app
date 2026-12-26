import { describe, expect, it } from 'vitest';
import { placeOf } from '../src/overviewMap';
import { fitPlaces, flagsOf, labelsOf, onScreen } from '../src/raceMap';

const places = [
  placeOf('tokyo', [35.7, 139.7]),
  placeOf('auckland', [-36.8, 174.8]),
  placeOf('montreal', [45.5, -73.6]),
  placeOf('porto', [41.1, -8.6]),
  placeOf('zurich', [47.37, 8.54]),
  placeOf('albis', [47.3, 8.5]),
];

describe('race course map (FR-29.2)', () => {
  it('holds every course, across the date line if that is shorter', () => {
    const view = fitPlaces(places, 1100, 650);
    for (const p of places) {
      const at = onScreen(p, view, 1100, 650);
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.x).toBeLessThanOrEqual(1100);
      expect(at.y).toBeGreaterThanOrEqual(0);
      expect(at.y).toBeLessThanOrEqual(650);
    }
    // the Pacific is in the middle: Asia is left of the Americas
    expect(onScreen(places[0]!, view, 1100, 650).x).toBeLessThan(
      onScreen(places[2]!, view, 1100, 650).x,
    );
  });

  it('names every course once, nearby ones in one label, on the map', () => {
    const view = fitPlaces(places, 1100, 650);
    const labels = labelsOf(places, view, 1100, 650);
    expect(labels.flatMap((l) => l.ids).sort()).toEqual(places.map((p) => p.id).sort());
    expect(labels.find((l) => l.ids.includes('zurich'))!.ids).toContain('albis');
    for (const { box } of labels) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.w).toBeLessThanOrEqual(1100);
      expect(box.y + box.h).toBeLessThanOrEqual(650);
    }
  });

  it('keeps labels clear of each other and of the markers', () => {
    const view = fitPlaces(places, 1100, 650);
    const labels = labelsOf(places, view, 1100, 650);
    const boxes = labels.map((l) => l.box);
    const dots = labels.flatMap((l) => l.dots);
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart).toBe(true);
      }
      for (const d of dots) {
        expect(d.x > a.x && d.x < a.x + a.w && d.y > a.y && d.y < a.y + a.h).toBe(false);
      }
    }
  });

  it('leaves out courses that are off the map', () => {
    const view = { ...fitPlaces(places.slice(4), 1100, 650) };
    expect(
      labelsOf(places, view, 1100, 650)
        .flatMap((l) => l.ids)
        .sort(),
    ).toEqual(['albis', 'zurich']);
  });

  it('gives courses at the same spot one flag', () => {
    const view = fitPlaces(places, 1100, 650);
    const flags = flagsOf(places.map((p) => onScreen(p, view, 1100, 650)));
    expect(flags.map((f) => f.courses).sort()).toEqual([1, 1, 1, 1, 2]);
  });
});
