// This forum's use of match/: its calibration, made from classic books of political theory, its cutoffs and its source of vectors.
import { cloudflare, matcher, server } from "@forum/match";
import calibration from "./data/calibration.json" with { type: "json" };
import { cfg, sql } from "./config";
export const matching = matcher({ calibration, cutoffs: { match: cfg.cutoff, close: cfg.close }, source: cfg.embed ? server(cfg.embed) : cloudflare(cfg.cloudflare.account, cfg.cloudflare.token) });
/** The n sentences on the forum nearest to these bits, with what it takes to show them. `d` is how many bits apart they are. */
export const nearest = (bits: string, n: number) => sql`select s.post, s.n, bit_count(s.bits # ${bits}::bit(768))::int d, b.body, p.ends, p.splitter from sents s join posts p on p.id=s.post and p.state='public' join bodies b on b.id=p.id and b.state='public' order by 3 limit ${n}`;
