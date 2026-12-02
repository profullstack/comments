import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePost, buildThreads, rssFor, ago, esc } from '../src/core.js';

test('topics need a subject; replies inherit Re:', () => {
  assert.equal(validatePost({ body: 'hello there' }).ok, false);
  assert.deepEqual(validatePost({ subject: 'Hi all', body: 'hello there' }).value, { subject: 'Hi all', body: 'hello there' });
  assert.equal(validatePost({ body: 'yes' }, { parent: { subject: 'Hi all', depth: 0 } }).value.subject, 'Re: Hi all');
  assert.equal(validatePost({ body: 'yes' }, { parent: { subject: 'Re: Hi all', depth: 1 } }).value.subject, 'Re: Hi all');
  assert.match(validatePost({ body: 'x' }).error, /something/);
  assert.match(validatePost({ body: 'ok ok' }, { parent: { subject: 's', depth: 8 } }).error, /deep/);
  assert.equal(validatePost({ subject: 'a\nb\u0000c', body: 'hey you' }).value.subject, 'a bc');
});

test('buildThreads nests replies and sorts topics by last activity', () => {
  const t = buildThreads([
    { id: 1, parentId: null, subject: 'A', createdAt: '2026-12-01T00:00:00Z' },
    { id: 2, parentId: null, subject: 'B', createdAt: '2026-12-01T01:00:00Z' },
    { id: 3, parentId: 1, subject: 'Re: A', createdAt: '2026-12-02T00:00:00Z' },
    { id: 4, parentId: 3, subject: 'Re: A', createdAt: '2026-12-02T01:00:00Z' },
  ]);
  assert.deepEqual(t.map((x) => x.id), [1, 2]);
  assert.equal(t[0].replyCount, 2);
  assert.equal(t[0].replies[0].replies[0].id, 4);
  assert.equal(t[0].replies[0].replies[0].depth, 2);
  assert.equal(t[0].lastAt, '2026-12-02T01:00:00Z');
});

test('rss escapes and links each post', () => {
  const x = rssFor({ title: 'alt.atheism', link: 'https://alt.atheism.pit.world/', posts: [{ id: 7, subject: '<b>x</b>', body: 'a & b', author: 'z', createdAt: '2026-12-02T00:00:00Z' }] });
  assert.match(x, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.match(x, /#post-7/);
  assert.match(x, /a &amp; b/);
});

test('ago and esc', () => {
  assert.equal(ago('2026-12-02T00:00:00Z', Date.parse('2026-12-02T03:00:00Z')), '3 hours ago');
  assert.equal(ago('2026-12-02T00:00:00Z', Date.parse('2026-12-02T00:00:10Z')), 'just now');
  assert.equal(esc('<"'), '&lt;&quot;');
});

test('postsFor splits page-level and per-item threads', async () => {
  globalThis.HTMLElement ??= class {};
  const { postsFor } = await import('../src/index.js');
  const posts = [{ id: 1, item: null }, { id: 2, item: 'faq:1' }, { id: 3 }, { id: 4, item: 'https://x.y/' }];
  assert.deepEqual(postsFor(posts, null).map((p) => p.id), [1, 3]);
  assert.deepEqual(postsFor(posts, 'faq:1').map((p) => p.id), [2]);
  assert.deepEqual(postsFor(posts, 'https://x.y/').map((p) => p.id), [4]);
});
