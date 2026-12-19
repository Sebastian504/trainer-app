import type { ConnectionStatus } from './types';

export interface DiagnosticsSnapshot {
  startedAt: Date;
  userAgent: string;
  status: Record<'trainer' | 'strap', ConnectionStatus>;
  deviceNames: Partial<Record<'trainer' | 'strap', string>>;
  /** What the rider sees right now, by source */
  errors: Record<string, string | undefined>;
  /** Timestamped lines of this app session, oldest first */
  lines: string[];
}

/** Session logs are named by the start of the app session, so each launch gets its own file. */
export function logFileName(startedAt: Date): string {
  return `${startedAt.toISOString().replace(/[-:]/g, '').slice(0, 15)}.log`;
}

/** Plain text a person or an LLM coach can read: the state first, then the events in order. */
export function buildDiagnostics(d: DiagnosticsSnapshot): string {
  const name = (k: 'trainer' | 'strap') => d.deviceNames[k] ?? 'not chosen';
  const errors = Object.entries(d.errors).filter(([, m]) => m);
  return [
    'Trainer app diagnostics. Written by the app; read-only for the coach.',
    `Session started: ${d.startedAt.toISOString()}`,
    `Browser: ${d.userAgent}`,
    `Trainer: ${d.status.trainer} (${name('trainer')})`,
    `Heart-rate strap: ${d.status.strap} (${name('strap')})`,
    errors.length ? 'Errors shown to the rider now:' : 'No errors shown to the rider now.',
    ...errors.map(([k, m]) => `  [${k}] ${m}`),
    '',
    'Events (UTC), oldest first:',
    ...d.lines,
    '',
  ].join('\n');
}
