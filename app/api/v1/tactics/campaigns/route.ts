import { NextResponse } from "next/server";
import { readRoute } from "@/lib/api/read-route";
import { authorizeApiRequest } from "@/lib/auth/bearer-token";
import { loadCampaigns } from "@/lib/data/tactics-campaigns";
import { clientKeyForRequest, isRateLimited } from "@/lib/rate-limit";

export async function GET(request: Request) {
  return readRoute(async () => {
    if (isRateLimited("tactics:" + clientKeyForRequest(request), { limit: 30, windowMs: 60_000 })) {
      return NextResponse.json({ error: "Try again in a minute." }, { status: 429, headers: { "Retry-After": "60" } });
    }
    const auth = await authorizeApiRequest(request, "read:league", { allowMissingBearer: true });
    if (auth.response) return auth.response;
    const feed = await loadCampaigns();
    if (!feed.campaigns.length) {
      return NextResponse.json({ error: "No complete campaign available." }, { status: 503 });
    }
    return NextResponse.json(feed, { headers: { "Cache-Control": "private, max-age=300" } });
  });
}
