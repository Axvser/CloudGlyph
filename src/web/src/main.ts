import './styles.css';
import { loadConfig } from './config';
import {
  ContentRepository,
  contentBaseUrl,
  decodePath,
  encodePath,
  flatten,
  siteUrl,
} from './content';
import {
  buildTree,
  expandAncestors,
  findNodeByPath,
  isExternalUrl,
  isSchemeUrl,
  resolvePagePath,
} from './nav';
import { WikiSearchIndex } from './search';
import { applyShellTheme, resolveTheme, watchOsTheme } from './theme';
import { createPreviewCss } from './preview-theme';
import type {
  LanguageOption,
  PageNode,
  ResolvedTheme,
  SearchHit,
  SiteConfig,
} from './types';

const SIDEBAR_MIN = 200;
const SIDEBAR_MAX = 520;
const CONTENT_MIN = 360;
const SIDEBAR_STORAGE_KEY = 'cg.sidebarWidth';
const SEARCH_DEBOUNCE_MS = 120;
const RENDERER_TIMEOUT_MS = 15_000;

interface ShellToPreview {
  cg: 'theme';
  theme: ResolvedTheme;
  css: string;
}

type PreviewMessage =
  | { cg: 'ready' }
  | { cg: 'link'; href: string }
  | { cg: 'focus-search' }
  | { cg: 'content-click' }
  | { cg: 'error'; message: string };

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
}

const el = {
  siteTitle: byId<HTMLElement>('site-title'),
  siteSubtitle: byId<HTMLElement>('site-subtitle'),
  searchWrap: byId<HTMLElement>('search-wrap'),
  searchInput: byId<HTMLInputElement>('search-input'),
  searchClear: byId<HTMLButtonElement>('search-clear'),
  resultsPopup: byId<HTMLElement>('results-popup'),
  resultsHeader: byId<HTMLElement>('results-header'),
  resultsIndexing: byId<HTMLElement>('results-indexing'),
  resultsList: byId<HTMLOListElement>('results-list'),
  languageSelect: byId<HTMLSelectElement>('language-select'),
  tree: byId<HTMLElement>('tree'),
  sidebar: byId<HTMLElement>('sidebar'),
  workspace: byId<HTMLElement>('workspace'),
  splitter: byId<HTMLElement>('splitter'),
  loading: byId<HTMLElement>('loading'),
  status: byId<HTMLElement>('status'),
  navToggle: byId<HTMLButtonElement>('nav-toggle'),
  navScrim: byId<HTMLElement>('nav-scrim'),
  previewFrame: byId<HTMLIFrameElement>('preview-frame'),
};

const repo = new ContentRepository();

let config: SiteConfig = {
  title: 'Cloud Glyph',
  subtitle: '',
  defaultLanguage: 'en',
  theme: 'auto',
};
let languages: LanguageOption[] = [];
let language = 'en';
let nodes: PageNode[] = [];
let selected: PageNode | null = null;
let currentTheme: ResolvedTheme = 'light';

let iframeReady = false;
let pendingTheme: ShellToPreview | null = null;
let pendingRender: { markdown: string; baseUrl: string } | null = null;

let index: WikiSearchIndex | null = null;
let indexing = false;
let indexGeneration = 0;
let indexAbort: AbortController | null = null;

let query = '';
let results: SearchHit[] = [];
let activeResult = -1;
let searchGeneration = 0;
let searchTimer: number | undefined;

let currentRoute = '';
let contentGeneration = 0;
let languageGeneration = 0;

async function main(): Promise<void> {
  config = await loadConfig();
  applyConfigChrome();

  currentTheme = resolveTheme(config.theme);
  applyShellTheme(currentTheme);
  sendTheme();

  languages = await repo.languages();
  populateLanguages();

  const parsed = parseHash();
  language = chooseLanguage(parsed.lang);

  setupFrame();
  setupSplitter();
  setupSearch();
  setupLanguageSelect();
  setupNavToggle();

  window.addEventListener('hashchange', () => void handleRoute());
  window.addEventListener('popstate', () => void handleRoute());

  await loadLanguage(language, parsed.path, 'init');

  watchOsTheme(config.theme, (theme) => {
    currentTheme = theme;
    applyShellTheme(theme);
    sendTheme();
  });
}

