# Diamond Tactics campaign feed

`GET /api/v1/tactics/campaigns` reads baseball data from OFB's existing nightly ingestion. The endpoint follows the public player search policy. Anonymous reads are allowed. A supplied bearer must be valid and include `read:league`. No league, account, fantasy ownership or internal player UUID fields are included.

The response has `schema: 1` and one to three `campaigns`, newest first. Each campaign contains inclusive ISO dates `start` and `end`, a SHA-256 content revision and 52 cards. Each card contains a string MLB player ID, display label, club abbreviation, uniform number, positions, primary position, style, tier and 56 daily lines. Empty objects mean no appearance. Doubleheaders sum both games. Only stats for the chosen side are included. Clients should keep the original data with a save and only use refreshed data for new runs.

The newest window ends on the last eligible Sunday before the current week at the latest successful player stats sync. The two previous windows span the preceding 16 weeks when available. Each week must have at least 40 different games. A gap in coverage prevents combining partial periods across seasons. The window moves weekly during the season. The response can change after roster updates or scoring corrections.

Club, jersey number and eligibility reflect OFB at export time. Clubs are not reconstructed for individual historical dates. The roster favors players with frequent appearances and reserves spots for infielders, outfielders, other hitters, starters and relievers. Tiers use fantasy points within each group. Traits use batting or pitching totals for the period. This is historical replay data and contains future outcomes for a run, so it should not be used to validate competitive results.

A 503 indicates unavailable or incomplete data, including demo mode and an unfinished or failed latest stats sync. Clients should retain their last usable response. Requests are limited to 30 per minute per client key per process. The server caches campaign generation for 15 minutes. No new scheduled job, database migration or client credentials are required.
