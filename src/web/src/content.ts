import type { LanguageOption, PageNode, SearchSource, TreePage } from './types';

/** Resolve a path against the document (works both at `/` and under a Pages repo subpath). */
export function siteUrl(relativePath: string): URL {
  return new URL(relativePath, document.baseURI);
}

/** Encode each `/`-separated segment; keeps CJK and spaces safe in fetch and hash URLs. */
export function encodePath(path: string): string {
  return path
    .split('/')
    .filter((segment) => segment.length > 0)
    .map(encodeURIComponent)
    .join('/');
}

export function decodePath(path: string): string {
  return path
    .split('/')
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    })
    .join('/');
}

export function contentBaseUrl(language: string, pagePath: string): string {
  const suffix = pagePath ? `${encodePath(pagePath)}/` : '';
  return siteUrl(`Assets/Docs/content/${encodeURIComponent(language)}/${suffix}`).href;
}

async function readJson<T>(url: URL, signal?: AbortSignal): Promise<T | null> {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

async function readText(url: URL, signal?: AbortSignal): Promise<string | null> {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok) return null;
    // Response.text() already strips a leading UTF-8 BOM; the explicit replace is for engines
    // that do not, and for files that were read as raw text.
    return (await response.text()).replace(/^﻿/, '');
  } catch {
    return null;
  }
}

export class ContentRepository {
  private languagesPromise: Promise<LanguageOption[]> | null = null;
  private trees = new Map<string, Promise<PageNodeData[]>>();
  private pages = new Map<string, Promise<string | null>>();

  languages(): Promise<LanguageOption[]> {
    if (!this.languagesPromise) {
      this.languagesPromise = (async () => {
        const entries = await readJson<Array<{ code?: string; displayName?: string }>>(
          siteUrl('Assets/Docs/content/languages_index.json'),
        );
        const options = (entries ?? [])
          .filter((entry): entry is { code: string; displayName?: string } => typeof entry.code === 'string')
          .map((entry) => ({ code: entry.code, displayName: entry.displayName ?? entry.code }));
        return options.length > 0 ? options : [{ code: 'en', displayName: 'English' }];
      })();
    }
    return this.languagesPromise;
  }

  tree(language: string): Promise<PageNodeData[]> {
    const existing = this.trees.get(language);
    if (existing) return existing;

    const created = (async () => {
      const data = await readJson<TreeRoot>(siteUrl(`Assets/Docs/content/${encodeURIComponent(language)}/tree.json`));
      const pages = data?.Pages ?? data?.pages ?? [];
      return pages.map(normalizeTreePage);
    })();
    this.trees.set(language, created);
    return created;
  }

  /** Returns null when the page is absent (the caller decides how to fall back). */
  page(language: string, pagePath: string, signal?: AbortSignal): Promise<string | null> {
    const key = `${language}\u0000${pagePath}`;
    let pending = this.pages.get(key);
    if (!pending) {
      pending = readText(
        siteUrl(`Assets/Docs/content/${encodeURIComponent(language)}/${encodePath(pagePath)}/index.md`),
        signal,
      );
      this.pages.set(key, pending);
      // A failed fetch should not poison the cache forever.
      void pending.then((value) => {
        if (value === null) this.pages.delete(key);
      });
    }
    return pending;
  }

  /** Source list for the search index; 404s are skipped rather than failing the build. */
  async searchSources(
    language: string,
    nodes: readonly PageNode[],
    signal: AbortSignal,
    concurrency = 6,
  ): Promise<SearchSource[]> {
    const flat = flatten(nodes);
    const sources: SearchSource[] = [];
    let next = 0;

    const worker = async (): Promise<void> => {
      while (next < flat.length) {
        if (signal.aborted) return;
        const node = flat[next++];
        const body = await this.page(language, node.path, signal);
        if (signal.aborted) return;
        if (body && body.trim()) sources.push({ title: node.title, path: node.path, body });
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, flat.length)) }, worker));
    return sources;
  }
}

export interface PageNodeData {
  title: string;
  path: string;
  children: PageNodeData[];
}

interface TreeRoot {
  Pages?: TreePage[];
  pages?: TreePage[];
}

export function normalizeTreePage(page: TreePage): PageNodeData {
  return {
    title: typeof page.title === 'string' ? page.title : '',
    path: typeof page.path === 'string' ? page.path : '',
    children: Array.isArray(page.children) ? page.children.map(normalizeTreePage) : [],
  };
}

export function flatten(nodes: readonly PageNode[]): PageNode[] {
  const result: PageNode[] = [];
  const visit = (list: readonly PageNode[]): void => {
    for (const node of list) {
      result.push(node);
      visit(node.children);
    }
  };
  visit(nodes);
  return result;
}