function applyConfigChrome(): void {
  el.siteTitle.textContent = config.title;
  el.siteSubtitle.textContent = config.subtitle;
  document.title = config.title;

  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.href = siteUrl('Assets/avalonia-logo.ico').href;
  document.head.append(icon);
}

function populateLanguages(): void {
  const options = languages.map((entry) => {
    const option = document.createElement('option');
    option.value = entry.code;
    option.textContent = entry.displayName;
    return option;
  });
  el.languageSelect.replaceChildren(...options);
}

function setupLanguageSelect(): void {
  el.languageSelect.addEventListener('change', () => {
    const next = el.languageSelect.value;
    if (next && next !== language) void loadLanguage(next, undefined, 'user');
  });
}

function chooseLanguage(preferred?: string): string {
  if (preferred && languages.some((entry) => entry.code === preferred)) return preferred;
  if (languages.some((entry) => entry.code === config.defaultLanguage)) return config.defaultLanguage;
  return languages[0]?.code ?? 'en';
}

// ── Preview iframe ───────────────────────────────────────────────────

function setupFrame(): void {
  window.addEventListener('message', onPreviewMessage);
  el.previewFrame.addEventListener('load', () => post({ cg: 'ping' }));

  const url = new URL('preview.html', document.baseURI);
  url.searchParams.set('theme', currentTheme);
  el.previewFrame.src = url.href;

  window.setTimeout(() => {
    if (!iframeReady) {
      el.loading.hidden = false;
      el.loading.textContent = 'Waiting for the content renderer… (CDN access required)';
    }
  }, RENDERER_TIMEOUT_MS);
}

function onPreviewMessage(event: MessageEvent<unknown>): void {
  if (event.source !== el.previewFrame.contentWindow) return;
  if (event.origin !== location.origin) return;

  const data = event.data;
  if (!data || typeof data !== 'object' || !('cg' in data)) return;
  const message = data as PreviewMessage;

  switch (message.cg) {
    case 'ready':
      iframeReady = true;
      flushPending();
      break;
    case 'focus-search':
      focusSearch();
      break;
    case 'content-click':
      if (query) clearSearch(false);
      break;
    case 'link':
      if (typeof message.href === 'string') handleInternalLink(message.href);
      break;
    case 'error':
      showRendererError(typeof message.message === 'string' ? message.message : 'Unknown error');
      break;
  }
}

function post(message: object): void {
  el.previewFrame.contentWindow?.postMessage(message, location.origin);
}

function sendTheme(): void {
  const message: ShellToPreview = {
    cg: 'theme',
    theme: currentTheme,
    css: createPreviewCss(currentTheme),
  };
  if (iframeReady) post(message);
  else pendingTheme = message;
}

function flushPending(): void {
  if (pendingTheme) {
    post(pendingTheme);
    pendingTheme = null;
  }
  if (pendingRender) {
    const { markdown, baseUrl } = pendingRender;
    pendingRender = null;
    post({ cg: 'render', markdown, baseUrl });
    el.loading.hidden = true;
  }
}

function postRender(markdown: string, baseUrl: string): void {
  if (!iframeReady) {
    pendingRender = { markdown, baseUrl };
    el.loading.hidden = false;
    el.loading.textContent = 'Loading…';
    return;
  }
  post({ cg: 'render', markdown, baseUrl });
  el.loading.hidden = true;
}

function showRendererError(message: string): void {
  el.loading.hidden = false;
  el.loading.textContent = `Content renderer error: ${message}`;
}

// ── Language / tree / page loading ───────────────────────────────────

