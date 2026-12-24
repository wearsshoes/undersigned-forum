/** Safe to run again. */
export const schema = `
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
alter table posts add column if not exists splitter text not null default 's1'; -- which rules cut its sentences: s1 plain text, s2 Markdown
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

-- Adjudicators: signed log entries, kept here for speed. A preset is rules as data; nothing about any adjudicator is in the code.
alter table edges add column if not exists matched boolean;   -- does any sentence of src match any of dst? null until compared
create table if not exists adjudicators (key text primary key, name text unique not null, founder boolean not null default false, log bigint not null, last bigint not null, preset jsonb, preset_log bigint);
create table if not exists list_items (owner text not null, list text not null, post bigint not null, log bigint not null, primary key (owner, list, post));
create index if not exists log_removals on log (id) where kind in ('redact','restore');
create index if not exists reacts_counted on reacts (post) where log is not null;

-- Supabase serves every table to anyone with its public key unless row security is on. With it on and no policies, only this server gets in.
do $$ declare t text; begin for t in select tablename from pg_tables where schemaname = 'public' and tableowner = current_user loop execute format('alter table public.%I enable row level security', t); end loop; end $$;
`;
