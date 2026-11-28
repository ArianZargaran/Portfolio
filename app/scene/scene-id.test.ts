/* Scene IDs with the golden-hour time (Ari t1051s5828). The time segment
   admits a hyphen; the TIMES allowlist still decides what is valid, and the
   calendar JSON schema must accept exactly the same times. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { formatSceneId, isSceneId, parseScenePattern } from "./scene-id";
import { TIMES } from "./vocab";

const id = (time: string, weather = "rain") =>
  `home-office.desk.coding.${time}.${weather}.v1`;

describe("parseScenePattern: golden-hour", () => {
  it("accepts golden-hour as a time", () => {
    expect(parseScenePattern(id("golden-hour"))).toEqual({
      base: "home-office",
      spot: "desk",
      activity: "coding",
      time: "golden-hour",
      weather: "rain",
      version: "1",
    });
    expect(isSceneId(id("golden-hour"))).toBe(true);
  });

  it.each([
    "golden_hour",
    "goldenhour",
    "golden-",
    "-hour",
    "Golden-Hour",
    "golden--hour",
    "hour-golden",
  ])("rejects the time %s", (t) => {
    expect(parseScenePattern(id(t))).toBeNull();
  });

  it("rejects golden-hour in the weather position", () => {
    expect(parseScenePattern(id("dusk", "golden-hour"))).toBeNull();
  });

  it("every TIMES value parses and formatSceneId round-trips", () => {
    for (const time of TIMES) {
      const p = parseScenePattern(id(time, "clear"));
      expect(p?.time).toBe(time);
      expect(formatSceneId({ ...p!, time, weather: "clear" })).toBe(
        id(time, "clear"),
      );
    }
  });

  it("TIMES is in day order with golden-hour between afternoon and dusk", () => {
    expect(TIMES).toEqual([
      "dawn",
      "morning",
      "noon",
      "afternoon",
      "golden-hour",
      "dusk",
      "night",
    ]);
  });
});

describe("docs/calendar-event.schema.json stays in sync with TIMES", () => {
  const schema = JSON.parse(
    readFileSync(
      resolve(__dirname, "../../docs/calendar-event.schema.json"),
      "utf8",
    ),
  );
  const pattern = new RegExp(schema.properties.summary.pattern);

  it("accepts every TIMES value and *, rejects other spellings", () => {
    for (const t of [...TIMES, "*"]) expect(pattern.test(id(t))).toBe(true);
    for (const t of ["golden_hour", "goldenhour", "Golden-Hour"])
      expect(pattern.test(id(t))).toBe(false);
  });

  it("agrees with parseScenePattern on every time", () => {
    for (const t of [...TIMES, "golden_hour", "goldenhour", "golden-", "-hour"])
      expect(pattern.test(id(t))).toBe(parseScenePattern(id(t)) !== null);
  });
});