async function loadLanguage(
  nextLanguage: string,
  requestedPath: string | undefined,
  mode: 'init' | 'user' | 'route',
): Promise<void> {
  const generation = ++languageGeneration;
  // Invalidate any page render still in flight from the previous language/tree.
  contentGeneration++;
  language = nextLanguage;
  el.languageSelect.value = nextLanguage;
  document.documentElement.lang = nextLanguage;

  resetSearch();
  abortIndex();
  selected = null;
  nodes = [];
  renderTree();

  const tree = await repo.tree(nextLanguage);
  // A newer language switch superseded this one while its tree was loading.
  if (generation !== languageGeneration) return;

  nodes = buildTree(tree);
  updateStatus();

  let node = requestedPath ? findNodeByPath(nodes, requestedPath) : null;
  if (!node) node = nodes[0] ?? null;

  if (!node) {
    selected = null;
    renderTree();
    updatePageTitle(null);
    showEmptyState();
    if (mode === 'init') setRoute(routeFor(language, ''), true);
    else if (mode === 'user') setRoute(routeFor(language, ''), false);
    else currentRoute = location.hash;
    return;
  }

  expandAncestors(node);
  selected = node;
  renderTree();
  updatePageTitle(node);

  if (mode === 'init') {
    setRoute(routeFor(language, node.path), true);
  } else if (mode === 'user') {
    setRoute(routeFor(language, node.path), false);
  } else if (!requestedPath || requestedPath !== node.path) {
    setRoute(routeFor(language, node.path), true);
  } else {
    currentRoute = location.hash;
  }

  await showNode(node);
  startIndexBuild();
}

async function showNode(node: PageNode): Promise<void> {
  const generation = ++contentGeneration;
  const pageLanguage = language;
  el.loading.hidden = false;
  el.loading.textContent = 'Loading…';

  try {
    let target = node;
    let markdown = await repo.page(pageLanguage, target.path);
    let guard = 0;
    while (!markdown && target.children.length > 0 && guard++ < 50) {
      target = target.children[0];
      markdown = await repo.page(pageLanguage, target.path);
    }

    // A newer navigation started while this page was loading; its result wins.
    if (generation !== contentGeneration) return;

    if (target !== node) {
      expandAncestors(target);
      selected = target;
      renderTree();
      updatePageTitle(target);
      setRoute(routeFor(pageLanguage, target.path), true);
    }

    const baseUrl = contentBaseUrl(pageLanguage, target.path);
    postRender(
      markdown ?? `# ${target.title}\n\n*Content not available in this language.*`,
      baseUrl,
    );
  } catch (error) {
    if (generation !== contentGeneration) return;
    const message = error instanceof Error ? error.message : String(error);
    postRender(`# Error\n\nFailed to load content: ${message}`, contentBaseUrl(pageLanguage, node.path));
  } finally {
    if (generation === contentGeneration && iframeReady) el.loading.hidden = true;
  }
}

function showEmptyState(): void {
  const baseUrl = contentBaseUrl(language, '');
  postRender('# No pages\n\nThis wiki has no pages in this language yet.', baseUrl);
  updateStatus();
}

function updatePageTitle(node: PageNode | null): void {
  document.title = node ? `${node.title} · ${config.title}` : config.title;
}

function updateStatus(): void {
  const display = languages.find((entry) => entry.code === language)?.displayName ?? language;
  const count = flatten(nodes).length;
  el.status.textContent = `${display} · ${count} ${count === 1 ? 'page' : 'pages'}`;
}

function renderTree(): void {
  el.tree.replaceChildren();

  if (nodes.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'tree-empty';
    empty.textContent = 'No pages';
    el.tree.append(empty);
    return;
  }

  const visit = (list: readonly PageNode[], depth: number): void => {
    for (const node of list) {
      const item = document.createElement('div');
      item.className = 'tree-item';
      item.setAttribute('role', 'treeitem');
      item.setAttribute('aria-level', String(depth + 1));
      item.setAttribute('aria-selected', String(selected === node));
      if (node.children.length > 0) item.setAttribute('aria-expanded', String(node.expanded));
      if (selected === node) item.classList.add('selected');

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'tree-toggle';
      toggle.tabIndex = -1;
      toggle.setAttribute('aria-hidden', 'true');
      toggle.textContent = node.children.length > 0 ? (node.expanded ? '▾' : '▸') : '';
      toggle.addEventListener('click', (event) => {
        event.stopPropagation();
        node.expanded = !node.expanded;
        renderTree();
      });

      const label = document.createElement('button');
      label.type = 'button';
      label.className = 'tree-label';
      label.textContent = node.title;
      label.title = node.title;
      label.addEventListener('click', () => navigateTo(node));
      label.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowRight' && node.children.length > 0 && !node.expanded) {
          event.preventDefault();
          node.expanded = true;
          renderTree();
        } else if (event.key === 'ArrowLeft' && node.expanded) {
          event.preventDefault();
          node.expanded = false;
          renderTree();
        }
      });

      item.append(toggle, label);
      el.tree.append(item);

      if (node.children.length > 0 && node.expanded) visit(node.children, depth + 1);
    }
  };

  visit(nodes, 0);
  requestAnimationFrame(() => {
    el.tree.querySelector('.tree-item.selected')?.scrollIntoView({ block: 'nearest' });
  });
}

