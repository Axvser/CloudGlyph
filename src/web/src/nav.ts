import type { PageNode } from './types';
import type { PageNodeData } from './content';

export function buildTree(pages: readonly PageNodeData[], parent?: PageNode): PageNode[] {
  return pages.map((page) => {
    const node: PageNode = {
      title: page.title,
      path: page.path,
      children: [],
      parent,
      expanded: false,
    };
    node.children = buildTree(page.children, node);
    return node;
  });
}

/** Depth-first, case-insensitive path lookup (same semantics as the Avalonia viewer). */
export function findNodeByPath(nodes: readonly PageNode[], path: string): PageNode | null {
  for (const node of nodes) {
    if (node.path.toLowerCase() === path.toLowerCase()) return node;
    const child = findNodeByPath(node.children, path);
    if (child) return child;
  }
  return null;
}

export function expandAncestors(node: PageNode): void {
  for (let parent = node.parent; parent; parent = parent.parent) {
    parent.expanded = true;
  }
}

/**
 * Resolve a Markdown link destination to a language-root-relative page directory.
 *
 * Mirrors `DocumentViewModel.ResolvePagePath`: a fragment is stripped, `.`/`..` are honoured,
 * a leading `/` resets to the language root, a trailing `index.md` names the directory it lives
 * in, and any other `.md` file is not a page. Returns null when the target escapes the root or
 * is not a page directory.
 */
export function resolvePagePath(currentPath: string | null, url: string): string | null {
  const fragment = url.indexOf('#');
  let raw = fragment >= 0 ? url.slice(0, fragment) : url;
  raw = raw.trim();
  if (!raw) return null;

  const stack = !raw.startsWith('/') && currentPath
    ? currentPath.split('/').filter((segment) => segment.length > 0)
    : [];

  for (const rawSegment of raw.split('/')) {
    const segment = decodeSegment(rawSegment);
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (stack.length === 0) return null;
      stack.pop();
      continue;
    }
    stack.push(segment);
  }

  if (stack.length > 0 && stack[stack.length - 1] === 'index.md') stack.pop();
  if (stack.length > 0 && /\.md$/i.test(stack[stack.length - 1])) return null;
  return stack.join('/');
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function isSchemeUrl(url: string): boolean {
  if (url.length < 2) return false;
  const first = url[0];
  if (!/[A-Za-z]/.test(first)) return false;
  for (let i = 1; i < url.length; i++) {
    const char = url[i];
    if (char === ':') return true;
    if (!/[A-Za-z0-9+.-]/.test(char)) return false;
  }
  return false;
}

/** True when the link is one the browser should open itself. */
export function isExternalUrl(url: string): boolean {
  if (!isSchemeUrl(url)) return false;
  const scheme = url.slice(0, url.indexOf(':')).toLowerCase();
  return scheme === 'http' || scheme === 'https' || scheme === 'mailto' || scheme === 'tel';
}
