import { isGearPreset } from './gearing';
import { DEFAULT_SETTINGS, HISTORY_WINDOWS_MIN, type Settings } from './types';

const KEY = 'trainer-app.settings';

export function loadSettings(): Settings {
  try {
    const s: Settings = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    if (!HISTORY_WINDOWS_MIN.includes(s.historyWindowMin)) {
      s.historyWindowMin = DEFAULT_SETTINGS.historyWindowMin;
    }
    // no longer a setting; drop it from older saved copies
    delete (s as unknown as Record<string, unknown>).wheelCircumference;
    if (!isGearPreset(s.gearPreset)) s.gearPreset = DEFAULT_SETTINGS.gearPreset;
    return s;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}
