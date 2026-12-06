import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { z } from "zod";
import { mapWithConcurrency } from "../lib/data/batching";
import { fetchJson, mapMlbStat } from "../lib/data/mlb-stats-sync";
import { day, logs, replay, scenario, type Scenario } from "../lib/diamond-tactics/replay";

const response = z.object({
  stats: z.array(z.object({
    group: z.object({ displayName: z.enum(["hitting", "pitching"]) }),
    splits: z.array(z.object({
      date: z.iso.date(),
      game: z.object({ gamePk: z.int() }),
      stat: z.record(z.string(), z.unknown()),
    })),
    totalSplits: z.int().optional(),
  })),
});

async function download(s: Scenario) {
  const season = s.monday.slice(0, 4);
  const ids = [...new Set(s.teams.flatMap(t => t.lineup.map(p => p.id)))];
  const rows = await mapWithConcurrency(ids, 4, async id => {
    const path = `/people/${id}/stats?stats=gameLog&group=hitting,pitching&season=${season}&gameType=R&limit=250`;
    const data = response.parse(await fetchJson(path, "https://statsapi.mlb.com/api/v1"));
    return data.stats.flatMap(({ group, splits, totalSplits }) => {
      if (totalSplits !== undefined && totalSplits > splits.length) throw new Error("Incomplete MLB log for " + id);
      const side = group.displayName;
      return splits.map(({ date, game, stat }) => {
        const stats = Object.fromEntries(Object.entries(mapMlbStat(stat, side)).filter(([, v]) => typeof v === "number"));
        return { id, date, gamePk: game.gamePk, side, stats };
      });
    });
  });
  return logs.parse(rows.flat());
}

async function main() {
  const { values } = parseArgs({ options: {
    scenario: { type: "string", default: "examples/diamond-tactics.json" },
    from: { type: "string" },
    save: { type: "string" },
    json: { type: "boolean" },
  } });
  const s = scenario.parse(JSON.parse(await readFile(values.scenario, "utf8")));
  const end = day(s.monday, s.weeks * 7 - 1);
  if (end.slice(0, 4) !== s.monday.slice(0, 4)) throw new Error("Replay one calendar year at a time");
  const history = values.from ? logs.parse(JSON.parse(await readFile(values.from, "utf8"))) : await download(s);
  const active = new Set(history.filter(g => g.date >= s.monday && g.date <= end).map(g => g.id));
  const ids = new Set(s.teams.flatMap(t => t.lineup.map(p => p.id)));
  const missing = [...ids].filter(id => !active.has(id));
  if (missing.length === ids.size) throw new Error("No matching game logs for this replay");
  if (missing.length) console.error("No appearances in range for MLB IDs:", missing);
  const result = replay(s, history);
  if (values.save) await writeFile(values.save, JSON.stringify(history), { flag: "wx" });
  if (values.json) console.log(JSON.stringify(result));
  else {
    console.log(s.monday, "through", end, "•", s.weeks * 28, "battles");
    console.table(result.standings);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
