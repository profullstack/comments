/**
 * <comments-board dn="alt.atheism" api="https://moshcoding.com" [feed] [share]>
 *
 * WWWThreads-style board for one page: a topic list (subject, author, replies,
 * last post), a topic view with the full nested reply tree, Reply on any post,
 * New topic, and Share. Reading is open; posting, replying and sharing need
 * "Sign in with CoinPay" (a popup on the API's origin that hands back a scoped
 * token by postMessage; the token lives in localStorage on this page only).
 * Styled by @profullstack/css, so any data-look applies.
 */
import { esc, validatePost, buildThreads, ago, LIMITS } from './core.js';

export * from './core.js';

const HTMLElementBase = globalThis.HTMLElement ?? class {};
const TOKEN_KEY = 'pf-comments-token';

export function readToken(storage = globalThis.localStorage) {
  try {
    const t = JSON.parse(storage?.getItem(TOKEN_KEY) || 'null');
    return t && t.token && t.exp * 1000 > Date.now() ? t : null;
  } catch {
    return null;
  }
}

/** Open the CoinPay sign-in popup; resolves with { token, name, exp } or null. */
export function signIn(api, { storage = globalThis.localStorage } = {}) {
  return new Promise((resolve) => {
    const url = new URL('/comments/auth', api);
    url.searchParams.set('origin', location.origin);
    const w = window.open(url.href, 'pf-comments-signin', 'width=520,height=720');
    if (!w) return resolve(null);
    const apiOrigin = new URL(api).origin;
    const onMsg = (e) => {
      if (e.origin !== apiOrigin || e.data?.type !== 'pf-comments-token') return;
      window.removeEventListener('message', onMsg);
      const t = { token: e.data.token, name: e.data.name, exp: e.data.exp };
      storage?.setItem(TOKEN_KEY, JSON.stringify(t));
      resolve(t);
    };
    window.addEventListener('message', onMsg);
    const timer = setInterval(() => { if (w.closed) { clearInterval(timer); setTimeout(() => resolve(readToken(storage)), 300); } }, 500);
  });
}

export class CommentsBoard extends HTMLElementBase {
  connectedCallback() {
    if (this.dataset.ready) return;
    this.dataset.ready = '1';
    this.api = this.getAttribute('api') || 'https://moshcoding.com';
    this.dn = this.getAttribute('dn') || location.hostname;
    this.view = { topic: null };
    this.innerHTML = `<section class="stack comments-board" aria-labelledby="cb-title">
      <div class="cluster" data-justify="between"><h2 id="cb-title">${esc(this.getAttribute('title') || 'Discussion')}</h2><div class="cluster" data-auth></div></div>
      <div data-body><p class="muted">Loading posts…</p></div>
      <p class="alert" role="status" hidden></p></section>`;
    this.load();
  }

  say(text, tone = 'warning') {
    const m = this.querySelector('[role="status"]');
    m.hidden = !text;
    m.dataset.tone = tone;
    m.textContent = text || '';
  }

  renderAuth() {
    const t = readToken();
    const el = this.querySelector('[data-auth]');
    const feed = this.hasAttribute('feed') ? `<a href="${esc(new URL(`/api/comments/feed?dn=${encodeURIComponent(this.dn)}`, this.api).href)}">RSS</a>` : '';
    el.innerHTML = t
      ? `${feed}<span class="badge">Signed in as ${esc(t.name)}</span><button type="button" data-variant="ghost" data-signout>Sign out</button>`
      : `${feed}<button type="button" data-variant="secondary" data-signin>Sign in with CoinPay to post</button>`;
    el.querySelector('[data-signin]')?.addEventListener('click', async () => { if (await signIn(this.api)) this.render(); });
    el.querySelector('[data-signout]')?.addEventListener('click', () => { localStorage.removeItem(TOKEN_KEY); this.render(); });
  }

