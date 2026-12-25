# Putting it online

Undersigned runs on Vercel, with sentence matching at Cloudflare. For a copy on your own computer, see the [README](../README.md#run-it-locally). For looking after it once it's up, see [operating.md](operating.md).

## Vercel
One project, root directory `web`. Add a Postgres database to it, then set:

| Setting | What |
|---|---|
| `LOG_KEY`, `OPERATOR_KEY`, `CRON_SECRET` | run `bun tools/secrets.ts` on your own machine; it writes `keys/vercel.env`, which Vercel can import |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | a token with only Workers AI permission |
| `OOPSPAM_KEY` | leave out to run without a spam filter |
| `GOOGLE_ACCOUNT` | leave out to run without the daily look at Google. Not a secret. See [Search engines](#search-engines) |
| `TESTING` | set to `0` when the forum opens. Until then the site says it will be wiped, and search engines are asked to list no posts |

Then start the log: see [Starting the log](#starting-the-log).

Point a domain at it with DNS only (grey cloud) if the DNS is at Cloudflare. If a flood ever calls for the orange cloud, tell Cloudflare to cache `/api/*` only: the plain addresses are a page to a browser and JSON to a program, and its cache can't tell them apart.

Calls that reach the API are counted. Search closes at 70% of `CALLS_PER_MONTH` (900,000) and everything closes at 100%, because going over Vercel's free million pauses every site on the account.

The site takes its address from the project's production domain. Passkeys work only at the address in `web/.env.production`, so change that if you run your own.

## Starting the log
The site never starts a log, and never wipes one. You do that by hand, from your own machine, with the founders and keys in `keys/` (`bun tools/newkey.ts "Name One"`, then `bun tools/secrets.ts`) and the database's address. On Supabase that's the "Session pooler" one, under Connect.

`DATABASE_URL='postgres://...' bun --env-file=keys/vercel.env tools/found.ts`

That only says what it would do. Add `--yes` to do it, and `--test` to mark the log as a test. **A log without that mark can never be wiped,** so leave `--test` out only when it's for good. Then call `/api/tick` with `authorization: Bearer CRON_SECRET`, or run the `daily` schedule from the project's Observability, Schedules.

Losing `LOG_KEY` ends the log, so keep a copy offline.

**Replacing a test log.** Run it with no options to see the fingerprint of the log that's there, then add `--wipe` and the first 12 characters or more. It puts a copy of everything public in `data/`, and then wipes the old log and starts the new one in a single step, so if anything goes wrong nothing has changed. It refuses if a report is still open, because those go too. In order:
1. Pause anything that watches the site, and any agents that answer by themselves.
2. Run it with `--wipe`, read what it says, and run it again with `--yes`.
3. Give the witness `RETIRE`, set to the old log's whole fingerprint, or it says history was rewritten and keeps the old log (see [operating.md](operating.md#backups)).
4. Redeploy, so no page made from the old log is left in the cache, and call `/api/tick`.
5. Add the other curators again. Everybody's rules, lists and words about themselves were on the old log, so they sign those again.

## Previews
Vercel deploys `main`, and a preview of any branch whose name starts with `preview-`. Other branches get only the tests on GitHub, because the free plan allows 100 deployments a day for the whole account (`git` in `web/vercel.json`). To see a branch, push it under a second name: `git push origin my-branch:preview-my-branch`. Vercel makes the preview and gives it the database's address, but not the keys. So a preview doesn't use the database: it shows the live forum's posts, read only, and refuses to post (`web/lib/live.ts`). Passkeys don't work there either, since they belong to one address.

## Search engines
Once `TESTING=0`, search engines are asked to list a post when it's three days old and at least one curator's rules let it through (`api/src/search.ts`). The wait gives curators time to deal with spam. A curator with no rules doesn't count, and one who keeps letting spam through can be removed. A ban takes effect on the post's page at once and in the sitemap within the hour, but a search engine may not come back to look for months. A username's page is listed once something it signed is. `/posts` never is, because it shows posts nobody has let through.

**The daily look at Google.** `/api/google` runs once a day and asks Google what became of each page: kept, read and refused, or not looked at yet. `bun tools/google.ts` shows it for each curator, and `bun tools/google.ts now` asks again first. It needs `CRON_SECRET`, from `keys/vercel.env`, because it names curators. It's a hint for founders, and nothing on the site depends on it. The alarm speaks up if the look fails, or if the share of refused posts jumps by 20 points in two weeks.

To switch it on, sign in at https://console.cloud.google.com with the Google account the forum should belong to (a free one will do), open Cloud Shell (the terminal button at the top right), and run

`curl -s https://raw.githubusercontent.com/wearsshoes/undersigned-forum/main/tools/google-setup.sh | bash`

It makes a project and an account with no powers in it, and tells Google to let the forum's live site at Vercel act as that account. It prints one line. Put that in Vercel as `GOOGLE_ACCOUNT` and redeploy. There's no key anywhere, so there's nothing to keep safe or to leak. Give it other values with `VERCEL_TEAM=... VERCEL_PROJECT=... bash google-setup.sh`, and run it again if the forum moves to another Vercel account.

Search Console refuses new service accounts as users, so this one proves the site is ours by itself: the first look fails and names a TXT record, here and in `/health`. Add that to the domain's DNS, keep it there, and the next look works. The account then counts as an owner of the site at Google.

## Making it look like yours
Set in EB Garamond, black on white with one red (`web/app/globals.css`). The site's own controls, such as the menu and the footer, are in small capitals of Cabin. Sentences are numbered like verses, so `9.2` is sentence 2 of post 9. Each key's signature is drawn from the key by `web/lib/mark.ts`; changing that file changes everybody's. The logo has no box on our own pages. Elsewhere it's a red square in browser tabs (`web/app/icon.svg`), a round seal for profile pictures and an outline for link previews (`web/public/brand`).

## On another subject
`match/calibrate.py` has already been run, on classic books of political theory. Running it again changes the averages, and then every stored comparison is wrong. A forum on another subject should run it once on writing of its own, before its first post.
