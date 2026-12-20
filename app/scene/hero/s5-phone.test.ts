/* S5 phone check v45 = Option C (LOCK_PAINTED_CHAR_ACTION_S5_PHONE_CHECK_V45_OPTION_C,
   Ari t1109u "Option C is locked", locks_now35): six baked opaque crops
   s5.k0 .. s5.k180 (48 frames, 12 fps) at the wide S5 crop (x144 y272 640x448,
   scripts/hero/hero-rects.json). Like every per-entry clip it is clean only
   at its own entry join, and it returns to the loop 48 frames later.

   Covered here, on the real registry, queue, schedule and decide():
   - the registry (windows measured on the locked frames with the splice-proof
     rule: enter 5 / exit 4 at all six entries, own-entry joins, wide crop);
   - own-join entry for every variant, from every request frame;
   - the 30 s same-reaction cooldown and the priority queue against the
     glance-up (both 3: the newest unlocked request wins). */
import {
  ACTIONS,
  BASE_LOOP,
  cutWindows,
  ENTRY_JOINS,
  validateAction,
  type ActionDef,
  type EntryJoin,
} from "./actions";
import { mod } from "./clock";
import { JOIN_CONFIGS } from "./join-config";
import {
  COOLDOWNS,
  cooldownKey,
  entryKs,
  initialQueue,
  joinableKs,
  LEAD_FRAMES,
  nextVariant,
  planReaction,
  REACTIONS,
  request,
  resolveState,
  rotationBusyUntil,
  step,
  type QueueState,
  type ReactionId,
} from "./reactions";
import {
  decide,
  heroRotation,
  onOwnEntry,
  stateAt,
  type ScheduleState,
  type Shown,
} from "./schedule";

const FPS = BASE_LOOP.fps;
const N = BASE_LOOP.frames;
const tOf = (abs: number) => abs / FPS;
const S5 = Object.fromEntries(
  ENTRY_JOINS.map((k) => [k, ACTIONS[`s5.k${k}`]]),
) as Record<EntryJoin, ActionDef>;
const PHONE = REACTIONS.phone!;
const isS5 = (x: Shown) => x.startsWith("s5.");
/** The first join >= abs + LEAD_FRAMES (every join has an S5 variant). */
const nextJoin = (abs: number) => Math.ceil((abs + LEAD_FRAMES) / 36) * 36;

interface Event {
  kind: "request";
  id: ReactionId;
}

/** The player's per-frame loop on pure state (clips always ready). */
function player(from: number, to: number, events: Record<number, Event[]>) {
  let q: QueueState = initialQueue();
  let shown: Shown = "base";
  let busyUntil = 0;
  const log: { abs: number; shown: Shown }[] = [];
  const plans: { abs: number; id: ReactionId; plan: string }[] = [];
  for (let abs = from; abs <= to; abs++) {
    const t = tOf(abs);
    for (const e of events[abs] ?? []) {
      const p = planReaction(q, e.id, t, abs, busyUntil);
      plans.push({ abs, id: e.id, plan: p.ok ? p.action.id : p.reason });
      if (p.ok) q = step(request(q, e.id, t).state, t, abs, busyUntil);
    }
    const rot = stateAt(t, heroRotation(false));
    busyUntil = rotationBusyUntil(rot);
    q = step(q, t, abs, busyUntil);
    shown = decide(resolveState(rot, q), shown, true).show;
    log.push({ abs, shown });
  }
  return { log, plans };
}
const onFrames = (log: { abs: number; shown: Shown }[], id: string) =>
  log.filter((x) => x.shown === id).map((x) => x.abs);

describe("S5 phone check v45: installed variants", () => {
  it("six variants, one per join, valid, 48 frames, wide crop, joinable only at their own entry on every join config", () => {
    expect(Object.keys(S5).map(Number)).toEqual([...ENTRY_JOINS]);
    for (const k of ENTRY_JOINS) {
      const a = S5[k];
      expect(a).toMatchObject({
        id: `s5.k${k}`,
        family: "s5",
        entry: k,
        spliceOffset: k,
        frames: 48,
        fps: 12,
        rect: { x: 144, y: 272, w: 640, h: 448 },
      });
      // Measured on the locked frames vs the loop crop (p99.9 <= 4, 0 px > 8):
      // i0-i4 and i44-i47 equal the loop at all six entries.
      expect(a.enterWindow).toEqual([0, 4]);
      expect(a.exitWindow).toEqual([44, 47]);
      expect(cutWindows(a)).toEqual({ enter: [0, 4], exit: [44, 47] });
      expect(a.clip).toMatchObject({ firstFrame: 0, frames: 48 });
      expect(a.lock).toBe(
        "LOCK_PAINTED_CHAR_ACTION_S5_PHONE_CHECK_V45_OPTION_C (sha256 d6a29a926201560434b68bf46cddf3098447766c5f75f851df53261e3c216896)",
      );
      expect(validateAction(a)).toEqual([]);
      for (const cfg of Object.values(JOIN_CONFIGS))
        expect(joinableKs(a, cfg)).toEqual([k]);
      // Cooldown ledger: every variant counts as the one "phone" reaction.
      expect(cooldownKey(a)).toBe("phone");
    }
  });

  it("phone is a priority-3 hotspot reaction keyed by each variant's own entry", () => {
    expect(PHONE.priority).toBe(3);
    expect(PHONE.priority).toBe(REACTIONS["glance-up"]!.priority);
    expect(entryKs(PHONE)).toEqual([...ENTRY_JOINS]);
    for (const k of ENTRY_JOINS) expect(PHONE.variants[k]).toBe(S5[k]);
  });

  it("the intent fetch target (and the plan) is the variant for the next reachable join, from every frame", () => {
    for (let abs = 0; abs < 2 * N; abs++) {
      const want = mod(nextJoin(abs), N);
      expect(nextVariant(PHONE, abs)!.id).toBe(`s5.k${want}`);
      const p = planReaction(initialQueue(), "phone", tOf(abs), abs);
      expect(p).toMatchObject({
        ok: true,
        join: nextJoin(abs),
        action: { id: `s5.k${want}` },
      });
    }
  });
});

