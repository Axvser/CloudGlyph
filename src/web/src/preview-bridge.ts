/**
 * Bridge between the CloudGlyph shell and the vendored AvalonMarkdown renderer page.
 *
 * The renderer is a classic script that exposes window.renderMarkdown / setTheme /
 * setCustomCss / setPreviewConfig. This module only translates messages and owns the link
 * policy, so the renderer itself stays byte-for-byte upstream.
 */

declare global {
  interface Window {
    setPreviewConfig?: (config: Record<string, unknown>) => void;
    setTheme?: (theme: 'light' | 'dark') => void;
    setCustomCss?: (css: string) => void;
    renderMarkdown?: (text: string, followToBottom?: boolean) => void;
  }
}

type ShellMessage =
  | { cg: 'render'; markdown: string; baseUrl: string }
  | { cg: 'theme'; theme: 'light' | 'dark'; css: string }
  | { cg: 'scroll-top' }
  | { cg: 'ping' };

type PreviewMessage =
  | { cg: 'ready' }
  | { cg: 'link'; href: string }
  | { cg: 'focus-search' }
  | { cg: 'content-click' }
  | { cg: 'error'; message: string };

let lastBaseUrl = '';

function post(message: PreviewMessage): void {
  if (window.parent === window) return;
  window.parent.postMessage(message, location.origin);
}

function render(markdown: string, baseUrl: string): void {
  lastBaseUrl = baseUrl;
  if (typeof window.renderMarkdown !== 'function') {
    post({ cg: 'error', message: 'The Markdown renderer failed to load.' });
    return;
  }
  try {
    window.renderMarkdown(markdown, false);
    rewriteRelativeMedia();
    window.scrollTo({ top: 0, behavior: 'auto' });
  } catch (error) {
    post({ cg: 'error', message: error instanceof Error ? error.message : String(error) });
  }
}

function applyTheme(theme: 'light' | 'dark', css: string): void {
  window.setCustomCss?.(css);
  window.setTheme?.(theme);
  // setTheme re-renders the document from data-source, which restores the original relative
  // media URLs; rewrite them again against the current page directory.
  rewriteRelativeMedia();
}

function isRelativeSrc(src: string): boolean {
  return src.length > 0 && !/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(src);
}

function rewriteRelativeMedia(): void {
  if (!lastBaseUrl) return;
  let base: URL;
  try {
    base = new URL(lastBaseUrl, location.href);
  } catch {
    return;
  }

  for (const image of document.querySelectorAll<HTMLImageElement>('#preview img[src]')) {
    const src = image.getAttribute('src') ?? '';
    if (isRelativeSrc(src)) image.src = new URL(src, base).href;
  }
  for (const source of document.querySelectorAll<HTMLSourceElement>('#preview video source[src]')) {
    const src = source.getAttribute('src') ?? '';
    if (isRelativeSrc(src)) source.src = new URL(src, base).href;
  }
}

function linkTarget(event: Event): HTMLAnchorElement | null {
  const target = event.target;
  if (!(target instanceof Element)) return null;
  const anchor = target.closest('a[href]');
  return anchor instanceof HTMLAnchorElement ? anchor : null;
}

function handleLink(event: MouseEvent): void {
  const anchor = linkTarget(event);
  if (!anchor) return;

  const raw = anchor.getAttribute('data-href') ?? anchor.getAttribute('href') ?? '';
  if (!raw) return;

  event.preventDefault();
  event.stopImmediatePropagation();

  if (raw.startsWith('#')) {
    const id = safeDecode(raw.slice(1));
    if (!id) return;
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
    return;
  }

  if (/^(https?|mailto|tel):/i.test(raw)) {
    window.open(raw, '_blank', 'noopener');
    return;
  }

  // Unknown scheme (javascript:, data:, file:, …): swallow rather than navigate the iframe.
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return;

  post({ cg: 'link', href: raw });
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

window.addEventListener('message', (event: MessageEvent<unknown>) => {
  if (event.source !== window.parent) return;
  const data = event.data;
  if (!data || typeof data !== 'object' || !('cg' in data)) return;
  const message = data as ShellMessage;

  switch (message.cg) {
    case 'render':
      if (typeof message.markdown === 'string' && typeof message.baseUrl === 'string') {
        render(message.markdown, message.baseUrl);
      }
      break;
    case 'theme':
      if (message.theme === 'light' || message.theme === 'dark') {
        applyTheme(message.theme, typeof message.css === 'string' ? message.css : '');
      }
      break;
    case 'scroll-top':
      window.scrollTo({ top: 0, behavior: 'auto' });
      break;
    case 'ping':
      post({ cg: 'ready' });
      break;
  }
});

// A capture listener runs before the renderer's per-anchor bubble handlers, so it owns the
// final say on every link and the shell never sees the renderer's string-encoded [LINK] bridge.
document.addEventListener('click', handleLink, true);

// The shell's search popup is light-dismissed by clicks outside it; a click inside this iframe
// happens in a different document, so it would otherwise leave the popup open.
document.addEventListener('pointerdown', () => post({ cg: 'content-click' }), true);

window.addEventListener('keydown', (event: KeyboardEvent) => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey &&
      event.key.toLowerCase() === 'k') {
    event.preventDefault();
    post({ cg: 'focus-search' });
  }
}, true);

// The renderer accepts config only after it is ready. This is the single call; it re-renders
// the current (empty) source, so it must not be repeated on every page.
window.setPreviewConfig?.({
  autoScrollOnUpdate: false,
  contextMenuEnabled: false,
  showCopyButton: true,
  showCodeLanguage: true,
  maxCodeBlockHeight: 480,
});

post({ cg: 'ready' });

export {};
