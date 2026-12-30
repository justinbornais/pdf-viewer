import type { FitMode, LightingMode } from '../types';

export interface ViewerPreferences {
  lightingMode: LightingMode;
  scrollMode: 'horizontal' | 'vertical';
  fitMode: Exclude<FitMode, 'custom'>;
  coverOffset: boolean;
  rollingTurn: boolean;
  smartCrop: boolean;
  wakeLockEnabled: boolean;
  edgeTapZones: boolean;
}

const PREFS_KEY = 'pdf-viewer:prefs:v1';
const LAST_PAGES_KEY = 'pdf-viewer:last-pages:v1';
const MAX_SAVED_DOCS = 50;

export const DEFAULT_PREFERENCES: ViewerPreferences = {
  lightingMode: 'paper',
  scrollMode: 'horizontal',
  fitMode: 'page',
  coverOffset: false,
  rollingTurn: false,
  smartCrop: false,
  wakeLockEnabled: false,
  edgeTapZones: false,
};

const VALID_LIGHTING: LightingMode[] = ['paper', 'off-white', 'warm', 'dark'];
const VALID_FIT: Exclude<FitMode, 'custom'>[] = ['width', 'page', 'two-pages', 'three-pages'];

export function loadPreferences(): ViewerPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<ViewerPreferences>;
    return {
      lightingMode: VALID_LIGHTING.includes(parsed.lightingMode as LightingMode)
        ? (parsed.lightingMode as LightingMode)
        : DEFAULT_PREFERENCES.lightingMode,
      scrollMode:
        parsed.scrollMode === 'vertical' || parsed.scrollMode === 'horizontal'
          ? parsed.scrollMode
          : DEFAULT_PREFERENCES.scrollMode,
      fitMode: VALID_FIT.includes(parsed.fitMode as Exclude<FitMode, 'custom'>)
        ? (parsed.fitMode as Exclude<FitMode, 'custom'>)
        : DEFAULT_PREFERENCES.fitMode,
      coverOffset: Boolean(parsed.coverOffset),
      rollingTurn: Boolean(parsed.rollingTurn),
      smartCrop: Boolean(parsed.smartCrop),
      wakeLockEnabled: Boolean(parsed.wakeLockEnabled),
      edgeTapZones: Boolean(parsed.edgeTapZones),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: ViewerPreferences): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function loadLastPage(docKey: string): number {
  try {
    const raw = window.localStorage.getItem(LAST_PAGES_KEY);
    if (!raw) return 1;
    const map = JSON.parse(raw) as Record<string, number>;
    const page = map[docKey];
    return typeof page === 'number' && Number.isInteger(page) && page >= 1 ? page : 1;
  } catch {
    return 1;
  }
}

export function saveLastPage(docKey: string, page: number): void {
  if (!docKey || page < 1) return;
  try {
    const raw = window.localStorage.getItem(LAST_PAGES_KEY);
    const map: Record<string, number> = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    // Re-insert key at end for simple LRU trimming
    delete map[docKey];
    map[docKey] = page;
    const keys = Object.keys(map);
    if (keys.length > MAX_SAVED_DOCS) {
      for (const oldKey of keys.slice(0, keys.length - MAX_SAVED_DOCS)) {
        delete map[oldKey];
      }
    }
    window.localStorage.setItem(LAST_PAGES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}
