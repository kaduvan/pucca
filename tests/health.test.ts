import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../app/api/health/route";

test("health returns a current timestamp with the IST offset", async () => {
  const before = Math.floor(Date.now() / 1000) * 1000;
  const response = GET();
  const { ok, timeIst } = await response.json();

  assert.equal(response.status, 200);
  assert.equal(ok, true);
  assert.match(timeIst, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+05:30$/);
  assert.ok(Date.parse(timeIst) >= before && Date.parse(timeIst) <= Date.now());
});