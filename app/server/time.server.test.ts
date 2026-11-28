import { TIMES } from "~/scene/vocab";

import {
  GOLDEN_HOUR_LEAD_MIN,
  localMinutes,
  sunTimes,
  timeSlot,
  tzOffsetMinutes,
  zonedWallTimeToDate,
} from "./time.server";
import { DALLAS } from "./weather.server";

const CHI = "America/Chicago";
const at = (y: number, mo: number, d: number, h: number, mi = 0, tz = CHI) =>
  zonedWallTimeToDate(y, mo, d, h, mi, 0, tz);
const slot = (date: Date, tz = CHI) =>
  timeSlot(date, { ...DALLAS, timeZone: tz });

describe("Chicago time and DST", () => {
  it("offsets are CDT in summer and CST in winter", () => {
    expect(tzOffsetMinutes(new Date("2026-07-01T12:00:00Z"), CHI)).toBe(-300);
    expect(tzOffsetMinutes(new Date("2026-12-01T12:00:00Z"), CHI)).toBe(-360);
  });

  it("handles the fall-back day (2026-11-01) without shifting slots", () => {
    // 13:00 local on both sides of the change is still noon slot.
    expect(slot(at(2026, 10, 31, 13))).toBe("noon");
    expect(slot(at(2026, 11, 1, 13))).toBe("noon");
    expect(localMinutes(at(2026, 11, 1, 13), CHI)).toBe(13 * 60);
  });

  it("handles the spring-forward day (2027-03-14)", () => {
    expect(slot(at(2027, 3, 14, 12))).toBe("noon");
    expect(localMinutes(at(2027, 3, 14, 12), CHI)).toBe(12 * 60);
  });

  it("computes Dallas sunrise/sunset plausibly (summer solstice)", () => {
    const s = sunTimes(at(2026, 6, 21, 12), DALLAS.lat, DALLAS.lon, CHI)!;
    const rise = localMinutes(s.sunrise, CHI);
    const set = localMinutes(s.sunset, CHI);
    expect(rise).toBeGreaterThan(6 * 60 + 15); // ~06:20 CDT
    expect(rise).toBeLessThan(6 * 60 + 30);
    expect(set).toBeGreaterThan(20 * 60 + 30); // ~20:38 CDT
    expect(set).toBeLessThan(20 * 60 + 45);
  });
});

describe("timeSlot boundaries (Dallas, 2026-10-13: sunrise 07:28, golden hour 17:57, sunset 18:57, night 19:42 CDT)", () => {
  it.each([
    [3, 0, "night"],
    [7, 0, "dawn"],
    [9, 0, "morning"],
    [11, 29, "morning"],
    [11, 30, "noon"],
    [13, 59, "noon"],
    [14, 0, "afternoon"],
    [17, 56, "afternoon"],
    [17, 57, "golden-hour"],
    // Was dusk before golden hour existed (t1051s5828): the hour before
    // sunset now shows the golden-hour scene.
    [18, 30, "golden-hour"],
    [18, 56, "golden-hour"],
    [18, 57, "dusk"],
    [19, 30, "dusk"],
    [19, 41, "dusk"],
    [19, 42, "night"],
    [20, 0, "night"],
    [23, 59, "night"],
  ] as const)("%i:%i -> %s", (h, m, expected) => {
    expect(slot(at(2026, 10, 13, h, m))).toBe(expected);
  });
});