function navigateTo(node: PageNode): void {
  expandAncestors(node);
  selected = node;
  renderTree();
  updatePageTitle(node);
  setRoute(routeFor(language, node.path), false);
  void showNode(node);
  closeMobileNav();
}

function handleInternalLink(href: string): void {
  if (!href || href.startsWith('#')) return;
  if (isExternalUrl(href)) return;
  if (isSchemeUrl(href)) return;

  const target = resolvePagePath(selected?.path ?? null, href);
  if (target === null) return;
  const node = findNodeByPath(nodes, target);
  if (node) navigateTo(node);
}

// ── Routing ──────────────────────────────────────────────────────────

function routeFor(lang: string, path: string): string {
  const encodedPath = path ? encodePath(path) : '';
  return `#/${encodeURIComponent(lang)}${encodedPath ? `/${encodedPath}` : ''}`;
}

function setRoute(route: string, replace: boolean): void {
  const target = route.startsWith('#') ? route : `#${route}`;
  if (location.hash === target) {
    currentRoute = target;
    return;
  }
  if (replace) history.replaceState(null, '', target);
  else history.pushState(null, '', target);
  currentRoute = target;
}

function parseHash(): { lang?: string; path?: string } {
  const raw = location.hash.replace(/^#\/?/, '');
  if (!raw) return {};
  const parts = raw.split('/').filter((part) => part.length > 0);
  const rawLanguage = parts.shift();
  const lang = rawLanguage ? safeDecode(rawLanguage) : undefined;
  const path = parts.length > 0 ? decodePath(parts.join('/')) : undefined;
  return { lang, path: path || undefined };
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function handleRoute(): Promise<void> {
  const raw = location.hash;
  if (raw === currentRoute) return;

  const parsed = parseHash();
  const targetLanguage = chooseLanguage(parsed.lang);
  const languageValid = !parsed.lang || languages.some((entry) => entry.code === parsed.lang);

  if (targetLanguage !== language) {
    await loadLanguage(targetLanguage, parsed.path, 'route');
    return;
  }

  const node = parsed.path ? findNodeByPath(nodes, parsed.path) : null;
  if (node) {
    currentRoute = raw;
    expandAncestors(node);
    selected = node;
    renderTree();
    updatePageTitle(node);
    if (!languageValid) setRoute(routeFor(language, node.path), true);
    await showNode(node);
    return;
  }

  const fallback = nodes[0] ?? null;
  if (fallback) {
    selected = fallback;
    expandAncestors(fallback);
    renderTree();
    updatePageTitle(fallback);
    setRoute(routeFor(language, fallback.path), true);
    await showNode(fallback);
  } else {
    currentRoute = raw;
    showEmptyState();
  }
}

// ── Splitter ─────────────────────────────────────────────────────────

const splitterState = {
  dragging: false,
  grab: 0,
};

function setSidebarWidth(width: number): void {
  const clamped = Math.round(Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, width)));
  el.workspace.style.setProperty('--sidebar-width', `${clamped}px`);
  el.splitter.setAttribute('aria-valuenow', String(clamped));
}

function saveSidebarWidth(): void {
  try {
    const value = Number.parseFloat(
      el.workspace.style.getPropertyValue('--sidebar-width') || '',
    );
    if (Number.isFinite(value)) localStorage.setItem(SIDEBAR_STORAGE_KEY, String(value));
  } catch {
    // Private mode / storage disabled: the width simply does not persist.
  }
}

function clampSidebarToViewport(): void {
  const rect = el.workspace.getBoundingClientRect();
  if (rect.width <= 0) return;
  const current = Number.parseFloat(
    el.workspace.style.getPropertyValue('--sidebar-width') || `${280}`,
  );
  const max = Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, rect.width - 8 - CONTENT_MIN));
  if (Number.isFinite(current) && current > max) setSidebarWidth(max);
}

