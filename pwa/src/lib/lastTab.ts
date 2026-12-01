// The tab to open on launch: the one I was last on, on this device. A per-device convenience, so browser storage
// (wrapped: it can be missing or throw in private windows), falling back to Notes.

const KEY = 'tracker.lastTab';
export const TAB_ROOTS = ['/inbox', '/notes', '/food', '/glucose', '/meds', '/settings'] as const;
const DEFAULT_TAB = '/notes';

/** The tab a path belongs to ("/food/history" is "/food"), or undefined for anything else. */
export function tabOf(pathname: string): string | undefined {
  return TAB_ROOTS.find((root) => pathname === root || pathname.startsWith(`${root}/`));
}

export function rememberTab(pathname: string): void {
  const tab = tabOf(pathname);
  if (!tab) return;
  try {
    localStorage.setItem(KEY, tab);
  } catch {
    // No storage: launches open Notes.
  }
}

export function lastTab(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && tabOf(saved) === saved) return saved;
  } catch {
    // As above.
  }
  return DEFAULT_TAB;
}