describe("golden hour (Ari t1051s5828): the hour before sunset", () => {
  /** Boundaries derived from sunTimes() for Dallas on a date, in CT minutes. */
  const bounds = (y: number, mo: number, d: number) => {
    const s = sunTimes(at(y, mo, d, 12), DALLAS.lat, DALLAS.lon, CHI)!;
    const set = localMinutes(s.sunset, CHI);
    return { golden: set - GOLDEN_HOUR_LEAD_MIN, dusk: set, night: set + 45 };
  };
  const hm = (m: number) => [Math.floor(m / 60), m % 60] as const;

  it.each([
    // date, expected golden / sunset / night (handoff table, +-1 min)
    [2026, 6, 21, "19:37", "20:37", "21:22"],
    [2026, 10, 13, "17:57", "18:57", "19:42"],
    [2026, 11, 25, "16:22", "17:22", "18:07"],
    [2026, 12, 21, "16:24", "17:24", "18:09"],
    [2027, 3, 14, "18:33", "19:33", "20:18"], // DST starts that day
  ] as const)(
    "%i-%i-%i: golden %s, dusk %s, night %s",
    (y, mo, d, g, du, n) => {
      const b = bounds(y, mo, d);
      const toMin = (t: string) => {
        const [h, m] = t.split(":").map(Number);
        return h * 60 + m;
      };
      expect(Math.abs(b.golden - toMin(g))).toBeLessThanOrEqual(1);
      expect(Math.abs(b.dusk - toMin(du))).toBeLessThanOrEqual(1);
      expect(Math.abs(b.night - toMin(n))).toBeLessThanOrEqual(1);
      const slotAt = (m: number) => slot(at(y, mo, d, ...hm(m)));
      expect(slotAt(b.golden - 1)).toBe("afternoon");
      expect(slotAt(b.golden)).toBe("golden-hour");
      expect(slotAt(b.dusk - 1)).toBe("golden-hour");
      expect(slotAt(b.dusk)).toBe("dusk");
      expect(slotAt(b.night - 1)).toBe("dusk");
      expect(slotAt(b.night)).toBe("night");
    },
  );

  it("polar day (lat 78, June: no sun calc) uses the fixed table: golden hour 17:00-18:00", () => {
    const polar = { lat: 78, lon: 15 };
    expect(sunTimes(at(2026, 6, 21, 12), polar.lat, polar.lon, CHI)).toBeNull();
    const s = (h: number, m: number) =>
      timeSlot(at(2026, 6, 21, h, m), { ...polar, timeZone: CHI });
    expect(s(16, 59)).toBe("afternoon");
    expect(s(17, 0)).toBe("golden-hour");
    expect(s(17, 59)).toBe("golden-hour");
    expect(s(18, 0)).toBe("dusk");
    expect(s(20, 29)).toBe("dusk");
    expect(s(20, 30)).toBe("night");
  });

  it("an early sunset collapses golden hour and dusk to zero; night never starts before them", () => {
    // Synthetic: lon 0 on Chicago clocks puts sunset at ~13:11 CDT, so
    // set + 45 (~13:56) is earlier than the 14:00 afternoon floor. The
    // night start is clamped to the dusk start (14:00), not set + 45.
    const tz = "America/Chicago";
    const sun = sunTimes(at(2026, 3, 20, 12), 0, 0, tz)!;
    expect(localMinutes(sun.sunset, tz) + 45).toBeLessThan(14 * 60);
    const s = (h: number, m: number) =>
      timeSlot(at(2026, 3, 20, h, m), { lat: 0, lon: 0, timeZone: tz });
    expect(s(13, 58)).toBe("noon");
    expect(s(13, 59)).toBe("noon");
    expect(s(14, 0)).toBe("night");
  });

  it("monotonic: sweeping every minute, the non-night slots never go backwards", () => {
    // Latitudes 0 to 64, several zones; equinox and both solstices. Every
    // minute of the local day (~0.25 ms per timeSlot call, so kept small).
    const zones: [string, number, number][] = [
      ["America/Chicago", 32.7767, -96.797], // Dallas
      ["America/Chicago", 0, -90],
      ["Europe/Madrid", 40.42, -3.7],
      ["Europe/Oslo", 59.91, 10.75],
      ["America/Anchorage", 61.22, -149.9],
      ["Atlantic/Reykjavik", 64.15, -21.94],
    ];
    const dates: [number, number, number][] = [
      [2026, 3, 20],
      [2026, 6, 21],
      [2026, 12, 21],
    ];
    const order = (t: string) => TIMES.indexOf(t as (typeof TIMES)[number]);
    let violations = 0;
    let goldenSeen = 0;
    for (const [tz, lat, lon] of zones)
      for (const [y, mo, d] of dates) {
        let last = -1;
        const midnight = zonedWallTimeToDate(y, mo, d, 0, 0, 0, tz).getTime();
        for (let m = 0; m < 24 * 60; m++) {
          const t = timeSlot(new Date(midnight + m * 60_000), {
            timeZone: tz,
            lat,
            lon,
          });
          if (t === "night") continue;
          if (t === "golden-hour") goldenSeen++;
          if (order(t) < last) violations++;
          last = Math.max(last, order(t));
        }
      }
    expect(violations).toBe(0);
    expect(goldenSeen).toBeGreaterThan(0);
  }, 60_000);
});

describe("configurable time zone", () => {
  it("uses the given zone for the slot (Madrid noon is Chicago morning)", () => {
    const d = new Date("2026-10-13T11:00:00Z"); // 13:00 Madrid, 06:00 Chicago
    expect(
      timeSlot(d, { lat: 40.42, lon: -3.7, timeZone: "Europe/Madrid" }),
    ).toBe("noon");
    expect(slot(d)).toBe("night");
  });

  it("falls back to Chicago for an invalid zone", () => {
    const d = at(2026, 10, 13, 12);
    expect(timeSlot(d, { ...DALLAS, timeZone: "Not/AZone" })).toBe("noon");
  });
});
