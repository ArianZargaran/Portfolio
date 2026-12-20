import { HIT_OBJECTS } from "~/scene/hit-areas";

import { HOTSPOT_REACTIONS, TRIGGERS, wireTriggers } from "./triggers";

function scene() {
  document.body.innerHTML = `
    <div class="scene_frame" tabindex="0">
      <nav class="scene_hits">
        <a class="scene_hit" href="/podcast" data-object="headphones"><span>Podcast (headphones)</span></a>
        <a class="scene_hit" href="/about" data-object="queen-poster"><span>About me</span></a>
        <a class="scene_hit" href="/work" data-object="laptop"><span>Work</span></a>
        <a class="scene_hit" href="/contact" data-object="phone"><span>Contact (phone)</span></a>
      </nav>
    </div>
    <button id="outside">x</button>`;
  return document.querySelector<HTMLElement>(".scene_frame")!;
}
const sink = () => ({ intent: vi.fn(), request: vi.fn(), hotspot: vi.fn() });
const hit = (id: string) =>
  document.querySelector<HTMLElement>(`[data-object="${id}"]`)!;
const over = (el: Element, pointerType = "mouse") =>
  el.dispatchEvent(
    new PointerEvent("pointerover", { bubbles: true, pointerType }),
  );

describe("hero triggers (M5)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("maps only hotspot ids that exist in hit-areas.ts", () => {
    const ids = HIT_OBJECTS.map((o) => o.id);
    for (const id of Object.keys(HOTSPOT_REACTIONS)) expect(ids).toContain(id);
  });

  it("hover: intent, visit and request only after the 250 ms dwell (review N3)", () => {
    const s = sink();
    const off = wireTriggers(scene(), s, { hoverOK: true });
    over(hit("headphones").querySelector("span")!);
    vi.advanceTimersByTime(TRIGGERS.dwellMs - 1);
    expect(s.intent).not.toHaveBeenCalled();
    expect(s.hotspot).not.toHaveBeenCalled();
    expect(s.request).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(s.intent).toHaveBeenCalledWith("speaker");
    expect(s.request).toHaveBeenCalledWith("speaker");
    expect(s.hotspot.mock.calls).toEqual([
      ["headphones", "intent"],
      ["headphones", "visit"],
    ]);
    // Intent (the fetch) comes before the request that enqueues it.
    expect(s.intent.mock.invocationCallOrder[0]).toBeLessThan(
      s.request.mock.invocationCallOrder[0],
    );
    off();
  });

  it("a quick swipe (leaving before the dwell) sends no intent and no request", () => {
    const s = sink();
    const frame = scene();
    const off = wireTriggers(frame, s, { hoverOK: true });
    over(hit("headphones"));
    vi.advanceTimersByTime(100);
    over(frame); // onto the background
    vi.advanceTimersByTime(500);
    expect(s.intent).not.toHaveBeenCalled();
    expect(s.hotspot).not.toHaveBeenCalledWith("headphones", "intent");
    expect(s.request).not.toHaveBeenCalled();
    off();
  });

  it("hotspots without a reaction still report visits", () => {
    const s = sink();
    const off = wireTriggers(scene(), s, { hoverOK: true });
    over(hit("laptop"));
    vi.advanceTimersByTime(TRIGGERS.dwellMs);
    expect(s.hotspot).toHaveBeenCalledWith("laptop", "visit");
    expect(s.intent).not.toHaveBeenCalled();
    expect(s.request).not.toHaveBeenCalled();
    off();
  });

  it("queen-poster hover/focus: glance-up (S1a) after the dwell, plus the visit for the E2 egg", () => {
    expect(HOTSPOT_REACTIONS["queen-poster"]).toBe("glance-up");
    for (const how of ["hover", "focus"] as const) {
      const s = sink();
      const off = wireTriggers(scene(), s, { hoverOK: true });
      if (how === "hover") over(hit("queen-poster"));
      else hit("queen-poster").focus();
      vi.advanceTimersByTime(TRIGGERS.dwellMs - 1);
      expect(s.intent).not.toHaveBeenCalled(); // nothing before the dwell
      vi.advanceTimersByTime(1);
      expect(s.hotspot).toHaveBeenCalledWith("queen-poster", "intent");
      expect(s.intent).toHaveBeenCalledWith("glance-up");
      expect(s.hotspot).toHaveBeenCalledWith("queen-poster", "visit");
      expect(s.request).toHaveBeenCalledWith("glance-up");
      expect(s.request).toHaveBeenCalledTimes(1);
      off();
      document.body.innerHTML = "";
    }
  });

  it("headphones hover/focus: speaker groove (T6 v3, t1029s5606) after the dwell, plus the visit for the E2 egg", () => {
    expect(HOTSPOT_REACTIONS.headphones).toBe("speaker");
    expect(
      Object.entries(HOTSPOT_REACTIONS).filter(([, r]) => r === "speaker"),
    ).toEqual([["headphones", "speaker"]]);
    for (const how of ["hover", "focus"] as const) {
      const s = sink();
      const off = wireTriggers(scene(), s, { hoverOK: true });
      if (how === "hover") over(hit("headphones"));
      else hit("headphones").focus();
      vi.advanceTimersByTime(TRIGGERS.dwellMs - 1);
      expect(s.intent).not.toHaveBeenCalled(); // nothing before the dwell
      expect(s.hotspot).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      // intent (fetch) -> visit (egg) -> request (queue), in that order
      expect(s.hotspot.mock.calls).toEqual([
        ["headphones", "intent"],
        ["headphones", "visit"],
      ]);
      expect(s.intent.mock.calls).toEqual([["speaker"]]);
      expect(s.request.mock.calls).toEqual([["speaker"]]);
      expect(s.hotspot.mock.invocationCallOrder[1]).toBeLessThan(
        s.request.mock.invocationCallOrder[0],
      );
      off();
      document.body.innerHTML = "";
    }
  });

  it("phone hover/focus: the S5 phone check (v45 Option C, locked t1109u) after the dwell, intent -> visit -> request; the kill switch (hotspots without phone) sends nothing", () => {
    expect(HOTSPOT_REACTIONS.phone).toBe("phone");
    for (const how of ["hover", "focus"] as const) {
      const s = sink();
      const off = wireTriggers(scene(), s, { hoverOK: true });
      if (how === "hover") over(hit("phone").querySelector("span")!);
      else hit("phone").focus();
      vi.advanceTimersByTime(TRIGGERS.dwellMs - 1);
      expect(s.intent).not.toHaveBeenCalled(); // nothing before the dwell
      expect(s.request).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(s.hotspot.mock.calls).toEqual([
        ["phone", "intent"],
        ["phone", "visit"],
      ]);
      expect(s.intent.mock.calls).toEqual([["phone"]]);
      expect(s.request.mock.calls).toEqual([["phone"]]);
      off();
      document.body.innerHTML = "";
    }
    // FEATURE_HERO_S5_PHONE off (hero-reactions.ts drops the phone row): the
    // dwell still reports the visit, but no reaction is asked for or fetched.
    const { phone: _phone, ...withoutPhone } = HOTSPOT_REACTIONS;
    void _phone;
    const s = sink();
    const off = wireTriggers(scene(), s, {
      hoverOK: true,
      hotspots: withoutPhone,
    });
    over(hit("phone").querySelector("span")!);
    vi.advanceTimersByTime(TRIGGERS.dwellMs);
    expect(s.intent).not.toHaveBeenCalled();
    expect(s.request).not.toHaveBeenCalled();
    off();
  });

  it("poster then headphones (keyboard): two visits in order, glance-up then speaker, nothing extra", () => {
    const s = sink();
    const off = wireTriggers(scene(), s, { hoverOK: false });
    hit("queen-poster").focus();
    vi.advanceTimersByTime(TRIGGERS.dwellMs);
    hit("headphones").focus(); // focus moves inside the scene: no leave
    vi.advanceTimersByTime(TRIGGERS.dwellMs);
    expect(s.hotspot.mock.calls.filter(([, kind]) => kind === "visit")).toEqual(
      [
        ["queen-poster", "visit"],
        ["headphones", "visit"],
      ],
    );
    expect(s.hotspot).not.toHaveBeenCalledWith("", "leave");
    expect(s.request.mock.calls).toEqual([["glance-up"], ["speaker"]]);
    off();
  });

  it("queen-poster: a quick swipe (left before the dwell) requests nothing", () => {
    const s = sink();
    const off = wireTriggers(scene(), s, { hoverOK: true });
    over(hit("queen-poster"));
    vi.advanceTimersByTime(TRIGGERS.dwellMs / 2);
    over(hit("laptop"));
    vi.advanceTimersByTime(TRIGGERS.dwellMs);
    expect(s.intent).not.toHaveBeenCalledWith("glance-up");
    expect(s.request).not.toHaveBeenCalled();
    off();
  });

  it("only the poster triggers glance-up; S1b has no trigger (rotation only), T2 is a timer, not a hotspot", () => {
    expect(
      Object.entries(HOTSPOT_REACTIONS).filter(([, r]) => r === "glance-up"),
    ).toEqual([["queen-poster", "glance-up"]]);
    expect(Object.values(HOTSPOT_REACTIONS)).not.toContain("strong-bounce");
    expect(Object.values(HOTSPOT_REACTIONS)).not.toContain("doze");
    expect(Object.keys(TRIGGERS).sort()).toEqual([
      "dozeReaction",
      "dozeS",
      "dwellMs",
      "inViewRatio",
    ]);
    expect(TRIGGERS.dozeS).toBe(45);
    expect(TRIGGERS.dozeReaction).toBe("doze");
  });

  it("no hover intent on touch or on devices that cannot hover", () => {
    const s = sink();
    let off = wireTriggers(scene(), s, { hoverOK: true });
    over(hit("headphones"), "touch");
    off();
    off = wireTriggers(scene(), s, { hoverOK: false });
    over(hit("headphones"));
    vi.advanceTimersByTime(TRIGGERS.dwellMs);
    expect(s.intent).not.toHaveBeenCalled();
    expect(s.request).not.toHaveBeenCalled();
    off();
  });

  it("keyboard focus on a hotspot counts as intent, whatever the device", () => {
    const s = sink();
    const off = wireTriggers(scene(), s, { hoverOK: false });
    hit("headphones").focus();
    expect(s.intent).not.toHaveBeenCalled();
    vi.advanceTimersByTime(TRIGGERS.dwellMs);
    expect(s.intent).toHaveBeenCalledWith("speaker");
    expect(s.request).toHaveBeenCalledWith("speaker");
    off();
  });

  it("focus and pointer both out of the scene: leave", () => {
    const s = sink();
    const frame = scene();
    const off = wireTriggers(frame, s, { hoverOK: true });
    hit("queen-poster").focus();
    document.querySelector<HTMLElement>("#outside")!.focus();
    expect(s.hotspot).toHaveBeenCalledWith("", "leave");
    off();
  });

  describe("doze (T2 v3, locked t1066s5979): 45 s without input while the scene is visible", () => {
    let hidden = false;
    let cb: IntersectionObserverCallback = () => undefined;
    class FakeIO {
      constructor(c: IntersectionObserverCallback) {
        cb = c;
      }
      observe = vi.fn();
      disconnect = vi.fn();
    }
    const setup = () => {
      const s = sink();
      const win = Object.assign(Object.create(window), {
        IntersectionObserver: FakeIO,
        document,
        setTimeout: window.setTimeout.bind(window),
        clearTimeout: window.clearTimeout.bind(window),
        addEventListener: window.addEventListener.bind(window),
        removeEventListener: window.removeEventListener.bind(window),
      }) as Window;
      const off = wireTriggers(scene(), s, { hoverOK: false, win });
      const see = (r: number) =>
        cb(
          [{ intersectionRatio: r } as IntersectionObserverEntry],
          {} as never,
        );
      const vis = (h: boolean) => {
        hidden = h;
        document.dispatchEvent(new Event("visibilitychange"));
      };
      return { s, off, see, vis };
    };
    beforeEach(() => {
      hidden = false;
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => hidden,
      });
    });
    afterEach(() => Reflect.deleteProperty(document, "hidden"));

    it("requests the doze at 45 s of quiet, once per quiet period, and nothing else", () => {
      const { s, off, see } = setup();
      see(1);
      vi.advanceTimersByTime(44_999);
      expect(s.request).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(s.request).toHaveBeenCalledTimes(1);
      expect(s.request).toHaveBeenCalledWith("doze");
      vi.advanceTimersByTime(300_000); // no repeat in the same quiet period
      expect(s.request).toHaveBeenCalledTimes(1);
      // No idle bounce, no sip, no hover intent from the timers.
      expect(s.intent).not.toHaveBeenCalled();
      off();
    });

    it("any pointer, key, wheel or scroll input restarts the 45 s", () => {
      const { s, off } = setup();
      for (const type of [
        "pointermove",
        "pointerdown",
        "keydown",
        "wheel",
        "scroll",
      ]) {
        vi.advanceTimersByTime(44_999);
        expect(s.request).not.toHaveBeenCalled();
        window.dispatchEvent(new Event(type)); // restarts the 45 s
      }
      vi.advanceTimersByTime(44_999);
      expect(s.request).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(s.request).toHaveBeenCalledWith("doze");
      off();
    });

    it("a hidden tab or a scene scrolled out of view never dozes; coming back restarts a fresh 45 s (no return reaction)", () => {
      const { s, off, see, vis } = setup();
      vi.advanceTimersByTime(30_000);
      vis(true);
      vi.advanceTimersByTime(120_000);
      expect(s.request).not.toHaveBeenCalled();
      vis(false); // tab return: no return bounce, a fresh doze timer
      vi.advanceTimersByTime(44_999);
      expect(s.request).not.toHaveBeenCalled();
      see(0.2); // scrolled away: cancelled
      vi.advanceTimersByTime(120_000);
      expect(s.request).not.toHaveBeenCalled();
      see(0.6); // back in view: fresh 45 s
      vi.advanceTimersByTime(44_999);
      expect(s.request).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(s.request.mock.calls).toEqual([["doze"]]);
      off();
    });

    it("disposing clears the timer", () => {
      const { s, off } = setup();
      off();
      vi.advanceTimersByTime(120_000);
      expect(s.request).not.toHaveBeenCalled();
    });
  });

  it("scrolled out of view: leave (disarms the E2 egg); a hidden tab cancels a pending dwell", () => {
    const s = sink();
    let cb: IntersectionObserverCallback = () => undefined;
    class FakeIO {
      constructor(c: IntersectionObserverCallback) {
        cb = c;
      }
      observe = vi.fn();
      disconnect = vi.fn();
    }
    const win = Object.assign(Object.create(window), {
      IntersectionObserver: FakeIO,
      document,
    }) as Window;
    let hidden = false;
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => hidden,
    });
    const off = wireTriggers(scene(), s, { hoverOK: false, win });
    const io = {} as IntersectionObserver;
    const see = (r: number) =>
      cb([{ intersectionRatio: r } as IntersectionObserverEntry], io);
    see(1);
    see(0.2);
    expect(s.hotspot).toHaveBeenCalledWith("", "leave");
    hit("headphones").focus();
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(TRIGGERS.dwellMs);
    expect(s.intent).not.toHaveBeenCalled();
    off();
    Reflect.deleteProperty(document, "hidden");
  });
});
