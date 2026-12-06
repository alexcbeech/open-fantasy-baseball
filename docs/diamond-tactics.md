# Diamond Tactics historical replay

Run `npm run replay` on Node 24. The CLI fetches public MLB regular-season game logs for the example, without a database or a running app. It never writes league data.

## Compare builds

1. Run `npm run replay -- --save history.json` to download a season once. Use a new filename. Keep this local file out of commits.
2. Copy [the example](../examples/diamond-tactics.json) to an experiment file and change an item, trait, star level or date range.
3. Run `npm run replay -- --scenario experiment.json --from history.json`. Fetch again when changing years or adding players missing from the snapshot.
4. Use `npm run --silent replay -- --from history.json --json` for daily battles, winners and individual base and modified scores. A null winner means a tie.

The example pairs four three-player builds with identical unmodified rosters. Compare **bonus** (total points above base) and **improved / worsened** (days where removing only that team's modifiers would change its result, including ties). The paired teams face different opponents on a given date, so subtracting their win counts does not isolate an item's effect.

## Rules for experiments

- Supply a Monday in YYYY-MM-DD format, 1–52 whole weeks within one calendar year and eight uniquely named teams. Choose completed weeks. Missing appearances score zero, including off-days and the All-Star break. The CLI warns about players absent for the entire period and rejects an entirely empty replay.
- Each team plays all seven opponents once per week, one per day. Pairings shift by one round each week. Standings use two points per win, one per tie, then total fantasy points. Equal records and points retain input order.
- Lineups stay fixed across the run. Use MLB person IDs and OFB active slots. A player can appear on multiple teams, once per team. Roster size, real-world eligibility and trait assignments are up to the experimenter. There is no shop, automatic substitution, HP or elimination.
- Each game counts on its MLB game-log date. Doubleheaders count twice. A two-way player scores only the side matching their slot. Each player's daily score rounds to cents before team totals.
- Use up to two items. Track Spikes (`track-spikes`) changes HR by −3 and SB by +3. Heavy Lumber (`heavy-lumber`) changes HR by +5 and singles by −1.5. Flamethrower (`flamethrower`) changes pitching K by +1 and walks allowed by −1. Effects add, including repeated items.
- Optional `speed` or `power` traits add 1/3/6 points per SB or HR respectively at 2/4/6 matching lineup members, for those members only. Finally 1/2/3 stars multiply positive weights by 1/1.2/1.5. Penalties retain their modified value.
- Offline input is an array of game lines, e.g. `{"id":592450,"date":"2024-05-13","gamePk":123,"side":"hitting","stats":{"HR":1}}` (illustrative). Use OFB numeric keys, including P_BB and P_H for pitching. Each player/game/side must be unique. Use the same snapshot for reproducibility across MLB stat corrections.
