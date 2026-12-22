import { clock, km } from './ui/format';

/** A milestone: a heading on its head, and how much is left below */
export interface Stone {
  head: string;
  value: string;
  unit: string;
}

const NEXT_KM = 5000;
const NEXT_S = 600;

/** A free ride has no end, so count down to the next round distance and time */
export function freeStones(metres: number, seconds: number): Stone[] {
  const kmMark = (Math.floor(metres / NEXT_KM) + 1) * NEXT_KM;
  const timeMark = (Math.floor(seconds / NEXT_S) + 1) * NEXT_S;
  return [
    { head: `To ${kmMark / 1000} km`, value: km(kmMark - metres), unit: 'km' },
    { head: `To ${timeMark / 60} min`, value: clock(timeMark - seconds), unit: 'min' },
  ];
}

export function workoutStones(total: number, done: number, stepsLeft: number): Stone[] {
  return [
    { head: 'Workout', value: clock(Math.max(0, total - done)), unit: 'left' },
    { head: stepsLeft === 1 ? 'Step' : 'Steps', value: String(stepsLeft), unit: 'to go' },
  ];
}

export function routeStones(metresLeft: number, ascentLeft: number): Stone[] {
  return [
    { head: 'Finish', value: km(metresLeft), unit: 'km to go' },
    { head: 'Climb', value: String(Math.round(ascentLeft)), unit: 'm to go' },
  ];
}
