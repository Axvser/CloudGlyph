import { siteUrl } from './content';
import type { SiteConfig, ThemeMode } from './types';

const DEFAULTS: SiteConfig = {
  title: 'Cloud Glyph',
  subtitle: '',
  defaultLanguage: 'en',
  theme: 'auto',
};

async function readJsonObject(url: URL): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) return null;
    const value: unknown = await response.json();
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function themeMode(value: unknown): ThemeMode | null {
  return value === 'auto' || value === 'light' || value === 'dark' ? value : null;
}

/**
 * Merge order: built-in defaults → Assets/Docs/config/site.json → repo-root config.json.
 * The root config is tracked, user-owned and preserved by sync_template.py; a missing or
 * malformed file simply falls through to the next source.
 */
export async function loadConfig(): Promise<SiteConfig> {
  const [site, override] = await Promise.all([
    readJsonObject(siteUrl('Assets/Docs/config/site.json')),
    readJsonObject(siteUrl('config.json')),
  ]);

  const config: SiteConfig = { ...DEFAULTS };
  for (const source of [site, override]) {
    if (!source) continue;
    const title = text(source.title);
    const subtitle = text(source.subtitle);
    const defaultLanguage = text(source.defaultLanguage);
    const theme = themeMode(source.theme);
    if (title) config.title = title;
    if (subtitle) config.subtitle = subtitle;
    if (defaultLanguage) config.defaultLanguage = defaultLanguage;
    if (theme) config.theme = theme;
  }
  return config;
}