  async load() {
    try {
      const r = await fetch(new URL(`/api/comments?dn=${encodeURIComponent(this.dn)}`, this.api).href);
      const body = await r.json();
      this.posts = body.posts || [];
      this.shares = body.shares || 0;
    } catch {
      this.posts = [];
      this.say('Posts could not be loaded right now.', 'danger');
    }
    const hash = location.hash.match(/^#post-(\d+)$/);
    if (hash) {
      const p = this.posts.find((x) => String(x.id) === hash[1]);
      if (p) this.view.topic = p.rootId || p.id;
    }
    this.render();
  }

  render() {
    this.renderAuth();
    const threads = buildThreads(this.posts || []);
    const body = this.querySelector('[data-body]');
    if (this.view.topic) {
      const topic = threads.find((t) => t.id === this.view.topic);
      if (!topic) { this.view.topic = null; return this.render(); }
      const tree = (n) => `<li id="post-${n.id}" class="stack" data-space="sm">
          <article class="card stack" data-space="sm">
            <div class="cluster" data-justify="between"><strong>${esc(n.subject)}</strong><small class="muted">${esc(n.author)} · <time datetime="${esc(n.createdAt)}">${esc(ago(n.createdAt))}</time></small></div>
            <p style="white-space:pre-wrap;margin:0">${esc(n.body)}</p>
            <div class="cluster"><button type="button" data-variant="ghost" data-reply="${n.id}">Reply</button></div>
            <div data-reply-slot="${n.id}"></div>
          </article>
          ${n.replies.length ? `<ul role="list" class="stack" style="padding-inline-start:clamp(.75rem,3vw,2rem);border-inline-start:2px solid var(--pf-color-border)">${n.replies.map(tree).join('')}</ul>` : ''}
        </li>`;
      body.innerHTML = `<p><button type="button" data-variant="ghost" data-back>← All topics</button></p><ul role="list" class="stack">${tree(topic)}</ul>`;
      body.querySelector('[data-back]').addEventListener('click', () => { this.view.topic = null; history.replaceState(null, '', location.pathname); this.render(); });
      body.querySelectorAll('[data-reply]').forEach((b) => b.addEventListener('click', () => this.compose(Number(b.dataset.reply))));
      return;
    }
    const rows = threads.map((t) => `<tr>
        <td><a href="#post-${t.id}" data-open="${t.id}">${esc(t.subject)}</a></td>
        <td>${esc(t.author)}</td><td>${t.replyCount}</td>
        <td><time datetime="${esc(t.lastAt)}">${esc(ago(t.lastAt))}</time></td></tr>`).join('');
    body.innerHTML = `${threads.length
      ? `<table><thead><tr><th>Topic</th><th>Started by</th><th>Replies</th><th>Last post</th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p class="muted">No topics yet. Start the first one.</p>'}
      <div class="cluster"><button type="button" data-new>New topic</button>${this.hasAttribute('share') ? '<button type="button" data-variant="secondary" data-share>Share</button>' : ''}${this.shares ? `<small class="muted">${this.shares} share${this.shares === 1 ? '' : 's'}</small>` : ''}</div>
      <div data-reply-slot="new"></div>`;
    body.querySelectorAll('[data-open]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); this.view.topic = Number(a.dataset.open); history.replaceState(null, '', `#post-${a.dataset.open}`); this.render(); }));
    body.querySelector('[data-new]').addEventListener('click', () => this.compose(null));
    body.querySelector('[data-share]')?.addEventListener('click', () => this.share());
  }

  async requireAuth() {
    return readToken() || (await signIn(this.api).then((t) => { this.renderAuth(); return t; }));
  }

  async compose(parentId) {
    const t = await this.requireAuth();
    if (!t) return this.say('Sign in with CoinPay to post.');
    const slot = this.querySelector(`[data-reply-slot="${parentId ?? 'new'}"]`);
    const parent = parentId ? this.posts.find((p) => p.id === parentId) : null;
    slot.innerHTML = `<form class="stack" data-space="sm">
        <label>Subject<input name="subject" maxlength="${LIMITS.subject}" ${parent ? `placeholder="${esc(/^re:/i.test(parent.subject) ? parent.subject : `Re: ${parent.subject}`)}"` : 'required'}></label>
        <label>${parent ? 'Your reply' : 'Your post'}<textarea name="body" rows="5" maxlength="${LIMITS.body}" required></textarea></label>
        <div class="cluster"><button type="submit">${parent ? 'Post reply' : 'Post topic'}</button><button type="button" data-variant="ghost" data-cancel>Cancel</button></div>
      </form>`;
    const form = slot.querySelector('form');
    form.querySelector('[data-cancel]').addEventListener('click', () => { slot.innerHTML = ''; });
    form.querySelector('textarea').focus();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      const v = validatePost(data, { parent });
      if (!v.ok) return this.say(v.error, 'danger');
      form.querySelector('button[type=submit]').disabled = true;
      const res = await fetch(new URL('/api/comments', this.api).href, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${t.token}` },
        body: JSON.stringify({ dn: this.dn, parentId: parentId || null, ...v.value }),
      }).catch(() => null);
      const body = await res?.json().catch(() => ({}));
      if (!res?.ok) {
        if (res?.status === 401) localStorage.removeItem(TOKEN_KEY);
        form.querySelector('button[type=submit]').disabled = false;
        return this.say(body?.error || 'Could not post that. Try again.', 'danger');
      }
      this.say('Posted.', 'success');
      this.posts.push(body.post);
      this.view.topic = body.post.rootId || body.post.id;
      history.replaceState(null, '', `#post-${body.post.id}`);
      this.render();
    });
  }

  async share() {
    const t = await this.requireAuth();
    if (!t) return this.say('Sign in with CoinPay to share.');
    const url = location.href.split('#')[0];
    const title = document.title;
    fetch(new URL('/api/comments/share', this.api).href, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${t.token}` }, body: JSON.stringify({ dn: this.dn, url }) }).catch(() => {});
    if (navigator.share) { try { await navigator.share({ title, url }); return; } catch { /* fall through */ } }
    const slot = this.querySelector('[data-reply-slot="new"]');
    const enc = encodeURIComponent;
    slot.innerHTML = `<div class="cluster">
      <a class="button" target="_blank" rel="noopener" href="https://bsky.app/intent/compose?text=${enc(`${title} ${url}`)}">Bluesky</a>
      <a class="button" target="_blank" rel="noopener" href="https://mastodonshare.com/?text=${enc(title)}&url=${enc(url)}">Mastodon</a>
      <a class="button" target="_blank" rel="noopener" href="https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}">LinkedIn</a>
      <a class="button" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${enc(title)}&url=${enc(url)}">X</a>
      <button type="button" data-variant="secondary" data-copy>Copy link</button></div>`;
    slot.querySelector('[data-copy]').addEventListener('click', () => navigator.clipboard?.writeText(url).then(() => this.say('Link copied.', 'success')));
  }
}

export function defineComments() {
  if (globalThis.customElements && !customElements.get('comments-board')) customElements.define('comments-board', CommentsBoard);
}
defineComments();