function setupSplitter(): void {
  try {
    const saved = Number.parseFloat(localStorage.getItem(SIDEBAR_STORAGE_KEY) ?? '');
    if (Number.isFinite(saved)) setSidebarWidth(saved);
  } catch {
    // ignore
  }
  clampSidebarToViewport();
  window.addEventListener('resize', clampSidebarToViewport);

  el.splitter.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const workspaceRect = el.workspace.getBoundingClientRect();
    const sidebarRect = el.sidebar.getBoundingClientRect();
    splitterState.dragging = true;
    splitterState.grab = event.clientX - (workspaceRect.left + sidebarRect.width);
    el.splitter.setPointerCapture(event.pointerId);
    document.body.classList.add('resizing');
    event.preventDefault();
  });

  el.splitter.addEventListener('pointermove', (event) => {
    if (!splitterState.dragging) return;
    const rect = el.workspace.getBoundingClientRect();
    const width = event.clientX - rect.left - splitterState.grab;
    const max = Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, rect.width - 8 - CONTENT_MIN));
    setSidebarWidth(Math.min(width, max));
  });

  const stop = (): void => {
    if (!splitterState.dragging) return;
    splitterState.dragging = false;
    document.body.classList.remove('resizing');
    saveSidebarWidth();
  };
  el.splitter.addEventListener('pointerup', stop);
  el.splitter.addEventListener('pointercancel', stop);
  el.splitter.addEventListener('lostpointercapture', stop);

  el.splitter.addEventListener('keydown', (event) => {
    const current = Number.parseFloat(
      el.workspace.style.getPropertyValue('--sidebar-width') || `${280}`,
    );
    let next: number | null = null;
    if (event.key === 'ArrowLeft') next = current - 16;
    else if (event.key === 'ArrowRight') next = current + 16;
    else if (event.key === 'Home') next = SIDEBAR_MIN;
    else if (event.key === 'End') next = SIDEBAR_MAX;
    if (next === null) return;
    event.preventDefault();
    setSidebarWidth(next);
    saveSidebarWidth();
  });
}

// ── Search ───────────────────────────────────────────────────────────

function setupSearch(): void {
  el.searchInput.addEventListener('input', () => {
    query = el.searchInput.value;
    onQueryChanged();
  });

  el.searchInput.addEventListener('focus', () => {
    if (query.trim()) openResults();
  });

  el.searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === 'Enter') {
      if (activeResult >= 0 && results[activeResult]) {
        event.preventDefault();
        selectHit(results[activeResult]);
      }
    } else if (event.key === 'Escape') {
      if (query) {
        event.preventDefault();
        clearSearch(true);
      }
    }
  });

  el.searchClear.addEventListener('click', () => clearSearch(true));

  document.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if (query && target instanceof Node && !el.searchWrap.contains(target)) {
      clearSearch(false);
    }
  }, true);

  window.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey &&
        event.key.toLowerCase() === 'k') {
      event.preventDefault();
      focusSearch();
    }
  });
}

function onQueryChanged(): void {
  el.searchClear.hidden = query.trim().length === 0;

  if (!query.trim()) {
    closeResults();
    results = [];
    activeResult = -1;
    renderResults();
    return;
  }

  openResults();
  renderResults();
  scheduleSearch(SEARCH_DEBOUNCE_MS);
}

function scheduleSearch(delay: number): void {
  window.clearTimeout(searchTimer);
  const generation = ++searchGeneration;
  searchTimer = window.setTimeout(() => runSearch(generation), delay);
}

function runSearch(generation: number): void {
  if (generation !== searchGeneration) return;
  if (!index) {
    renderResults();
    return;
  }
  results = index.search(query, 50);
  activeResult = results.length > 0 ? 0 : -1;
  renderResults();
}

