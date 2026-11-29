import type { ResolvedTheme, ThemeMode } from './types';

function darkQuery(): MediaQueryList {
  return window.matchMedia('(prefers-color-scheme: dark)');
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === 'auto') return darkQuery().matches ? 'dark' : 'light';
  return mode;
}

export function applyShellTheme(theme: ResolvedTheme): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

/** Calls onChange when the OS theme changes; only meaningful for `auto`. */
export function watchOsTheme(mode: ThemeMode, onChange: (theme: ResolvedTheme) => void): () => void {
  if (mode !== 'auto') return () => undefined;
  const query = darkQuery();
  const handler = (): void => onChange(query.matches ? 'dark' : 'light');
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', handler);
    return () => query.removeEventListener('change', handler);
  }
  // Safari < 14 fallback.
  query.addListener(handler);
  return () => query.removeListener(handler);
}
