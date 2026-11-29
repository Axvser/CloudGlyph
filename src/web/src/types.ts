export type ThemeMode = 'auto' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export interface SiteConfig {
  title: string;
  subtitle: string;
  defaultLanguage: string;
  theme: ThemeMode;
}

export interface LanguageOption {
  code: string;
  displayName: string;
}

/** A page as it appears in tree.json (PascalCase root key `Pages`). */
export interface TreePage {
  title?: string;
  path?: string;
  children?: TreePage[];
}

export interface PageNode {
  title: string;
  path: string;
  children: PageNode[];
  parent?: PageNode;
  expanded: boolean;
}

export interface SearchSource {
  title: string;
  path: string;
  body: string;
}

export interface SearchHit {
  title: string;
  path: string;
  snippet: string;
  score: number;
}
