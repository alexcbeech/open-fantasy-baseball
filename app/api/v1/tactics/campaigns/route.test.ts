import { beforeEach, expect, it, vi } from "vitest";
import { resetRateLimiter } from "@/lib/rate-limit";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/lib/data/tactics-campaigns", () => ({ loadCampaigns: load }));
import { GET } from "./route";

const request = (headers?: HeadersInit) => new Request("https://ofb.test/api/v1/tactics/campaigns", { headers });
beforeEach(() => {
  resetRateLimiter();
  load.mockReset();
  load.mockResolvedValue({ schema: 1, campaigns: [{ revision: "test" }] });
});

it("matches the public players API while rejecting malformed credentials", async () => {
  expect((await GET(request({ Authorization: "bad" }))).status).toBe(401);
  expect(load).not.toHaveBeenCalled();
  const response = await GET(request());
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toContain("private");
  expect((await response.json()).schema).toBe(1);
});

it("throttles repeated requests before loading a campaign", async () => {
  for (let i = 0; i < 30; i++) await GET(request());
  expect((await GET(request())).status).toBe(429);
  expect(load).toHaveBeenCalledTimes(30);
});

it("reports unavailable data without sending samples", async () => {
  load.mockResolvedValue({ schema: 1, campaigns: [] });
  expect((await GET(request())).status).toBe(503);
});
