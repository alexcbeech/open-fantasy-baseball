import { expect, it } from "vitest";
import { buildCampaigns, type CampaignRow } from "./tactics-campaigns";

function roster(): CampaignRow[] {
  return Array.from({ length: 52 }, (_, i) => {
    const role = i < 12 ? "OF" : i < 26 ? "IF" : i < 32 ? "UTIL" : i < 44 ? "SP" : "RP";
    return {
      start_day: "2026-08-03", end_day: "2026-09-27", mlb_id: 100 + i, full_name: "Test " + i,
      club: "TST", uniform: String(i), role, positions: role === "IF" ? ["SS"] : [role],
      games: [{ day: 55, stats: { HR: 1, K: 4, O: 12, privateField: 1 } }],
    };
  });
}

it("keeps both doubleheader lines, isolates two-way stats and exposes only game fields", () => {
  const rows = roster();
  rows[0].games.push({ day: 55, stats: { HR: 2, SB: 4 } });
  rows[0].positions.push("SP");
  const feed = buildCampaigns(rows);
  expect(feed.schema).toBe(1);
  const { cards } = feed.campaigns[0];
  expect(cards).toHaveLength(52);
  expect(cards[0].lines).toHaveLength(56);
  expect(cards[0].lines[0]).toEqual({});
  expect(cards[0].lines[55]).toEqual({ G: 2, HR: 3, SB: 4 });
  expect(cards[0].positions).toEqual(["OF"]);
  expect(cards[0].style).toBe("speed");
  expect(cards[32].lines[55]).toEqual({ G: 1, K: 4, O: 12 });
  expect(new Set(cards.map((c) => c.tier))).toEqual(new Set([1, 2, 3, 4, 5]));
});

it("produces stable revisions and never publishes an incomplete or duplicated pool", () => {
  const rows = roster();
  const revision = () => buildCampaigns(rows).campaigns[0]?.revision;
  const first = revision();
  rows.reverse();
  expect(revision()).toBe(first);
  rows[0].games[0].stats.K++;
  expect(revision()).not.toBe(first);
  rows[0].mlb_id = rows[1].mlb_id;
  expect(revision()).toBeUndefined();
  rows.pop();
  expect(revision()).toBeUndefined();
});
