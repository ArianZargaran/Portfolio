import { readFileSync } from "node:fs";

import { fixtureVariant } from "./__fixtures__/actions";
import { ACTIONS, BASE_LOOP, type ActionFamily } from "./actions";
import { codecOfCurrentSrc, createBudget, VISIT_BUDGET_BYTES } from "./budget";

const KiB = 1024;

// S5 phone check v28 maxima: the reserve the cap was sized with on 6 Dec 2026,
// while S5 was not locked. S5 (Option C v45, locked t1109u) now ships and fits
// inside it, so the cap is unchanged. check:media derives the same sums from
// the files.
const S5_RESERVE = { av1: 119_520, h264: 130_013 };

describe("per-visit byte budget (932 / 1196 KiB, raised 6 Dec 2026)", () => {
  it("is 932 KiB for AV1 and 1196 KiB for H.264, equal to media-budgets.json", () => {
    expect(VISIT_BUDGET_BYTES).toEqual({ av1: 932 * KiB, h264: 1196 * KiB });
    const json = JSON.parse(readFileSync("media-budgets.json", "utf8")) as {
      visitBudget: Record<"av1" | "h264", number>;
      staticWorstCase: string;
    };
    expect(json.visitBudget).toEqual(VISIT_BUDGET_BYTES);
    expect(json.staticWorstCase).toBe("enforced");
  });

  it("the worst-case visit (typing + the largest variant of the nod, S1a, S1b, T2, T6 and S5) fits both codecs, S1b and the S5 phone check included", () => {
    const largest = (family: ActionFamily, codec: "av1" | "h264") =>
      Object.values(ACTIONS)
        .filter((a) => a.family === family)
        .reduce((best, a) => {
          const size = (x: typeof a) =>
            x.clip.sources.find((s) => s.codec === codec)!.bytes;
          return size(a) > size(best) ? a : best;
        });
    const spent = { av1: 0, h264: 0 };
    const families = ["nod", "s1a", "t6", "t2", "s1b", "s5"] as const;
    for (const codec of ["av1", "h264"] as const) {
      // Every order of the six families: nothing is ever refused.
      const orders: (readonly (typeof families)[number][])[] = [
        families,
        [...families].reverse(),
        ["s1b", "t2", "t6", "s1a", "nod"],
        ["t2", "s1b", "nod", "t6", "s1a", "s5"],
        ["s5", "t2", "s1b", "nod", "t6", "s1a"],
        ["t6", "s5", "s1a", "s1b", "t2", "nod"],
      ];
      for (const order of orders) {
        const b = createBudget();
        b.setCodec(codec);
        expect(b.charge(BASE_LOOP.clip)).toBe(true);
        for (const f of order) {
          const c = largest(f, codec).clip;
          expect(b.canFetch(c)).toBe(true);
          expect(b.canFetchKeeping(c, [ACTIONS["nod.k180"]!.clip])).toBe(true);
          expect(b.charge(c)).toBe(true);
        }
        spent[codec] = b.spent;
        expect(b.spent).toBeLessThanOrEqual(VISIT_BUDGET_BYTES[codec]);
      }
      // The largest shipped S5 variant is inside the reserve the cap was
      // sized with, so the unchanged cap holds.
      const s5 = largest("s5", codec).clip.sources.find(
        (s) => s.codec === codec,
      )!.bytes;
      expect(s5).toBeLessThanOrEqual(S5_RESERVE[codec]);
    }
    // 834.1 kB AV1 / 1094.3 kB H.264: typing + nod.k180 + the largest S1a
    // (s1a.k180 AV1 90,507 B, s1a.k36 H.264 119,543 B) + the largest T6
    // (t6.k72 AV1 93,644 B, t6.k36 H.264 126,461 B) + the largest T2 (AV1
    // 116,403 B at t2.k0, H.264 150,736 B) + the largest S1b (AV1 85,541 B,
    // H.264 107,407 B) + the largest S5 (AV1 116,864 B at s5.k0, H.264
    // 129,496 B at s5.k108).
    expect(spent).toEqual({ av1: 950_962, h264: 1_223_746 });
    // = 950,962 / 1,223,746 B, under the unchanged 954,368 / 1,224,704 B
    // cap (3,406 / 958 B of headroom). The cap is still the old sum with the
    // S5 reserve (953,618 / 1,224,263 B) rounded up to the next KiB.
    for (const codec of ["av1", "h264"] as const) {
      const need =
        spent[codec] -
        largest("s5", codec).clip.sources.find((s) => s.codec === codec)!
          .bytes +
        S5_RESERVE[codec];
      expect(Math.ceil(need / KiB) * KiB).toBe(VISIT_BUDGET_BYTES[codec]);
      expect(VISIT_BUDGET_BYTES[codec] - spent[codec]).toBe(
        { av1: 3_406, h264: 958 }[codec],
      );
    }
    // Installed: nod, S1a, T6 (headphones), S1b, T2 (locked, t1066s5979) and
    // S5 (Option C v45, locked t1109u; v1 was rejected, t1067u).
    expect(new Set(Object.values(ACTIONS).map((a) => a.family))).toEqual(
      new Set(["nod", "s1a", "t6", "s1b", "t2", "s5"]),
    );
  });

  it("the old 750 / 970 KiB budget refused the largest S1b bounce after typing + nod + S1a + T6 + T2; the new one takes it (why it was raised)", () => {
    const old = { av1: 750 * KiB, h264: 970 * KiB };
    for (const codec of ["av1", "h264"] as const) {
      const size = (a: (typeof ACTIONS)[keyof typeof ACTIONS]) =>
        a.clip.sources.find((x) => x.codec === codec)!.bytes;
      const largest = (f: ActionFamily) =>
        Object.values(ACTIONS)
          .filter((a) => a.family === f)
          .reduce((x, y) => (size(y) > size(x) ? y : x)).clip;
      const visit = (limits?: Record<"av1" | "h264", number>) => {
        const b = createBudget(limits);
        b.setCodec(codec);
        b.charge(BASE_LOOP.clip);
        for (const f of ["nod", "s1a", "t6", "t2"] as const)
          expect(b.charge(largest(f))).toBe(true);
        return b;
      };
      const before = visit(old);
      expect(before.canFetch(largest("s1b"))).toBe(false);
      expect(before.charge(largest("s1b"))).toBe(false);
      const after = visit();
      expect(after.canFetch(largest("s1b"))).toBe(true);
      expect(after.charge(largest("s1b"))).toBe(true);
    }
  });

  it("charges a clip once, and refuses one that would exceed the budget", () => {
    const b = createBudget({ av1: 400 * KiB, h264: 400 * KiB });
    b.setCodec("av1");
    expect(b.charge(BASE_LOOP.clip)).toBe(true); // 324.2 KiB
    expect(b.cost(BASE_LOOP.clip)).toBe(0);
    expect(b.charge(BASE_LOOP.clip)).toBe(true);
    const clip = fixtureVariant(0, "fx", { av1: 83_407, h264: 104_348 }).clip;
    expect(b.canFetch(clip)).toBe(false); // +81.5 > 400
    expect(b.charge(clip)).toBe(false);
    expect(Math.round(b.spent / KiB)).toBe(324);
  });

  it("charges H.264 sizes until the browser's codec is known", () => {
    const b = createBudget();
    expect(b.codec).toBe("h264");
    expect(b.cost(BASE_LOOP.clip)).toBe(442_525);
  });

  it("reads the codec from the element's currentSrc", () => {
    const [av1, h264] = BASE_LOOP.clip.sources;
    expect(codecOfCurrentSrc(BASE_LOOP.clip, `http://x${av1.src}`)).toBe("av1");
    expect(codecOfCurrentSrc(BASE_LOOP.clip, `http://x${h264.src}`)).toBe(
      "h264",
    );
  });
  it("repeated glances (review N1): base + the egg nod reserved + at most 5 S1a variants (of 6), the nod still fits after, in both codecs", () => {
    const s1a = Object.values(ACTIONS)
      .filter((a) => a.family === "s1a")
      .sort((a, b) => a.entry - b.entry);
    const nod = ACTIONS["nod.k180"]!.clip;
    for (const codec of ["av1", "h264"] as const) {
      const b = createBudget();
      b.setCodec(codec);
      expect(b.charge(BASE_LOOP.clip)).toBe(true);
      const took: string[] = [];
      for (const a of [...s1a, ...s1a]) {
        if (!b.canFetchKeeping(a.clip, [nod])) continue;
        expect(b.charge(a.clip)).toBe(true);
        if (!took.includes(a.id)) took.push(a.id);
      }
      expect({ codec, glances: took.length }).toEqual({ codec, glances: 5 });
      expect(b.canFetch(nod)).toBe(true); // the egg still fits
      expect(b.charge(nod)).toBe(true);
      expect(b.spent).toBeLessThanOrEqual(VISIT_BUDGET_BYTES[codec]);
      // Without the reserve a 6th variant would fit and starve the nod.
      const greedy = createBudget();
      greedy.setCodec(codec);
      greedy.charge(BASE_LOOP.clip);
      s1a.slice(0, 6).forEach((a) => greedy.charge(a.clip));
      expect(greedy.canFetch(nod)).toBe(false);
    }
  });

  it("canFetchKeeping ignores a reserve that is the clip itself or already fetched", () => {
    const nod = ACTIONS["nod.k180"]!.clip;
    const b = createBudget();
    b.setCodec("av1");
    b.charge(BASE_LOOP.clip);
    expect(b.canFetchKeeping(nod, [nod])).toBe(b.canFetch(nod));
    b.charge(nod);
    const s = ACTIONS["s1a.k0"]!.clip;
    expect(b.canFetchKeeping(s, [nod])).toBe(b.canFetch(s));
  });
});

