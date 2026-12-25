/** Reports about posts. Private, and never in the log. On its own as well, because reports.ts makes it when the daily job hasn't yet. */
export const REPORTS = `create table if not exists reports (id text primary key, t timestamptz not null default now(), kind text not null, post bigint, body text not null, seen timestamptz, closed timestamptz, note text);
alter table reports enable row level security;`;
/** Every public post's words, for searching. Derived, and deleted with the post. On its own as well, because seek.ts makes it when the daily job hasn't yet. */
export const WORDS = `create table if not exists words (post bigint primary key, tsv tsvector not null);
create index if not exists words_tsv on words using gin (tsv);
alter table words enable row level security;`;
/** Curators were called adjudicators until December 2026, and so was their table. Code that says "curators" can't work beside the old name, so the server runs this before its first answer instead of waiting for the daily job. Safe to run again. Take it out after the wipe. */
export const RENAMED = `do $$ begin
  if to_regclass('public.curators') is null and to_regclass('public.adjudicators') is not null then
    perform pg_advisory_xact_lock(4713); if to_regclass('public.curators') is null then alter table public.adjudicators rename to curators; end if;
  end if;
end $$;`;
/** Safe to run again. */
export const schema = `
${RENAMED}
-- Permanent: log, nodes, receipts, checkpoints. Everything else is deletable or can be rebuilt.
create table if not exists log (
  id bigint primary key, t text not null, kind text not null,
  entry text not null,                 -- canonical JSON, exactly what was hashed
  leaf bytea not null);
create table if not exists nodes (tree smallint, lvl smallint, idx bigint, h bytea not null, primary key (tree, lvl, idx));
create table if not exists receipts (
  n bigserial primary key, leaf bytea unique not null, post bigint not null, key text,
  idx bigint unique, day date not null default current_date);  -- idx: place in the receipts tree, given by the worker
create index if not exists receipts_pending on receipts (n) where idx is null;
create index if not exists receipts_post on receipts (post);
create index if not exists receipts_key on receipts (key, post) where key is not null;
create table if not exists checkpoints (
  size bigint, root text not null, rsize bigint, rroot text not null, t text not null, sig text not null, primary key (size, rsize));

-- Deletable: the text store
create table if not exists bodies (
  id bigint primary key references log, salt bytea not null, body text not null,
  state text not null default 'public' check (state in ('public','hidden','sealed')), destroy_after timestamptz);

-- Derived: can be thrown away and rebuilt from the log and the text store
create table if not exists keys (key text primary key, first_t timestamptz not null default now(), posts int not null default 0, owner text);
create table if not exists posts (
  id bigint primary key references log, key text not null, t timestamptz not null default now(), hash text not null,
  parent bigint, ps int, continues bigint, thread bigint not null, replaces bigint, seal text,
  ends int[] not null,                 -- sentence end offsets, fixed at posting
  state text not null default 'public', spam real, spam_by text, embedded boolean not null default false,
  bits bit(768), replies int not null default 0, cited int not null default 0,
  redaction bigint,                    -- log entry that removed it
  r real not null default random());   -- breaks ties, and gives a random order an index can serve
alter table posts add column if not exists splitter text not null default 's1'; -- which rules cut its sentences: s1 plain text, s2 Markdown, s3 Markdown in more languages
alter table posts add column if not exists pen text;                       -- hash of the pen name it was signed with, if any. The name itself is in names
create index if not exists posts_key on posts (key, id desc);
create index if not exists posts_hash on posts (hash);
create index if not exists posts_cited on posts (cited desc, r, id);
create index if not exists posts_r on posts (r, id);
create index if not exists posts_parent on posts (parent);
create index if not exists posts_continues on posts (continues);
create index if not exists posts_thread on posts (thread);
create index if not exists posts_replaces on posts (replaces) where replaces is not null;
create table if not exists edges (
  src bigint not null, dst bigint, work text, kind text not null check (kind in ('reply','cite','continues','replaces','concedes')),
  s int, quote text, hits jsonb,       -- hits: [[src sentence, dst sentence, distance], ...]
  unique nulls not distinct (src, dst, work, kind, s));
create index if not exists edges_dst on edges (dst, kind);
create index if not exists edges_work on edges (work) where work is not null;
create index if not exists edges_work_id on edges (split_part(work, ':', 2)) where work is not null; -- all of a book's chapters at once
create table if not exists sents (post bigint not null, n int not null, bits bit(768) not null, primary key (post, n));
create table if not exists concepts (
  id bigint primary key, name text not null, def text not null, bits bit(768) not null,
  cut_s int not null, cut_p int not null, examples jsonb, link jsonb, t timestamptz not null default now());
create table if not exists tags (concept bigint not null, post bigint not null, n int not null, d int not null, late boolean not null default false,
  primary key (concept, post, n));     -- n = 0 is the whole post
create index if not exists tags_post on tags (post);
create table if not exists reacts (
  id bigserial primary key, post bigint not null, react text not null, s int, leaf bytea unique, key text, log bigint,  -- key and log are set only for signed reacts from keys that have posted. The rest just open the replies, and expire
  t timestamptz not null default now(),
  unique (key, post));
create index if not exists reacts_loose on reacts (t) where log is null;
create index if not exists reacts_post on reacts (post);
create table if not exists seen (post bigint not null, viewed bigint not null, leaf bytea not null, primary key (post, viewed));
create table if not exists works (id text primary key, title text not null, author text, year int); -- looked up, for display only
create table if not exists claims (post bigint primary key, key text not null, log bigint);

-- Deletable: names, by the log entry they came in, which is a post (its pen name) or a username
create table if not exists names (id bigint primary key references log, name text not null, salt bytea not null);
create index if not exists names_name on names (lower(name), id desc);
-- Derived from the log and the names: whose username is whose. A row is never deleted, so a name is never given out twice. One that was taken away keeps only a mark that nobody else can read
create table if not exists usernames (fold text primary key, name text, key text not null, log bigint not null, t timestamptz not null, current boolean not null, own boolean not null); -- own: the key took it itself, so it wasn't given by a founder
create unique index if not exists usernames_key on usernames (key) where current;
create table if not exists links (main text not null, alias text not null, log bigint not null, primary key (main, alias));
create index if not exists links_alias on links (alias);
create table if not exists releases (fold text primary key, key text not null, log bigint not null); -- reserved names a founder has let somebody have

create table if not exists spent (id text primary key, expires timestamptz not null);
create table if not exists usage (month text primary key, calls int not null);
create index if not exists posts_t on posts (t);
create index if not exists posts_sealed on posts (id) where seal is not null;
create table if not exists jobs (id bigserial primary key, kind text not null, post bigint, tries int not null default 0, run_after timestamptz not null default now(), err text);
create index if not exists jobs_due on jobs (run_after, id);
-- For tuning, not for the record: counts by the hour, and the settings in force
create table if not exists metrics (hour timestamptz not null, name text not null, label text not null default '', n bigint not null, sum double precision not null default 0, primary key (hour, name, label));
create table if not exists settings (t timestamptz primary key default now(), v text not null);
create table if not exists meta (k text primary key, v jsonb not null);

-- Posts the spam filter turned away: a count per day, no text. Each finished day goes in the log.
create table if not exists refusals (day date not null default (now() at time zone 'utc')::date, by text not null, n int not null default 0, log bigint, primary key (day, by));

-- What Google said about each page we let it list, asked daily, and the totals for posts. For the people running the forum. See google.ts
create table if not exists google (path text primary key, post bigint, fate text not null, said text not null, read timestamptz, t timestamptz not null default now());
create table if not exists google_days (day date primary key, kept int not null, refused int not null, waiting int not null, other int not null);

-- Curators: signed log entries, kept here for speed. A preset is rules as data; nothing about any curator is in the code.
alter table edges add column if not exists matched boolean;   -- does any sentence of src match any of dst? null until compared
create table if not exists curators (key text primary key, name text unique not null, founder boolean not null default false, log bigint not null, last bigint not null, preset jsonb, preset_log bigint);
create table if not exists list_items (owner text not null, list text not null, post bigint not null, log bigint not null, primary key (owner, list, post));
create index if not exists list_items_post on list_items (post);
create index if not exists log_removals on log (id) where kind in ('redact','restore');
create index if not exists log_names on log (id) where kind in ('unname','reserved');
create index if not exists reacts_counted on reacts (post) where log is not null;

-- Where each post sits in its conversation. Derived, and kept by triggers, so code from before or after this table can write posts alike. setup.ts places what's missing.
-- A thread's parts and an author's revisions share one place: the first part of the first version is its "node", and replies to any of them hang from it.
create table if not exists places (
  post bigint primary key, root bigint not null, node bigint not null,
  up bigint,                           -- the node it answers. Set on nodes only, like everything below. It's always an older post, so nothing can loop
  face boolean not null,               -- can its words stand for the node? Yes for the first part and its revisions
  live boolean not null default false, -- is anything there not removed?
  kids int not null default 0, cited int not null default 0,
  n int not null default 0, last bigint, -- on roots: live nodes in the conversation, and the newest of them, null once nothing is left
  r real not null default random());
create index if not exists places_root on places (root, post desc) where live;
create index if not exists places_node on places (node, post desc);
create index if not exists places_up on places (up, post desc) where up is not null;
create index if not exists places_active on places (last desc) where last is not null;
create index if not exists places_new on places (post desc) where last is not null;
create index if not exists places_cited on places (cited desc, r, post) where last is not null;
create index if not exists places_r on places (r, post) where last is not null;
create or replace function settle(x bigint) returns void language plpgsql as $f$ declare h places; yes boolean; begin -- after a post arrives, goes or comes back
  select * into h from places where post = x; if not found then return; end if;
  yes := exists (select 1 from places a join posts p on p.id = a.post and p.state = 'public' where a.node = x); if yes = h.live then return; end if;
  update places set live = yes where post = x;
  if h.up is not null then update places set kids = kids + case when yes then 1 else -1 end where post = h.up; end if;
  update places set n = n + case when yes then 1 else -1 end, last = (select max(post) from places where root = h.root and live) where post = h.root;
end $f$;
create or replace function recite(x bigint) returns void language sql as $f$ -- keys citing any version or part, each once
  update places h set cited = (select count(distinct q.key) from places a join edges e on e.dst = a.post and e.kind = 'cite' join posts q on q.id = e.src and q.state = 'public' where a.node = h.post and q.key <> (select key from posts where id = h.post))
    where h.post = (select node from places where post = x) $f$;
create or replace function place(p posts, tally boolean) returns void language plpgsql as $f$ declare a places; w places; begin
  select * into a from places where post = p.parent; select * into w from places where post = coalesce(p.continues, p.replaces);
  if p.continues is not null or (p.replaces is not null and (p.parent is null or a.root = w.root)) then -- a revision that answers something in another conversation is a reply there instead
    if w.post is null then return; end if; insert into places (post, root, node, face) values (p.id, w.root, w.node, p.continues is null and w.face) on conflict do nothing; if tally then perform settle(w.node); end if;
  elsif p.parent is not null and a.post is null then return;
  else insert into places (post, root, node, up, face) values (p.id, coalesce(a.root, p.id), p.id, a.node, true) on conflict do nothing; if tally then perform settle(p.id); end if; end if;
end $f$;
create or replace function place_all() returns void language plpgsql as $f$ declare p posts; begin -- the same, for every post that has no place yet, and all the counts at once
  perform set_config('enable_seqscan', 'off', true); -- plans are made while the table is empty and kept as it fills
  for p in select * from posts q where not exists (select 1 from places where post = q.id) order by id loop perform place(p, false); end loop;
  perform set_config('enable_seqscan', 'on', true); analyze places;
  with l as (select distinct a.node from places a join posts q on q.id = a.post and q.state = 'public'), k as (select up, count(*) c from places join l on l.node = post where up is not null group by up),
    t as (select root, count(*) c, max(post) m from places join l on l.node = post group by root),
    c as (select a.node, count(distinct q.key) c from edges e join places a on a.post = e.dst join posts h on h.id = a.node join posts q on q.id = e.src and q.state = 'public' where e.kind = 'cite' and q.key <> h.key group by 1),
    x as (select a.post, l.node is not null live, coalesce(k.c, 0) kids, coalesce(t.c, 0) n, t.m last, coalesce(c.c, 0) cited from places a left join l on l.node = a.post left join k on k.up = a.post left join t on t.root = a.post left join c on c.node = a.post where a.node = a.post)
  update places h set live = x.live, kids = x.kids, n = x.n, last = x.last, cited = x.cited from x where x.post = h.post and (h.live, h.kids, h.n, h.last, h.cited) is distinct from (x.live, x.kids, x.n, x.last, x.cited);
end $f$;
create or replace function posts_moved() returns trigger language plpgsql as $f$ begin
  if tg_op = 'INSERT' then perform place(new, true); return null; end if;
  if new.state <> old.state then perform settle((select node from places where post = new.id)); end if; if new.cited <> old.cited then perform recite(new.id); end if; return null;
end $f$;
create or replace trigger posts_placed after insert on posts for each row execute function posts_moved();
create or replace trigger posts_changed after update of state, cited on posts for each row when (old.state <> new.state or old.cited <> new.cited) execute function posts_moved();

${REPORTS}

${WORDS}

-- Supabase serves every table to anyone with its public key unless row security is on. With it on and no policies, only this server gets in.
do $$ declare t text; begin for t in select tablename from pg_tables where schemaname = 'public' and tableowner = current_user loop execute format('alter table public.%I enable row level security', t); end loop; end $$;
`;
