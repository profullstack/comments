# @profullstack/comments

WWWThreads-style posts and replies for any page, including static ones: a topic list
(subject, started by, replies, last post), a topic view with the whole nested reply tree,
Reply on any post, New topic and Share. Reading is open to everyone; **posting, replying and
sharing need "Sign in with CoinPay"**. Plain text only. Styled by
[@profullstack/css](https://www.npmjs.com/package/@profullstack/css), so any `data-look` applies.

```html
<comments-board dn="alt.atheism" api="https://moshcoding.com" feed></comments-board>
<script type="module" src="https://unpkg.com/@profullstack/comments/src/index.js"></script>
```

`item="<url>|faq:2"` gives one thing on the page its own thread (replies inherit it); `compact` shows "Comments (N)" that expands in place; `subject` is the default subject so compact threads never ask for one. `feed` shows an RSS link: every page's posts are a feed for syndication. `share` adds a Share button (also behind CoinPay sign-in; counted once per identity).

## Server contract

The board talks to `api`:

- `GET /comments/auth?origin=<page origin>`: a popup that signs in with CoinPay (OAuth) and
  hands the page a scoped, short-lived token with `postMessage({ type: 'pf-comments-token', token, name, exp })`,
  only to allowed origins.
- `GET /api/comments?dn=` -> `{ posts: [{ id, parentId, rootId, subject, body, author, createdAt }], shares }`
- `POST /api/comments` (Bearer token) `{ dn, parentId, subject, body }` -> `{ post }`
- `POST /api/comments/share` (Bearer token) `{ dn, url }`
- `GET /api/comments/feed?dn=` -> RSS 2.0

moshcoding.com implements it. `@profullstack/comments/core` has the shared pieces for a server:
`validatePost`, `buildThreads`, `rssFor`, `esc`, `LIMITS`.

MIT