describe("per-clip charging (change 2) and refunds (change 3)", () => {
  const nod = ACTIONS["nod.k180"].clip;
  const k36 = ACTIONS["s1a.k36"].clip;

  it("charges each clip once; re-charging a fetched clip costs nothing", () => {
    const b = createBudget();
    b.setCodec("av1");
    expect(b.charge(BASE_LOOP.clip)).toBe(true);
    expect(b.charge(k36)).toBe(true);
    expect(b.charge(k36)).toBe(true);
    expect(b.spent).toBe(332_028 + 89_515);
  });

  it("an aborted fetch is refunded down to the bytes that arrived", () => {
    const b = createBudget();
    b.setCodec("h264");
    b.charge(BASE_LOOP.clip);
    b.charge(k36);
    b.refund(k36, 40_000);
    expect(b.spent).toBe(442_525 + 40_000);
    expect(b.wasted).toBe(40_000);
    expect(b.cost(k36)).toBe(119_543); // no longer fetched: pays again
    b.refund(k36, 99); // not charged any more: no-op
    expect(b.wasted).toBe(40_000);
  });

  it("an abort before any byte arrived costs nothing and keeps room for another variant", () => {
    const b = createBudget();
    b.setCodec("h264");
    b.charge(BASE_LOOP.clip);
    b.charge(k36);
    b.refund(k36, 0);
    expect(b.spent).toBe(442_525);
    expect(b.canFetchKeeping(ACTIONS["t6.k36"].clip, [nod])).toBe(true);
  });

  it("waste() charges bytes that belong to no clip (a codec fallback)", () => {
    const b = createBudget();
    b.waste(1000);
    expect(b.spent).toBe(1000);
  });
});
