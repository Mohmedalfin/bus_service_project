import { test } from "node:test";
import assert from "node:assert/strict";
import { withTestServer } from "@bus/common/testing";
import { createApp } from "../src/app.js";
import { SERVICE_ID } from "../src/config/env.js";

test("ticket-validation-service: health, 404 envelope, headers", async () => {
  await withTestServer(SERVICE_ID, createApp, async (base) => {
    const live = await fetch(base + "/health/live");
    assert.equal(live.status, 200);
    assert.deepEqual(await live.json(), { status: "UP" });
    assert.equal(live.headers.get("x-powered-by"), null);
    assert.ok(live.headers.get("x-request-id"));
    const ready = await fetch(base + "/health/ready");
    assert.equal(ready.status, 503);
    assert.deepEqual(await ready.json(), { status: "NOT_READY" });
    for (const p of ["/api/v1/unknown", "/internal/v1/unknown"]) {
      const r = await fetch(base + p, { headers: { "x-correlation-id": "corr-12345678" } });
      assert.equal(r.status, 404);
      const b = await r.json();
      assert.equal(b.error.code, "NOT_FOUND");
      assert.equal(b.meta.correlation_id, "corr-12345678");
      assert.ok(!JSON.stringify(b).includes("stack"));
    }
  });
});
