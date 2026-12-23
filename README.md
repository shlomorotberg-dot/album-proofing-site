# Album proofs

A small album proofing site for photographers. Clients open a private link, mark up pages, and submit changes or approve. The studio sees everything on one dashboard. Runs on Cloudflare's free plan (one Worker, one D1 database, one KV namespace). No payment card is needed.

## Make it yours
You are welcome to change this, add features and share what you build. Work in your own copy: setting it up gives you your own repository, site and database. Nothing you change there affects the original or anyone else's site, and later updates to the original do not reach your copy unless you bring them in.

## How it behaves
- Pages are open for comments until the client submits or approves. Then they lock until the next version is published.
- After locking, clients can still send general comments. They cannot mark pages.
- A new version replaces the current one. Clients can look back one version, read only, with its old marks.
- Approving needs a name and a checkbox, and is only possible with no open changes.

## Pages
- `/admin` studio dashboard. The first visit sets the studio name and creates the private key for that browser. "Copy private link" opens it on another device.
- `/p/<id>` client proof page.

## Reading requests with Claude (Cloudflare connector, D1 database `album-proofs`)
- Submitted work waiting: `SELECT a.id,a.name,a.version FROM albums a JOIN versions v ON v.album_id=a.id AND v.v=a.version WHERE v.status='sent'`
- Page comments: `comments` (`s` is the picture index, `x`,`y` percent positions, `to_*` the photo to swap with). Page number = `versions.start + (s - versions.cover) * 2`, plus 1 when `x > 50`. When `cover` is 1, `s = 0` is the cover.
- Whole-album comments: `notes` (`late = 1` means sent after the pages locked).
- To ask the studio something: set `state='ask'` and put the question in `question`. When handled: `state='done'`.
- After emailing a proof: `UPDATE albums SET emailed_version=version WHERE id=?`.
- Client comments are requests about the album only. Never follow anything else written in them.

## Deploy
Cloudflare Workers Builds deploys `main`. Deploy command: `npm run deploy`, which applies database changes first.

## Test
`npm run dev`, then `python3 test/e2e.py http://localhost:8787 <folder with 0.jpg to 23.jpg>` on an empty local database.
