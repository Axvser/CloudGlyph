import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildTree,
  expandAncestors,
  findNodeByPath,
  isExternalUrl,
  resolvePagePath,
} from '../src/nav.ts';

describe('resolvePagePath', () => {
  it('resolves a relative sibling link from the current page directory', () => {
    assert.equal(resolvePagePath('0_Welcome', '../1_QuickStart/index.md'), '1_QuickStart');
    assert.equal(resolvePagePath('1_QuickStart/00_install', '../../2_API/index.md'), '2_API');
  });

  it('resolves a child link relative to the current page', () => {
    assert.equal(resolvePagePath('1_QuickStart', '00_install/index.md'), '1_QuickStart/00_install');
  });

  it('treats a leading slash as the language root', () => {
    assert.equal(
      resolvePagePath('1_QuickStart/00_install', '/2_API/00_types/index.md'),
      '2_API/00_types',
    );
  });

  it('strips fragments', () => {
    assert.equal(resolvePagePath('a', '../b/index.md#heading'), 'b');
  });

  it('rejects escapes above the language root', () => {
    assert.equal(resolvePagePath('a', '../../outside/index.md'), null);
    assert.equal(resolvePagePath(null, '../outside/index.md'), null);
  });

  it('rejects non-index Markdown files', () => {
    assert.equal(resolvePagePath('a', 'notes.md'), null);
  });

  it('handles percent-encoded CJK segments', () => {
    assert.equal(
      resolvePagePath('0_欢迎', '../1_%E5%BF%AB%E9%80%9F%E5%BC%80%E5%A7%8B/index.md'),
      '1_快速开始',
    );
  });

  it('returns null for empty or fragment-only links', () => {
    assert.equal(resolvePagePath('a', '#anchor'), null);
    assert.equal(resolvePagePath('a', ''), null);
  });
});

describe('tree helpers', () => {
  const tree = buildTree([
    {
      title: 'Quick Start',
      path: '1_QuickStart',
      children: [
        { title: 'Install', path: '1_QuickStart/00_install', children: [] },
      ],
    },
  ]);

  it('finds paths case-insensitively', () => {
    assert.equal(
      findNodeByPath(tree, '1_quickstart/00_INSTALL')?.title,
      'Install',
    );
  });

  it('expands every ancestor of a node', () => {
    const install = findNodeByPath(tree, '1_QuickStart/00_install');
    assert.ok(install);
    if (!install) return;
    expandAncestors(install);
    assert.equal(tree[0].expanded, true);
  });
});

describe('isExternalUrl', () => {
  it('accepts browser-owned schemes', () => {
    assert.equal(isExternalUrl('https://example.com'), true);
    assert.equal(isExternalUrl('mailto:a@example.com'), true);
    assert.equal(isExternalUrl('tel:+123'), true);
  });

  it('rejects relative and unknown schemes', () => {
    assert.equal(isExternalUrl('../a/index.md'), false);
    assert.equal(isExternalUrl('javascript:alert(1)'), false);
  });
});
