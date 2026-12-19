import { DEFAULT_SETTINGS, HISTORY_WINDOWS_MIN, type Settings } from './types';

const KEY = 'trainer-app.settings';

export function loadSettings(): Settings {
  try {
    const s: Settings = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    if (!HISTORY_WINDOWS_MIN.includes(s.historyWindowMin)) {
      s.historyWindowMin = DEFAULT_SETTINGS.historyWindowMin;
    }
    return s;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}
