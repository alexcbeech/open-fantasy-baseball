import { z } from "zod";
import { calculateFantasyPoints, statsForRosterSlot, yahooPointsWeights } from "../fantasy/scoring";

const items = {
  "track-spikes": { HR: -3, SB: 3 },
  "heavy-lumber": { HR: 5, "1B": -1.5 },
  flamethrower: { K: 1, P_BB: -1 },
};
const traits = { speed: "SB", power: "HR" } as const;
const player = z.strictObject({
  id: z.int().positive(),
  slot: z.enum(["C", "1B", "2B", "3B", "SS", "OF", "UTIL", "SP", "RP", "P"]),
  stars: z.int().min(1).max(3).default(1),
  items: z.array(z.enum(["track-spikes", "heavy-lumber", "flamethrower"])).max(2).default([]),
  trait: z.enum(["speed", "power"]).optional(),
});
const team = z.strictObject({
  name: z.string().trim().min(1),
  lineup: z.array(player).min(1),
}).refine(t => new Set(t.lineup.map(p => p.id)).size === t.lineup.length, "Duplicate player in lineup");

export const scenario = z.strictObject({
  monday: z.iso.date().refine(date => new Date(date).getUTCDay() === 1, "Start on a Monday"),
  weeks: z.int().min(1).max(52),
  teams: z.array(team).length(8),
}).refine(s => new Set(s.teams.map(t => t.name)).size === 8, "Team names must be distinct");

export type Scenario = z.output<typeof scenario>;
export const logs = z.array(z.strictObject({
  id: z.int().positive(),
  date: z.iso.date(),
  gamePk: z.int().positive(),
  side: z.enum(["hitting", "pitching"]),
  stats: z.record(z.string(), z.number()),
}));
type Game = z.output<typeof logs>[number];

export function day(start: string, offset: number) {
  const date = new Date(start);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

// Rotate seven teams around a fixed eighth. Shift the first round each week
// so a pair doesn't always meet on the same MLB off-day.
function pairs(round: number) {
  const ring = Array.from({ length: 7 }, (_, i) => (round + i) % 7);
  return [[7, ring[0]], [ring[1], ring[6]], [ring[2], ring[5]], [ring[3], ring[4]]];
}

function prepare({ lineup }: Scenario["teams"][number]) {
  return lineup.map(p => {
    const weights = { ...yahooPointsWeights };
    for (const item of p.items) {
      for (const [key, delta] of Object.entries(items[item])) weights[key] += delta;
    }
    if (p.trait) {
      const count = lineup.filter(other => other.trait === p.trait).length;
      weights[traits[p.trait]] += count >= 6 ? 6 : count >= 4 ? 3 : count >= 2 ? 1 : 0;
    }
    for (const key of Object.keys(weights)) {
      if (weights[key] > 0) weights[key] *= [1, 1.2, 1.5][p.stars - 1];
    }
    return { ...p, weights };
  });
}

const cents = (points: number) => Math.round(points * 100);

export function replay(input: z.input<typeof scenario>, history: Game[]) {
  const { teams, monday, weeks } = scenario.parse(input);
  const index = new Map<string, Game[]>();
  const seen = new Set<string>();
  for (const game of logs.parse(history)) {
    const key = [game.id, game.gamePk, game.side].join("/");
    if (seen.has(key)) throw new Error("Duplicate game line: " + key);
    seen.add(key);
    const bucket = game.date + "/" + game.id;
    const games = index.get(bucket) ?? [];
    games.push(game);
    index.set(bucket, games);
  }

  const lineups = teams.map(prepare);
  const records = teams.map(({ name }) => ({
    name, wins: 0, losses: 0, ties: 0, improved: 0, worsened: 0, points: 0, base: 0,
  }));
  const days = Array.from({ length: weeks * 7 }, (_, offset) => {
    const date = day(monday, offset);
    const scores = lineups.map((lineup, i) => {
      const players = lineup.map(({ id, slot, weights }) => {
        const side = ["P", "SP", "RP"].includes(slot) ? "pitching" : "hitting";
        const games = (index.get(date + "/" + id) ?? []).filter(g => g.side === side);
        const lines = games.map(g => statsForRosterSlot(g.stats, slot));
        const total = (map = yahooPointsWeights) =>
          cents(lines.reduce((sum, line) => sum + calculateFantasyPoints(line, map), 0));
        return { id, games: games.length, base: total() / 100, points: total(weights) / 100 };
      });
      const points = players.reduce((sum, p) => sum + cents(p.points), 0);
      records[i].points += points;
      const base = players.reduce((sum, p) => sum + cents(p.base), 0);
      records[i].base += base;
      return { name: teams[i].name, points: points / 100, base: base / 100, players };
    });
    const battles = pairs(offset + Math.floor(offset / 7)).map(([a, b]) => {
      const diff = scores[a].points - scores[b].points;
      // Remove only this team's modifiers, keeping its actual opponent intact.
      for (const [self, other] of [[a, b], [b, a]]) {
        const outcome = (points: number) => Math.sign(points - scores[other].points);
        const change = outcome(scores[self].points) - outcome(scores[self].base);
        if (change > 0) records[self].improved++;
        if (change < 0) records[self].worsened++;
      }
      const winner = diff > 0 ? a : b;
      if (diff === 0) {
        records[a].ties++;
        records[b].ties++;
      } else {
        records[winner].wins++;
        records[winner === a ? b : a].losses++;
      }
      return { a: scores[a], b: scores[b], winner: diff === 0 ? null : teams[winner].name };
    });
    return { date, battles };
  });
  const standings = records.sort((a, b) => (b.wins - a.wins) * 2 + b.ties - a.ties || b.points - a.points)
    .map(r => ({ ...r, points: r.points / 100, base: r.base / 100, bonus: (r.points - r.base) / 100 }));
  return { standings, days };
}
