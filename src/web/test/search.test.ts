import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { WikiSearchIndex, tokenize } from '../src/search.ts';
import type { SearchSource } from '../src/types.ts';

function sources(...items: Array<Partial<SearchSource> & { title: string; path: string }>): SearchSource[] {
  return items.map((item) => ({ title: item.title, path: item.path, body: item.body ?? '' }));
}

describe('tokenize', () => {
  it('lower-cases word runs of at least two characters', () => {
    const tokens: string[] = [];
    tokenize('Compiler interpolation a', tokens);
    assert.ok(tokens.includes('compiler'));
    assert.ok(tokens.includes('interpolation'));
    assert.ok(!tokens.includes('a'));
  });

  it('emits CJK unigrams and adjacent pairs', () => {
    const tokens: string[] = [];
    tokenize('编译器', tokens);
    for (const token of ['编', '译', '器', '编译', '译器']) {
      assert.ok(tokens.includes(token), `missing ${token}`);
    }
  });
});

describe('WikiSearchIndex', () => {
  const docs = sources(
    { title: 'Compilation', path: 'compiler', body: 'The compiler compiles C# source code.' },
    { title: 'Unrelated', path: 'other', body: 'Nothing useful here.' },
    { title: '中文页面', path: 'zh', body: '这是一个编译器说明，包含编译流程。' },
  );

  it('matches prefixes while the reader is typing', () => {
    const index = new WikiSearchIndex(docs);
    const hits = index.search('compil');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].path, 'compiler');
  });

  it('requires every token (AND)', () => {
    const index = new WikiSearchIndex(docs);
    assert.deepEqual(index.search('compiler code').map((hit) => hit.path), ['compiler']);
    assert.deepEqual(index.search('compiler nothing'), []);
  });

  it('matches CJK pairs precisely', () => {
    const index = new WikiSearchIndex(docs);
    assert.deepEqual(index.search('编译').map((hit) => hit.path), ['zh']);
  });

  it('ranks title matches above body matches', () => {
    const index = new WikiSearchIndex(sources(
      { title: 'Body only', path: 'a', body: 'alpha token appears here' },
      { title: 'Token in title', path: 'b', body: 'nothing' },
    ));
    assert.equal(index.search('token')[0].path, 'b');
  });

  it('strips style blocks and Markdown syntax before indexing', () => {
    const index = new WikiSearchIndex(sources({
      title: 'Styled',
      path: 'styled',
      body: '<style>.hidden { color: red; }</style>\n## A **bold** [link](x.md)\nVisible text.',
    }));
    assert.deepEqual(index.search('hidden'), []);
    assert.deepEqual(index.search('bold').map((hit) => hit.path), ['styled']);
    assert.deepEqual(index.search('link').map((hit) => hit.path), ['styled']);
  });

  it('returns an empty list for a blank query', () => {
    const index = new WikiSearchIndex(docs);
    assert.deepEqual(index.search('   '), []);
  });
});
