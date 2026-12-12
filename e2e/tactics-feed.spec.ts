import { expect, test } from "@playwright/test";

test("the standalone game can distinguish demo mode from a complete campaign", async ({ request }) => {
  const path = "/api/v1/tactics/campaigns";
  expect((await request.get(path, { headers: { Authorization: "bad" } })).status()).toBe(401);
  const response = await request.get(path);
  expect(response.status()).toBe(503);
  expect(await response.json()).toEqual({ error: "No complete campaign available." });
});
