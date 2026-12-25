// Is anything wrong that somebody should look at? Public, because it says nothing about anyone. tools/watch.mjs reads it and raises the alarm.
import { cfg, sql } from "./config";
import { worries } from "./google";
import { flush } from "./metrics";
export const beat = () => sql`insert into meta (k, v) values ('tick', to_jsonb(now())) on conflict (k) do update set v = excluded.v`;
export async function health() {
  await flush(); const month = new Date().toISOString().slice(0, 7);
  const [r] = await sql`select (select calls from usage where month=${month}) calls, (select count(*)::int from jobs where run_after < now()) waiting, (select count(*)::int from jobs where tries >= 8) stuck,
    (select extract(epoch from now() - min(p.t)) / 60 from jobs j join posts p on p.id=j.post where j.kind='embed' and not p.embedded and j.tries < 8) oldest,
    (select coalesce(sum(n), 0)::int from metrics where name='broken' and hour > now() - interval '2 hours') broken, (select coalesce(sum(n), 0)::int from metrics where name='spam filter' and label like 'off%' and hour > now() - interval '6 hours') unscreened,
    (select extract(epoch from now() - (v #>> '{}')::timestamptz) / 3600 from meta where k='tick') since_tick, (select sum(sum) / sum(n) from metrics where name='spam filter' and label='used' and hour = (select max(hour) from metrics where name='spam filter' and label='used')) left_, (select pg_database_size(current_database()) / 1048576.0) mb`;
  const calls = Number(r!.calls ?? 0), share = calls / cfg.callsPerMonth, day = new Date(), gone = (day.getUTCDate() - 1 + day.getUTCHours() / 24) / 30, problems: string[] = [];
  if (share >= 0.5 && share > gone) problems.push(`${Math.round(share * 100)}% of the month's hosting allowance is used. Search closes at 70% and the forum at 100%`);
  if (r!.broken >= 3) problems.push(`${r!.broken} requests broke on our side in the last two hours`);
  if (Number(r!.oldest ?? 0) > 60) problems.push(`posts have waited ${Math.round(Number(r!.oldest))} minutes to be compared`); if (r!.stuck) problems.push(`${r!.stuck} background jobs gave up`);
  if (r!.unscreened) problems.push(`${r!.unscreened} posts went up without the spam filter, because its quota or key ran out`);
  if (r!.since_tick !== null && Number(r!.since_tick) > 26) problems.push(`the daily job last ran ${Math.round(Number(r!.since_tick))} hours ago`);
  if (Number(r!.mb) > 400) problems.push(`the database holds ${Math.round(Number(r!.mb))} MB, and the free plan stops at 500`);
  problems.push(...(await worries()));
  return { ok: !problems.length, problems, calls, allowed: cfg.callsPerMonth, waiting: r!.waiting, broken: r!.broken, spam_checks_left: cfg.oopspam.key ? (r!.left_ === null ? null : Math.round(Number(r!.left_))) : "no filter", hours_since_daily_job: r!.since_tick === null ? null : Math.round(Number(r!.since_tick)), database_mb: Math.round(Number(r!.mb)) };
}
