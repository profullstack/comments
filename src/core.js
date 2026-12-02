/**
 * @profullstack/comments/core: the parts the browser and the server share.
 * Plain text only: no HTML or markdown is ever stored or rendered.
 */
export const LIMITS = { subject: 120, body: 4000, name: 60, depth: 8 };

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const clean = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);

/**
 * Validate a new post. A topic (no parentId) needs a subject; a reply inherits
 * "Re: <subject>" when it has none. Returns { ok, value } or { ok:false, error }.
 */
export function validatePost(input, { parent = null } = {}) {
  const body = clean(input?.body, LIMITS.body + 1);
  if (body.length < 2) return { ok: false, error: 'Write something first.' };
  if (body.length > LIMITS.body) return { ok: false, error: `Keep it under ${LIMITS.body} characters.` };
  let subject = clean(input?.subject, LIMITS.subject + 1).replace(/\n/g, ' ');
  if (subject.length > LIMITS.subject) return { ok: false, error: `Keep the subject under ${LIMITS.subject} characters.` };
  if (!parent && subject.length < 3) return { ok: false, error: 'A new topic needs a subject.' };
  if (parent && !subject) subject = /^re:/i.test(parent.subject) ? parent.subject : `Re: ${parent.subject}`.slice(0, LIMITS.subject);
  if (parent && (parent.depth ?? 0) >= LIMITS.depth) return { ok: false, error: 'This thread is nested deep enough; reply higher up.' };
  return { ok: true, value: { subject, body } };
}

/**
 * Turn a flat list [{ id, parentId, rootId, subject, body, author, createdAt }] into
 * topics with nested replies, newest topic activity first.
 */
export function buildThreads(posts) {
  const byId = new Map(posts.map((p) => [p.id, { ...p, replies: [] }]));
  const topics = [];
  for (const p of byId.values()) {
    if (p.parentId && byId.has(p.parentId)) byId.get(p.parentId).replies.push(p);
    else if (!p.parentId) topics.push(p);
  }
  const walk = (n, depth) => {
    n.depth = depth;
    n.replies.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    let count = 0;
    let last = n.createdAt;
    for (const r of n.replies) {
      const s = walk(r, depth + 1);
      count += 1 + s.count;
      if (String(s.last) > String(last)) last = s.last;
    }
    n.replyCount = count;
    n.lastAt = last;
    return { count, last };
  };
  for (const t of topics) walk(t, 0);
  return topics.sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)));
}

/** An RSS 2.0 feed of the newest posts for one page (syndication). */
export function rssFor({ title, link, description = '', posts, limit = 50 }) {
  const items = [...posts]
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, limit)
    .map((p) => `<item><title>${esc(p.subject)}</title><link>${esc(`${link}#post-${p.id}`)}</link><guid isPermaLink="false">${esc(`${link}#post-${p.id}`)}</guid><pubDate>${new Date(p.createdAt).toUTCString()}</pubDate><dc:creator>${esc(p.author)}</dc:creator><description>${esc(p.body.slice(0, 600))}</description></item>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>${esc(title)}</title><link>${esc(link)}</link><description>${esc(description)}</description>${items}</channel></rss>\n`;
}

/** "3 hours ago" style, deterministic for tests via `now`. */
export function ago(iso, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  for (const [n, u] of [[31536000, 'year'], [2592000, 'month'], [86400, 'day'], [3600, 'hour'], [60, 'minute']]) {
    if (s >= n) { const v = Math.floor(s / n); return `${v} ${u}${v === 1 ? '' : 's'} ago`; }
  }
  return 'just now';
}
