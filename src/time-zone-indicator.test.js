import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { attemptWrites } from "./http-write-harness.js";

const ZONE = "1_1_profile.03_Часовой пояс";

describe("Time zone indicator accepts only IANA zone names (WP-262 F12)", () => {
  it("stores a valid zone name and reads it back as text", { timeout: 10000 }, async (t) => {
    const { results, stored, read } = await attemptWrites(t, [[ZONE, "Asia/Nicosia"]], [ZONE]);
    assert.equal(results[0].success, true);
    assert.equal(stored["1_1_profile"]["03_Часовой пояс"], "Asia/Nicosia");
    assert.equal(read[ZONE], "Asia/Nicosia");
  });

  it("refuses names the time zone database does not know and keeps nothing", { timeout: 10000 }, async (t) => {
    const invalid = ["Mars/Olympus", "Europe/Moscow ", "+03:00", "", "Europe/../Moscow", 3];
    const { results, stored } = await attemptWrites(t, invalid.map((value) => [ZONE, value]));
    results.forEach((result, index) => {
      assert.equal(result.success, undefined, `value ${JSON.stringify(invalid[index])}`);
      assert.match(result.error, /Not an IANA time zone name at 1_declarative\.1_1_profile\.03_Часовой пояс/);
      assert.equal(result.code, "invalid_data");
    });
    assert.deepEqual(stored, {});
  });

  it("checks the zone inside a write at the subgroup level", { timeout: 10000 }, async (t) => {
    const { results, stored } = await attemptWrites(t, [
      ["1_1_profile", { "02_Имя": "A", "03_Часовой пояс": "Nowhere/City" }],
      ["1_1_profile", JSON.stringify({ "03_Часовой пояс": "Nowhere/City" })],
      ["1_1_profile", { "02_Имя": "B", "03_Часовой пояс": "Europe/Berlin" }],
    ]);
    assert.match(results[0].error, /Not an IANA time zone name/);
    assert.match(results[1].error, /Not an IANA time zone name/);
    assert.equal(results[2].success, true);
    assert.deepEqual(stored["1_1_profile"], { "02_Имя": "B", "03_Часовой пояс": "Europe/Berlin" });
  });

  it("leaves other indicators unaffected", { timeout: 10000 }, async (t) => {
    const { results } = await attemptWrites(t, [["1_1_profile.02_Имя", "Mars/Olympus"]]);
    assert.equal(results[0].success, true);
  });
});
