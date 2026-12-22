import { describe, expect, it } from 'vitest';
import { FEATURES as HOOKS } from '../src/inject/features';
import { DEFAULTS, FEATURES, GROUPS, isOn, mergeSettings } from '../src/shared/settings';
import { mergeUi, UI_DEFAULTS } from '../src/shared/theme';
import { availableUpdate, compareVersions, parseReleases } from '../src/shared/updates';

describe('settings', () => {
  it('merges stored values over defaults and drops junk', () => {
    expect(mergeSettings({ keepDeleted: false, bogus: true, keepEdited: 'yes' })).toEqual({ ...DEFAULTS, keepDeleted: false });
    expect(mergeSettings(undefined)).toEqual(DEFAULTS);
    expect(mergeSettings({ spoofDevice: 'Android' }).spoofDevice).toBe('Android');
    expect(mergeSettings({ chatTheme: 'Pink' }).chatTheme).toBe('Pink');
    expect(mergeSettings({ chatTheme: 'Android', keepDeleted: 'Pink' })).toEqual(DEFAULTS);
    expect([isOn(DEFAULTS, 'chatTheme'), isOn({ ...DEFAULTS, chatTheme: 'Pink' }, 'chatTheme'), isOn(DEFAULTS, 'keepDeleted')]).toEqual([false, true, true]);
    for (const junk of [true, 'Nokia']) expect(mergeSettings({ spoofDevice: junk }).spoofDevice).toBe('Web');
  });
  it('risky features are off by default', () => {
    for (const f of FEATURES.filter((f) => f.risky)) expect(DEFAULTS[f.key]).toBe(false);
  });
  it('every setting has exactly one hook and one popup entry', () => {
    const keys = Object.keys(DEFAULTS).sort();
    expect(HOOKS.map((h) => h.key).sort()).toEqual(keys);
    expect(FEATURES.map((f) => f.key).sort()).toEqual(keys);
  });
});

describe('ui and updates', () => {
  it('mergeUi keeps known values only', () => {
    expect(mergeUi({ theme: 'dark', glass: 'neon', animations: 'yes', extra: 1 })).toEqual({ ...UI_DEFAULTS, theme: 'dark' });
    expect(mergeUi(null)).toEqual(UI_DEFAULTS);
  });
  it('finds the newest published release, honours skip', () => {
    const releases = parseReleases([
      { tag_name: 'v0.2.0', html_url: 'u2', draft: false, prerelease: false, assets: [{ name: 'whatsapp-web-enhanced.zip', browser_download_url: 'z2' }] },
      { tag_name: 'v0.3.0-beta', html_url: 'u3', draft: false, prerelease: true },
      { tag_name: 'v0.10.0', html_url: 'u10', draft: false, prerelease: false },
      { tag_name: 'v9.0.0', html_url: 'd', draft: true, prerelease: false },
    ]);
    expect(releases.map((r) => r.version)).toEqual(['0.10.0', '0.2.0']);
    expect(releases[1].zipUrl).toBe('z2');
    expect(availableUpdate({ releases }, '0.1.0')?.version).toBe('0.10.0');
    expect(availableUpdate({ releases, skipped: '0.10.0' }, '0.1.0')).toBeUndefined();
    expect(availableUpdate({ releases }, '0.10.0')).toBeUndefined();
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
  });
  it('every feature sits in a known group, risky ones in "Use with care"', () => {
    for (const f of FEATURES) {
      expect(GROUPS.some((g) => g.key === f.group)).toBe(true);
      expect(f.group === 'risky').toBe(!!f.risky);
    }
  });
});
