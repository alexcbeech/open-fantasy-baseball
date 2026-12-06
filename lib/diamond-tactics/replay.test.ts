import { describe, expect, it } from "vitest";
import { replay } from "./replay";

const monday = "2024-05-13";
const teams = Array.from({ length: 8 }, (_, i) => ({
  name: String(i), lineup: [{ id: i + 1, slot: "UTIL" as const }],
}));
const setup = { monday, teams, weeks: 2 };
const game = { date: monday, gamePk: 10, side: "hitting" as const, id: 1, stats: { SB: 1 } };

describe("Diamond Tactics historical replay", () => {
  it("plays every pair once per week, rotating weekdays and tying on idle days", () => {
    const { days, standings } = replay(setup, []);
    expect(days).toHaveLength(14);
    expect(days[13].date).toBe("2024-05-26");
    for (const week of [days.slice(0, 7), days.slice(7)]) {
      const pairs = week.flatMap(({ battles }) => {
        expect(new Set(battles.flatMap(({ a, b }) => [a.name, b.name])).size).toBe(8);
        return battles.map(({ a, b }) => [a.name, b.name].sort().join("-"));
      });
      expect(new Set(pairs).size).toBe(28);
    }
    expect(days[0].battles[0].b.name).not.toBe(days[7].battles[0].b.name);
    expect(standings.every(t => t.ties === 14 && !t.points)).toBe(true);
  });

  it("stacks item and trait before stars and compares against the same opponent", () => {
    const result = replay({ ...setup, teams: [
      { name: "Speed", lineup: [
        { id: 1, slot: "OF", items: ["track-spikes"], stars: 2, trait: "speed" },
        { id: 9, slot: "SS", trait: "speed" },
      ] }, ...teams.slice(1),
    ] }, [game, { ...game, id: 8, stats: { "2B": 1 } }]);
    expect(result.standings[0]).toMatchObject({ name: "Speed", points: 9.84, base: 4.2, improved: 1, wins: 1 });
    expect(result.days[0].battles[0].winner).toBe("Speed");
  });

  it("counts both games of a doubleheader, separates two-way lines and ignores outside dates", () => {
    const { standings } = replay({ ...setup, teams: [
      teams[0], { name: "Pitcher", lineup: [{ id: 1, slot: "SP", stars: 2, items: ["flamethrower"] }] },
      ...teams.slice(2),
    ] }, [game, { ...game, gamePk: 11 }, { ...game, gamePk: 12, date: "2024-05-12" },
      { ...game, side: "pitching", stats: { IP: 1.2, K: 2, ER: 1, P_BB: 1 } }]);
    expect(standings.find(t => t.name === "0")?.points).toBe(8.4);
    expect(standings.find(t => t.name === "Pitcher")).toMatchObject({ points: 10.3, base: 6.7 });
  });

  it("reports a lost win when a speed item discounts a home run", () => {
    const { standings } = replay({ ...setup, teams: [
      { name: "Spikes", lineup: [{ id: 1, slot: "OF", items: ["track-spikes"] }] },
      ...teams.slice(1),
    ] }, [
      { ...game, stats: { HR: 1 } },
      { ...game, id: 8, stats: { SB: 2 } },
    ]);
    expect(standings.find(t => t.name === "Spikes")).toMatchObject({
      base: 10.4, points: 7.4, bonus: -3, losses: 1, worsened: 1, improved: 0,
    });
  });

  it("rejects malformed scenarios and duplicate lines", () => {
    expect(() => replay({ ...setup, monday: "2024-05-14" }, [])).toThrow(/Monday/);
    expect(() => replay({ ...setup, teams: teams.slice(1) }, [])).toThrow();
    expect(() => replay(setup, [game, game])).toThrow(/Duplicate game/);
    expect(() => replay({ ...setup, teams: [
      { name: "Bad", lineup: [teams[0].lineup[0], teams[0].lineup[0]] }, ...teams.slice(1),
    ] }, [])).toThrow(/Duplicate player/);
  });
});
