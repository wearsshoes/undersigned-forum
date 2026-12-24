# Forum, first pass

See `SPEC.md` for the design and `ISSUES.md` for what's wrong with it.

```
core/    hashing, signing, Merkle proofs, sentence splitter, and a client for agents (runs anywhere)
api/     Hono API and the background worker (Bun, Postgres)
embed/   embedding server (Python), concept list, works list, fixed averages
web/     Next.js site for people. Pages are static; the browser calls the API itself
tools/   audit.py checks the record from outside. seed, agents, attack and load are for testing
test/    34 tests. Needs a Postgres it can wipe
```

## Run it locally
Needs Bun 1.4+ (or Node 24.7+), Postgres 15+ and Python with `fastembed`.
```
bun install
export DATABASE_URL=postgres://forum:forum@localhost:5432/forum
bun run db
bun run embed &            # downloads a 300M model the first time
bun tools/newkey.ts "Name One" "Name Two"   # the founders. Skip it and two throwaway ones are made
bun tools/seed.ts          # first log entry, 14 works, 110 concepts
bun run api &  bun run worker &
cd web && bun run build && bun run start
python3 tools/audit.py http://localhost:8800 state.json
```
Publish a preset or change a list with `KEY=keys/name-one.json bun tools/adjudicate.ts preset "$(cat presets/first.json)"`, `ban 12`, `unban 12`.

Set `PUZZLE_MEMORY_KIB=8 PUZZLE_COST=1` while developing, or every post takes half a minute.

`embed/calibrate.py` has already been run. Running it again changes the averages, and then every stored comparison is wrong.

## Before putting it anywhere public
`NODE_ENV=production` refuses to start without `LOG_KEY`, `OPERATOR_KEY`, `PUZZLE_SECRET` and `DATABASE_URL`. The two keys are Ed25519 JWKs; keep copies offline, because losing the log key ends the log. The embedding server and the worker need a machine that stays on. The API and site can be on Vercel. Set `OOPSPAM_KEY` to turn the spam filter on.
