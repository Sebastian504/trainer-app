/**
 * The score of a race (FR-29.3), whether it ranks, a board of your own races (FR-29.5), and race
 * form (FR-29.7). Pure and free of browser APIs, so that a server can run it.
 */
import { LONG_S } from './ability.ts';
import { PAR_VERSION, parPower, type Ability } from './par.ts';
import { SPEED_MODEL_VERSION } from './physics.ts';

export const BOARD_SIZE = 10;
/** A ride more than this above its expected power does not rank: the ability was too low */
export const FAR_SHARE = 1.05;
export const FORM_RACES = 10;
export const FORM_BEST = 5;
export const FORM_MIN = 3;

/** Why a score does not rank */
export type Unofficial = 'entered' | 'provisional' | 'far';

export const UNOFFICIAL_TEXT: Record<Unofficial, string> = {
  entered: 'Your threshold power is entered, not measured.',
  provisional: 'Your threshold power is provisional.',
  far: 'You’re stronger than we thought: far under par does not rank.',
};

/**
 * What was measured in every second of race time, kept for a later upload to a server. `null` is a
 * missing reading.
 */
export interface Recording {
  power: (number | null)[];
  heartRate: (number | null)[];
}

/** A calibration race that counted: it has no board, but the server will need it too */
export interface CalibrationRecord {
  /** The id of the ride it was ridden in */
  id: string;
  /** Fingerprint of the road and wind (FR-25.1) */
  course: string;
  /** Library id of the course */
  route: string;
  /** Unix ms of the Start */
  date: number;
  seconds: number;
  model: number;
  riderMass: number;
  bikeMass: number;
  cda: number;
  crr: number;
  recording: Recording;
}

/** One race on the board of its course */
export interface BoardEntry {
  /** The id of the ride it was ridden in */
  id: string;
  /** Fingerprint of the road and wind (FR-25.1) */
  course: string;
  /** Library id and name of the course */
  route: string;
  name: string;
  /** Unix ms of the Start */
  date: number;
  seconds: number;
  /** Par time, s, and (time − par) / par */
  par: number;
  score: number;
  /** The steady power of the ride's time, and it as a share of P(time) */
  equivalent: number;
  share: number;
  /** Average over the race time, W */
  power?: number;
  model: number;
  parVersion: number;
  /** The ability at Start */
  cp: number;
  wprimeKj: number;
  unofficial?: Unofficial;
  riderMass: number;
  bikeMass: number;
  cda: number;
  crr: number;
  /** Route position in whole metres for every second of race time */
  trace: number[];
  /** Absent for a race whose ride had left the history before recordings were kept */
  recording?: Recording;
  /** Par at every `step` of the course, and at its end, s */
  step: number;
  length: number;
  parTimes: number[];
}

export const scoreOf = (seconds: number, par: number): number => (seconds - par) / par;

/** The equivalent power of a ride against what the ability predicts for its time */
export const shareOf = (equivalent: number, a: Ability, seconds: number): number =>
  equivalent / parPower(a, seconds);

export function unofficialOf(
  state: 'entered' | 'measured' | 'provisional',
  share: number,
): Unofficial | undefined {
  if (share > FAR_SHARE) return 'far';
  return state === 'measured' ? undefined : state;
}

// version 1 faded from 40 min: up to LONG_S its par is the same as today's, so it still ranks
const isCurrent = (e: BoardEntry) =>
  e.model === SPEED_MODEL_VERSION &&
  (e.parVersion === PAR_VERSION || (e.parVersion === 1 && e.par <= LONG_S));
const byScore = (a: BoardEntry, b: BoardEntry) => a.score - b.score || a.date - b.date;

export interface Board {
  ranked: BoardEntry[];
  unofficial: BoardEntry[];
  /** Ridden with an earlier speed model or par formula: kept, not ranked */
  earlier: BoardEntry[];
}

/** The board of one course, best score first */
export function boardOf(entries: readonly BoardEntry[]): Board {
  const now = entries.filter(isCurrent);
  return {
    ranked: now.filter((e) => !e.unofficial).sort(byScore),
    unofficial: now.filter((e) => e.unofficial).sort(byScore),
    earlier: entries.filter((e) => !isCurrent(e)).sort(byScore),
  };
}

/** The place among the ranked races it has, or would have had */
export function placeOf(entries: readonly BoardEntry[], entry: BoardEntry): number {
  const others = boardOf(entries).ranked.filter((e) => e.id !== entry.id);
  return 1 + others.filter((e) => byScore(e, entry) < 0).length;
}

/** The race your best ghost rides: the best ranked one, else the best unofficial one */
export function bestOf(entries: readonly BoardEntry[]): BoardEntry | undefined {
  const { ranked, unofficial } = boardOf(entries);
  return ranked[0] ?? unofficial.find((e) => e.unofficial !== 'far');
}

const ranked = (entries: readonly BoardEntry[]) =>
  entries.filter((e) => isCurrent(e) && !e.unofficial).sort((a, b) => b.date - a.date);

/** The average of the best 5 of the last 10 ranked races, as a share of P(time); needs 3 */
export function raceForm(entries: readonly BoardEntry[]): number | undefined {
  const last = ranked(entries).slice(0, FORM_RACES);
  if (last.length < FORM_MIN) return undefined;
  const best = last
    .map((e) => e.share)
    .sort((a, b) => b - a)
    .slice(0, FORM_BEST);
  return best.reduce((a, b) => a + b, 0) / best.length;
}

/**
 * The entries to drop: per course those beyond the best 10 of each kind, except the last 10 ranked
 * races over all courses, which race form needs.
 */
export function beyondBoard(entries: readonly BoardEntry[]): BoardEntry[] {
  const keep = new Set(ranked(entries).slice(0, FORM_RACES));
  for (const course of new Set(entries.map((e) => e.course))) {
    const board = boardOf(entries.filter((e) => e.course === course));
    for (const list of [board.ranked, board.unofficial, board.earlier]) {
      list.slice(0, BOARD_SIZE).forEach((e) => keep.add(e));
    }
  }
  return entries.filter((e) => !keep.has(e));
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** "−0:48 · −2.1 %": negative is under par, which is better */
export function formatScore(seconds: number, par: number): string {
  const over = Math.round(seconds - par);
  const sign = over < 0 ? '−' : over > 0 ? '+' : '±';
  const percent = Math.abs(scoreOf(seconds, par) * 100).toFixed(1);
  return `${sign}${clock(Math.abs(over))} · ${sign}${percent} %`;
}

export const formatForm = (share: number): string => `${Math.round(share * 100)} %`;