describe("S5 phone check v45: plays only from its own join (real queue -> resolveState -> decide)", () => {
  it("from every request frame of two cycles: the right variant cuts in on its own entry, 44 frames, then the loop", () => {
    for (let at = 0; at < 2 * N; at++) {
      const { log } = player(at, at + 2 * N, {
        [at]: [{ kind: "request", id: "phone" }],
      });
      const on = log.filter((x) => isS5(x.shown));
      const join = nextJoin(at);
      const k = mod(join, N);
      expect({ at, ids: [...new Set(on.map((x) => x.shown))] }).toEqual({
        at,
        ids: [`s5.k${k}`],
      });
      // i0..i43 on screen; i44..i47 (exit window) equal the loop -> base.
      expect(on.map((x) => x.abs)).toEqual(
        Array.from({ length: 44 }, (_, i) => join + i),
      );
      // The cut-in frame is on a join, and it is the variant's own.
      const joins = ENTRY_JOINS as readonly number[];
      expect(mod(on[0].abs, N)).toBe(k);
      expect(joins).toContain(k);
    }
  });

  it("decide() refuses every S5 variant on a foreign entry (hand-built states; control: own entry shows)", () => {
    for (const k of ENTRY_JOINS)
      for (const j of ENTRY_JOINS) {
        const a = S5[k];
        const s: ScheduleState = {
          abs: N + j,
          baseFrame: j,
          cycle: 1,
          action: {
            occurrence: { action: a, cycle: 1, start: N + j },
            frame: 0,
            clipFrame: 0,
            phase: "enter",
          },
        };
        const d = decide(s, "base", true);
        const own = j === k;
        expect({ k, j, own: onOwnEntry(s), show: d.show }).toEqual({
          k,
          j,
          own,
          show: own ? a.id : "base",
        });
      }
  });

  it("a request during the 30 s same-reaction cooldown plans and fetches nothing; after it, the next own-entry variant", () => {
    const again = 36 + COOLDOWNS.sameS * FPS + 1;
    const { log, plans } = player(0, 3 * N, {
      0: [{ kind: "request", id: "phone" }],
      100: [{ kind: "request", id: "phone" }],
      [again]: [{ kind: "request", id: "phone" }],
    });
    expect(plans.map((p) => p.plan)).toEqual([
      "s5.k36",
      "cooldown",
      `s5.k${mod(nextJoin(again), N)}`,
    ]);
    expect(onFrames(log, "s5.k36")[0]).toBe(36);
  });
});

describe("S5 phone check v45: queue priority (one slot, equal priority: the newest unlocked request wins)", () => {
  it("a newer phone request replaces a queued, unlocked glance: only S5 plays", () => {
    const { log, plans } = player(0, N, {
      0: [{ kind: "request", id: "glance-up" }],
      10: [{ kind: "request", id: "phone" }],
    });
    expect(plans.map((p) => p.plan)).toEqual(["s1a.k36", "s5.k36"]);
    expect(onFrames(log, "s1a.k36")).toEqual([]);
    expect(onFrames(log, "s5.k36")[0]).toBe(36);
  });

  it("a locked glance (within LEAD_FRAMES of its join) is not replaced: the phone request is refused", () => {
    const { log, plans } = player(0, N, {
      0: [{ kind: "request", id: "glance-up" }],
      [36 - LEAD_FRAMES + 1]: [{ kind: "request", id: "phone" }],
    });
    expect(plans.map((p) => p.plan)).toEqual(["s1a.k36", "locked"]);
    expect(onFrames(log, "s1a.k36")[0]).toBe(36);
    expect(log.some((x) => isS5(x.shown))).toBe(false);
  });

  it("while a glance plays, a phone request waits for its end and the 6 s gap, then plays on its own entry", () => {
    const { log, plans } = player(0, 3 * N, {
      0: [{ kind: "request", id: "glance-up" }],
      40: [{ kind: "request", id: "phone" }],
    });
    expect(plans.map((p) => p.plan)).toEqual(["s1a.k36", "s5.k108"]);
    expect(onFrames(log, "s1a.k36")[0]).toBe(36);
    expect(onFrames(log, "s5.k108")[0]).toBe(108);
  });
});
