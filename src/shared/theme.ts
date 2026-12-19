// Look of the extension's own pages (popup, settings, saved messages), as in Glassgram's theme.ts.
// Stored in chrome.storage.sync under `ui`, mirrored in localStorage so a page applies it before
// storage answers (no flash).

export type ThemeChoice = 'system' | 'light' | 'dark';
export type GlassChoice = 'frosted' | 'liquid' | 'clear';
export interface Ui {
  theme: ThemeChoice;
  glass: GlassChoice;
  animations: boolean;
  /** Look for new releases on GitHub. */
  updates: boolean;
}

export const UI_DEFAULTS: Ui = { theme: 'system', glass: 'frosted', animations: true, updates: true };

/** Storage may hold a partial or stale object: keep only known values. */
export function mergeUi(stored: unknown): Ui {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  return {
    theme: THEME_ORDER.includes(s.theme as ThemeChoice) ? (s.theme as ThemeChoice) : UI_DEFAULTS.theme,
    glass: GLASS_ORDER.includes(s.glass as GlassChoice) ? (s.glass as GlassChoice) : UI_DEFAULTS.glass,
    animations: typeof s.animations === 'boolean' ? s.animations : UI_DEFAULTS.animations,
    updates: typeof s.updates === 'boolean' ? s.updates : UI_DEFAULTS.updates,
  };
}

const CACHE_KEY = 'wwe-ui';

let onGlass: ((choice: GlassChoice) => void) | undefined;
/** Called whenever the glass changes, e.g. to start or stop the liquid lenses. */
export function watchGlass(fn: (choice: GlassChoice) => void) {
  onGlass = fn;
  fn((document.documentElement.dataset.glass as GlassChoice | undefined) ?? 'frosted');
}

export function applyUi(ui: Ui) {
  const root = document.documentElement;
  if (ui.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = ui.theme;
  if (ui.glass === 'frosted') delete root.dataset.glass;
  else root.dataset.glass = ui.glass;
  if (ui.animations) delete root.dataset.motion;
  else root.dataset.motion = 'off';
  onGlass?.(ui.glass);
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(ui));
  } catch {
    /* storage unavailable: the synced value still applies after load */
  }
}

/** Apply the cached look now, then the synced one, and follow later changes. */
export function initTheme(onChange?: (ui: Ui) => void) {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) applyUi(mergeUi(JSON.parse(cached)));
  } catch {
    /* ignore */
  }
  const use = (stored: unknown) => {
    const ui = mergeUi(stored);
    applyUi(ui);
    onChange?.(ui);
  };
  void chrome.storage.sync.get('ui').then((r) => use(r.ui));
  chrome.storage.onChanged.addListener((c, area) => area === 'sync' && c.ui && use(c.ui.newValue));
}

export async function saveUi(patch: Partial<Ui>) {
  const { ui } = await chrome.storage.sync.get('ui');
  const next = { ...mergeUi(ui), ...patch };
  applyUi(next);
  await chrome.storage.sync.set({ ui: next });
}

export const THEME_ORDER: ThemeChoice[] = ['system', 'light', 'dark'];
export const THEME_LABEL: Record<ThemeChoice, string> = { system: 'System', light: 'Light', dark: 'Dark' };
export const GLASS_ORDER: GlassChoice[] = ['frosted', 'liquid', 'clear'];
export const GLASS_LABEL: Record<GlassChoice, string> = { frosted: 'Frosted', liquid: 'Liquid', clear: 'Clear' };

const ICON: Record<ThemeChoice | GlassChoice, string> = {
  system: '<rect x="3" y="4.5" width="18" height="12" rx="2.5"/><path d="M9 20h6M12 16.5V20"/>',
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  dark: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
  frosted: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8 9.5h.01M12 8h.01M16 9.5h.01M9.5 13h.01M14.5 13h.01M12 16.5h.01"/>',
  liquid: '<path d="M12 3.5c3.2 3.9 5.5 7.2 5.5 10a5.5 5.5 0 0 1-11 0c0-2.8 2.3-6.1 5.5-10Z"/><path d="M9.4 14.2a2.7 2.7 0 0 0 2.2 2.6"/>',
  clear: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8.5 15.5 15.5 8.5"/>',
};

export function themeIcon(choice: ThemeChoice | GlassChoice, size = 16): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[choice]}</svg>`;
}