function renderResults(): void {
  const hasQuery = query.trim().length > 0;
  el.resultsPopup.hidden = !hasQuery;
  el.searchInput.setAttribute('aria-expanded', String(hasQuery));
  if (!hasQuery) {
    el.searchInput.removeAttribute('aria-activedescendant');
    el.resultsList.replaceChildren();
    el.resultsHeader.textContent = 'No matches';
    el.resultsIndexing.hidden = true;
    return;
  }

  el.resultsIndexing.hidden = !indexing;
  const count = results.length;
  el.resultsHeader.textContent = indexing && count === 0
    ? 'Searching…'
    : count === 0
      ? 'No matches'
      : count === 1
        ? '1 match'
        : `${count} matches`;

  el.resultsList.replaceChildren();
  results.forEach((hit, indexInList) => {
    const item = document.createElement('li');
    item.className = 'result';
    item.id = `search-result-${indexInList}`;
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', String(indexInList === activeResult));
    if (indexInList === activeResult) item.classList.add('active');

    const title = document.createElement('div');
    title.className = 'result-title';
    title.textContent = hit.title;

    const snippet = document.createElement('div');
    snippet.className = 'result-snippet';
    snippet.textContent = hit.snippet;

    item.append(title, snippet);
    item.addEventListener('click', () => selectHit(hit));
    el.resultsList.append(item);
  });

  if (activeResult >= 0) {
    el.searchInput.setAttribute('aria-activedescendant', `search-result-${activeResult}`);
    el.resultsList.children[activeResult]?.scrollIntoView({ block: 'nearest' });
  } else {
    el.searchInput.removeAttribute('aria-activedescendant');
  }
}

function openResults(): void {
  if (!query.trim()) return;
  el.resultsPopup.hidden = false;
  el.searchInput.setAttribute('aria-expanded', 'true');
}

function closeResults(): void {
  el.resultsPopup.hidden = true;
  el.searchInput.setAttribute('aria-expanded', 'false');
  el.searchInput.removeAttribute('aria-activedescendant');
}

function moveActive(delta: number): void {
  if (!query.trim()) return;
  openResults();
  if (results.length === 0) return;
  if (activeResult < 0) activeResult = delta > 0 ? 0 : results.length - 1;
  else activeResult = (activeResult + delta + results.length) % results.length;
  renderResults();
}

function selectHit(hit: SearchHit): void {
  const node = findNodeByPath(nodes, hit.path);
  clearSearch(false);
  if (node) navigateTo(node);
}

function clearSearch(focus: boolean): void {
  query = '';
  el.searchInput.value = '';
  el.searchClear.hidden = true;
  results = [];
  activeResult = -1;
  searchGeneration++;
  window.clearTimeout(searchTimer);
  closeResults();
  renderResults();
  if (focus) el.searchInput.focus();
}

function focusSearch(): void {
  el.searchInput.focus();
  el.searchInput.select();
  if (query.trim()) openResults();
}

function resetSearch(): void {
  clearSearch(false);
}

// ── Search index ─────────────────────────────────────────────────────

function abortIndex(): void {
  indexAbort?.abort();
  indexAbort = null;
  index = null;
  indexing = false;
  indexGeneration++;
  renderResults();
}

function startIndexBuild(): void {
  abortIndex();
  const generation = indexGeneration;
  const controller = new AbortController();
  indexAbort = controller;
  indexing = true;
  renderResults();

  const treeNodes = nodes;
  const buildLanguage = language;

  void (async () => {
    try {
      const sources = await repo.searchSources(buildLanguage, treeNodes, controller.signal);
      if (generation !== indexGeneration || controller.signal.aborted) return;
      index = new WikiSearchIndex(sources);
    } catch {
      if (generation === indexGeneration) index = null;
    } finally {
      if (generation === indexGeneration) {
        indexing = false;
        renderResults();
        if (query.trim()) scheduleSearch(0);
      }
    }
  })();
}

// ── Mobile navigation ────────────────────────────────────────────────

function setupNavToggle(): void {
  el.navToggle.addEventListener('click', () => {
    const open = !document.body.classList.contains('nav-open');
    setMobileNav(open);
  });
  el.navScrim.addEventListener('click', () => setMobileNav(false));
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setMobileNav(false);
  });
  const desktopQuery = window.matchMedia('(min-width: 801px)');
  desktopQuery.addEventListener?.('change', (event) => {
    if (event.matches) setMobileNav(false);
  });
}

function setMobileNav(open: boolean): void {
  document.body.classList.toggle('nav-open', open);
  el.navToggle.setAttribute('aria-expanded', String(open));
  el.navScrim.hidden = !open;
}

function closeMobileNav(): void {
  setMobileNav(false);
}

main().catch((error: unknown) => {
  console.error('[CloudGlyph] Failed to start', error);
  el.loading.hidden = false;
  el.loading.textContent = 'Failed to start the wiki.';
});
