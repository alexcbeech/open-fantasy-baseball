import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { isDatabaseConfigured, query } from "@/lib/db/client";
import { calculateFantasyPoints } from "@/lib/fantasy/scoring";

const slots = { OF: 12, IF: 14, UTIL: 6, SP: 12, RP: 8 };
type Role = keyof typeof slots;
type Line = Record<string, number>;
export type CampaignRow = {
  start_day: string;
  end_day: string;
  mlb_id: number;
  full_name: string;
  club: string;
  uniform: string | null;
  positions: string[];
  role: Role;
  games: { day: number; stats: Line }[];
};

// Only closed Monday-Sunday weeks covered by a successful stats sync.
// Require consecutive weeks, including the shorter All-Star week. Skip
// gaps and never stitch together the end of one season and the next.
const campaignSql = `
with sync as (
  select status, (finished_at at time zone 'America/New_York')::date as cutoff
  from ingestion_run where source = 'mlb-stats-api' and job_type = 'player-stats'
  order by started_at desc limit 1
), weeks as (
  select date_trunc('week', stat_date)::date as monday
  from player_stat_line, sync
  where split = 'game' and source = 'mlb-stats-api' and game_pk is not null
    and status = 'succeeded' and stat_date >= cutoff - 730
    and stat_date < date_trunc('week', cutoff)::date
  group by 1 having count(distinct game_pk) >= 40
), ends as (
  select monday + 6 as last_day from weeks w
  where (select count(*) from weeks x where x.monday between w.monday - 49 and w.monday) = 8
  order by monday desc limit 1
), periods as (
  select last_day - 55 - i*56 as first_day, last_day - i*56 as last_day
  from ends cross join generate_series(0,2) as i
  where (select count(*) from weeks where monday between last_day - 55 - i*56 and last_day - i*56) = 8
), eligible as (
  select player_id, array_agg(distinct position::text order by position::text) as positions
  from player_position_eligibility where valid_to is null
    and position in ('OF','SS','1B','2B','3B','C','UTIL','SP','RP')
  group by player_id
), usage as (
  select first_day, last_day, l.player_id,
    count(*) filter (where stats ? 'AB') as batting,
    count(*) filter (where stats ? 'O') as pitching,
    count(*) filter (where stats->>'GS' = '1') as starts
  from periods join player_stat_line l on l.stat_date between first_day and last_day
  where split = 'game' and source = 'mlb-stats-api' and game_pk is not null
  group by first_day, last_day, l.player_id
), roles as (
  select u.*, e.positions, p.mlb_player_id as mlb_id, p.full_name, p.jersey_number as uniform,
    mt.abbreviation as club,
    case when batting >= pitching and batting > 0 then
      case when 'OF' = any(positions) then 'OF'
           when positions && array['1B','2B','3B','SS'] then 'IF'
           when positions && array['C','UTIL'] then 'UTIL' end
    when starts >= 3 and 'SP'=any(positions) then 'SP'
    when pitching > 0 and 'RP'=any(positions) then 'RP' end as role
  from usage u join eligible e using (player_id)
  join player p on p.id=u.player_id join mlb_team mt on mt.id=p.current_mlb_team_id
  where p.mlb_player_id is not null
), ranked as (
  select *, row_number() over (partition by first_day,role order by
    case role when 'SP' then starts when 'RP' then pitching else batting end desc, mlb_id) as ranking
  from roles where role is not null
)
select first_day::text as start_day, last_day::text as end_day, mlb_id, full_name, club,
       uniform, positions, role, logs.games
from ranked r cross join lateral (
  select jsonb_agg(jsonb_build_object('day',l.stat_date-first_day,'stats',l.stats)
    order by l.stat_date, l.game_pk) as games
  from player_stat_line l where l.player_id=r.player_id and l.split='game'
    and l.stat_date between first_day and last_day and l.source='mlb-stats-api' and game_pk is not null
    and l.stats ? (case when role in ('SP','RP') then 'O' else 'AB' end)
) logs
where ranking <= ($1::jsonb->>role)::int
order by first_day desc, mlb_id`;

const pitchingKeys = ["W", "SV", "K", "ER", "O", "P_BB", "P_H", "P_HBP"];
const battingKeys = ["1B", "2B", "3B", "HR", "R", "RBI", "BB", "SB", "HBP"];

function card(row: CampaignRow) {
  const pitcher = row.role === "SP" || row.role === "RP";
  const keys = pitcher ? pitchingKeys : battingKeys;
  const lines = Array.from({ length: 56 }, (): Line => ({}));
  for (const game of row.games) {
    const line = lines[game.day];
    line.G = (line.G ?? 0) + 1;
    for (const key of keys) {
      const value = Number(game.stats[key] ?? 0);
      if (value) line[key] = (line[key] ?? 0) + value;
    }
  }
  const sum = (key: string) => lines.reduce((total, line) => total + (line[key] ?? 0), 0);
  const style = pitcher
    ? sum("K") * 3 >= sum("O") ? "heat" : "control"
    : sum("SB") >= 4 && sum("SB") >= sum("HR") ? "speed" : sum("HR") >= 6 ? "power" : "contact";
  const positions = pitcher ? [row.role] : row.positions.filter((pos) => !["SP", "RP"].includes(pos));
  return {
    id: String(row.mlb_id), label: row.full_name, club: row.club, number: row.uniform || "–",
    pos: positions[0], positions, style, tier: 1, lines,
  };
}

export function buildCampaigns(rows: CampaignRow[]) {
  const groups = new Map<string, CampaignRow[]>();
  for (const row of rows) {
    const group = groups.get(row.start_day) ?? [];
    group.push(row);
    groups.set(row.start_day, group);
  }
  const campaigns = [];
  for (const group of groups.values()) {
    if (new Set(group.map((r) => r.mlb_id)).size !== 52 ||
        Object.entries(slots).some(([role, n]) => group.filter((r) => r.role === role).length !== n)) continue;
    const cards = group.map(card).sort((a, b) => Number(a.id) - Number(b.id));
    // Price within each role so every position has affordable options.
    for (const role of Object.keys(slots)) {
      const ids = new Set(group.filter((r) => r.role === role).map((r) => String(r.mlb_id)));
      const ranked = cards.filter((p) => ids.has(p.id)).map((p) => ({
        p, points: p.lines.reduce((sum, line) => sum + calculateFantasyPoints(line), 0),
      })).sort((a, b) => b.points - a.points);
      ranked.forEach(({ p }, index) => {
        const percentile = index / ranked.length;
        p.tier = percentile < .07 ? 5 : percentile < .22 ? 4 : percentile < .42 ? 3 : percentile < .68 ? 2 : 1;
      });
    }
    const data = { start: group[0].start_day, end: group[0].end_day, cards };
    const revision = createHash("sha256").update(JSON.stringify(data)).digest("hex");
    campaigns.push({ revision, ...data });
  }
  return { schema: 1, campaigns };
}

export const loadCampaigns = unstable_cache(async () => {
  if (!isDatabaseConfigured()) return buildCampaigns([]);
  const result = await query<CampaignRow>(campaignSql, [JSON.stringify(slots)]);
  return buildCampaigns(result.rows);
}, ["diamond-campaigns-v1"], { revalidate: 900 });
