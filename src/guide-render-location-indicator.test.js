import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { attemptWrites } from "./http-write-harness.js";

const LOCATION = "1_5_delivery.07_Место сборки руководства";
const MESSAGE = /Not one of \["platform","personal_iwe"\] at 1_declarative\.1_5_delivery\.07_Место сборки руководства/;

describe("Guide build location accepts only its listed values (WP-521 F23)", () => {
  it("stores each listed value and reads it back as text", { timeout: 10000 }, async (t) => {
    for (const value of ["personal_iwe", "platform"]) {
      const { results, stored, read } = await attemptWrites(t, [[LOCATION, value]], [LOCATION]);
      assert.equal(results[0].success, true, value);
      assert.equal(stored["1_5_delivery"]["07_Место сборки руководства"], value);
      assert.equal(read[LOCATION], value);
    }
  });

  it("refuses any other value and keeps nothing", { timeout: 10000 }, async (t) => {
    const invalid = ["Platform", "personal-iwe", "local", "", " platform", 1, true];
    const { results, stored } = await attemptWrites(t, invalid.map((value) => [LOCATION, value]));
    results.forEach((result, index) => {
      assert.equal(result.success, undefined, `value ${JSON.stringify(invalid[index])}`);
      assert.match(result.error, MESSAGE);
      assert.equal(result.code, "invalid_data");
    });
    assert.deepEqual(stored, {});
  });

  it("checks the value inside a write at the subgroup level", { timeout: 10000 }, async (t) => {
    const { results, stored } = await attemptWrites(t, [
      ["1_5_delivery", { "04_Предпочитаемый темп": "slow", "07_Место сборки руководства": "laptop" }],
      ["1_5_delivery", { "04_Предпочитаемый темп": "slow", "07_Место сборки руководства": "personal_iwe" }],
    ]);
    assert.match(results[0].error, MESSAGE);
    assert.equal(results[1].success, true);
    assert.deepEqual(stored["1_5_delivery"], { "04_Предпочитаемый темп": "slow", "07_Место сборки руководства": "personal_iwe" });
  });

  it("refuses a write below the indicator", { timeout: 10000 }, async (t) => {
    const { results, stored } = await attemptWrites(t, [[`${LOCATION}.x`, "platform"]]);
    assert.match(results[0].error, MESSAGE);
    assert.deepEqual(stored, {});
  });

  it("keeps enum indicators without the strict flag accepting any text", { timeout: 10000 }, async (t) => {
    const { results } = await attemptWrites(t, [["1_5_delivery.04_Предпочитаемый темп", "very fast"]]);
    assert.equal(results[0].success, true);
  });
});
