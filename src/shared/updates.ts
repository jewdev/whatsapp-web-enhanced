// Update check against GitHub Releases, as in Glassgram. Pure helpers, unit tested; the settings
// page fetches. Until the repo is published the check finds no releases and says so.

export const REPO = 'jewdev/whatsapp-web-enhanced';
export const RELEASES_URL = `https://github.com/${REPO}/releases`;
export const RELEASES_API = `https://api.github.com/repos/${REPO}/releases?per_page=20`;
/** Release asset the update card downloads. */
export const ZIP_NAME = 'whatsapp-web-enhanced.zip';
/** Check again when the settings page opens this long after the last check. */
export const CHECK_EVERY_MS = 12 * 60 * 60 * 1000;

export interface Release {
  version: string;
  name: string;
  /** Release body (Markdown, shown as plain text). */
  notes: string;
  url: string;
  zipUrl?: string;
  publishedAt: string;
}

export interface UpdateState {
  /** Published releases, newest first. */
  releases: Release[];
  checkedAt?: number;
  error?: string;
  /** Version the user chose to skip; hidden until a newer one ships. */
  skipped?: string;
}

/** "v1.2.0" / "1.2" → [1, 2, 0]. Pre-release suffixes are ignored. */
function parts(v: string): number[] {
  return v
    .trim()
    .replace(/^v/i, '')
    .split(/[-+]/)[0]
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
}

/** Negative if a < b, 0 if equal, positive if a > b. */
export function compareVersions(a: string, b: string): number {
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

type ApiRelease = { tag_name: string; name?: string | null; body?: string | null; html_url: string; draft: boolean; prerelease: boolean; published_at?: string | null; assets?: { name: string; browser_download_url: string }[] };

/** GitHub's /releases response → published releases, newest version first. */
export function parseReleases(json: unknown): Release[] {
  if (!Array.isArray(json)) return [];
  return (json as ApiRelease[])
    .filter((r) => r && !r.draft && !r.prerelease && /^v?\d/.test(r.tag_name ?? ''))
    .map((r) => ({
      version: r.tag_name.replace(/^v/i, ''),
      name: r.name || r.tag_name,
      notes: r.body ?? '',
      url: r.html_url,
      zipUrl: r.assets?.find((a) => a.name === ZIP_NAME)?.browser_download_url,
      publishedAt: r.published_at ?? '',
    }))
    .sort((a, b) => compareVersions(b.version, a.version));
}

/** The update to offer, or undefined when up to date or the newest one was skipped. */
export function availableUpdate(state: UpdateState, current: string): Release | undefined {
  const latest = state.releases.find((r) => compareVersions(r.version, current) > 0);
  if (!latest || (state.skipped && compareVersions(latest.version, state.skipped) <= 0)) return undefined;
  return latest;
}

/** Fetch the releases. A repo with no releases (or not published yet) answers 404: that is "none", not an error. */
export async function fetchReleases(): Promise<Release[]> {
  const res = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return parseReleases(await res.json());
}
