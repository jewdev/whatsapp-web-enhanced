// Small DOM helpers shared by the extension's pages and the page script.

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** Save `blob` as a download named `name`. */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** A dropdown of `options`, used where a setting has more than on and off. */
export function select(id: string, label: string, options: readonly string[], value: string, pick: (choice: string) => void): HTMLSelectElement {
  const s = el('select', 'select');
  s.id = id;
  s.setAttribute('aria-label', label);
  s.append(...options.map((o) => new Option(o.replace('-', ' '), o, false, o === value)));
  s.addEventListener('change', () => pick(s.value));
  return s;
}
