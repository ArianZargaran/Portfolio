/**
 * Opt-in ambient soundscape engine (lazy chunk: scene-sound.tsx import()s it
 * only on the visitor's first click of the sound toggle, so no AudioContext
 * exists and nothing here is fetched before that click).
 *
 * Everything is synthesised with the Web Audio API: zero audio files, an
 * infinite non-repeating texture, a tiny footprint. Layers:
 * - room: warm indoor air, brown noise through a low-pass, slowly breathing,
 *   warmer and quieter at dusk / night;
 * - keys: very soft, occasional muted mechanical-keyboard taps in short
 *   irregular bursts with long pauses;
 * - cloudy: a softer hush plus a gentle low breeze rumble on the window;
 * - rain: muffled rain against the glass, brown + pink noise through low-pass
 *   and resonant band-pass filters with slow swells, plus soft droplet taps;
 * - storm: a fuller rain bed and rare, very distant low-passed thunder rolls.
 * Every level change is a smooth ramp (no clicks or pops).
 */

export type SoundWeather =
  | "clear"
  | "cloudy"
  | "rain"
  | "storm"
  | "snow"
  | "fog";

export interface Soundscape {
  /** User intent: sound on / muted. Ramps the master over ~0.8 s. */
  setEnabled(on: boolean): void;
  /** Weather and time of day; layers crossfade over ~0.9 s. */
  setScene(weather: string, phase: string): void;
  /** Hero pause: fades out and suspends; resumes if still enabled. */
  setFrozen(frozen: boolean): void;
  /** Background tab: fades out and suspends; resumes when visible. */
  setHidden(hidden: boolean): void;
  /** Stops timers, ramps down and closes the context. */
  dispose(): void;
  readonly context: BaseAudioContext;
}

export interface SoundscapeOptions {
  weather?: string;
  phase?: string;
  /** Seconds of audio time to pre-schedule (offline rendering). */
  preSchedule?: number;
  seed?: number;
}

const RAMP = 0.8;
const XFADE = 0.9;

/** Layer levels per weather: [room, cloudy breeze, rain, drops, keys]. */
const LEVELS: Record<string, [number, number, number, number, number]> = {
  clear: [0.12, 0, 0, 0, 0.3],
  cloudy: [0.08, 0.09, 0, 0, 0.26],
  rain: [0.05, 0, 0.21, 0.08, 0.22],
  storm: [0.045, 0.05, 0.26, 0.1, 0.2],
  snow: [0.08, 0.04, 0, 0, 0.26],
  fog: [0.08, 0.04, 0, 0, 0.26],
};
/** Phase tone: [room low-pass Hz, room level scale]. */
const TONE: Record<string, [number, number]> = {
  dawn: [240, 0.9],
  morning: [320, 1],
  noon: [340, 1],
  afternoon: [320, 1],
  "golden-hour": [280, 0.95],
  dusk: [230, 0.88],
  night: [200, 0.8],
};

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

function noiseBuffer(
  ctx: BaseAudioContext,
  kind: "pink" | "brown",
  rand: () => number,
) {
  const len = Math.floor(ctx.sampleRate * 4);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0,
    b6 = 0,
    last = 0;
  for (let i = 0; i < len; i++) {
    const w = rand() * 2 - 1;
    if (kind === "brown") {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else {
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  }
  // Crossfade the loop seam and remove any DC offset.
  const fade = Math.floor(ctx.sampleRate * 0.05);
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    d[i] = d[i] * t + d[len - fade + i] * (1 - t);
  }
  let mean = 0;
  for (let i = 0; i < len; i++) mean += d[i];
  mean /= len;
  for (let i = 0; i < len; i++) d[i] -= mean;
  return buf;
}

export function createSoundscape(
  ctx: BaseAudioContext,
  opts: SoundscapeOptions = {},
): Soundscape {
  const rand = rng(opts.seed ?? 0x5eed);
  const pink = noiseBuffer(ctx, "pink", rand);
  const brown = noiseBuffer(ctx, "brown", rand);
  const sources: AudioScheduledSourceNode[] = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const loop = (buf: AudioBuffer) => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start(0, rand() * 3);
    sources.push(s);
    return s;
  };
  const filter = (type: BiquadFilterType, freq: number, q = 0.707) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  };
  const gain = (v: number) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };
  /** Slow sine LFO adding +/- depth to a param. */
  const lfo = (param: AudioParam, hz: number, depth: number) => {
    const o = ctx.createOscillator();
    o.frequency.value = hz;
    const d = gain(depth);
    o.connect(d).connect(param);
    o.start(0);
    sources.push(o);
  };
  const chain = (...nodes: AudioNode[]) => {
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  };

  // Master: user on/off, and the pause / hidden duck.
  const master = gain(opts.preSchedule ? 1 : 0);
  const duck = gain(1);
  // Gentle safety limiter: keeps peaks well below full scale.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 6;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.005;
  limiter.release.value = 0.25;
  chain(master, duck, limiter, ctx.destination);

  // Room air.
  const roomLp = filter("lowpass", 240);
  const roomHp = filter("highpass", 35);
  const roomBreath = gain(1);
  const gRoom = gain(0);
  chain(loop(brown), roomHp, roomLp, roomBreath, gRoom, master);
  lfo(roomBreath.gain, 0.06, 0.25);

  // Cloudy: soft breeze rumble against the window.
  const breezeSwell = gain(1);
  const gBreeze = gain(0);
  chain(
    loop(brown),
    filter("lowpass", 140),
    filter("highpass", 30),
    breezeSwell,
    gBreeze,
    master,
  );
  lfo(breezeSwell.gain, 0.045, 0.45);

  // Rain against glass: low body + mid "patter" band, each swelling slowly.
  const rainBodySwell = gain(1);
  const rainMidSwell = gain(1);
  const gRain = gain(0);
  chain(
    loop(brown),
    filter("highpass", 60),
    filter("lowpass", 520),
    rainBodySwell,
    gRain,
  );
  chain(
    loop(pink),
    filter("bandpass", 1500, 0.6),
    filter("lowpass", 3200),
    gain(0.9),
    rainMidSwell,
    gRain,
  );
  gRain.connect(master);
  lfo(rainBodySwell.gain, 0.07, 0.3);
  lfo(rainMidSwell.gain, 0.11, 0.35);

  const gDrops = gain(0);
  gDrops.connect(master);
  const gKeys = gain(0);
  gKeys.connect(master);
  const gThunder = gain(1);
  gThunder.connect(master);

  let weather = opts.weather ?? "clear";
  let phase = opts.phase ?? "dusk";
  let enabled = false;
  let frozen = false;
  let hidden = false;
  let disposed = false;

  const ramp = (p: AudioParam, v: number, t: number, tc: number) => {
    p.cancelScheduledValues(t);
    p.setTargetAtTime(v, t, tc / 3);
  };

  const applyScene = (first = false) => {
    const t = ctx.currentTime;
    const [room, breeze, rain, drops, keys] = LEVELS[weather] ?? LEVELS.clear;
    const [lp, scale] = TONE[phase] ?? TONE.dusk;
    const set = (p: AudioParam, v: number) =>
      first ? (p.value = v) : ramp(p, v, t, XFADE);
    set(gRoom.gain, room * scale);
    set(gBreeze.gain, breeze);
    set(gRain.gain, rain);
    set(gDrops.gain, drops);
    set(gKeys.gain, keys);
    set(gThunder.gain, weather === "storm" ? 1 : 0);
    if (first) roomLp.frequency.value = lp;
    else ramp(roomLp.frequency, lp, t, XFADE);
  };
  applyScene(true);

  /** One short filtered tap (droplet on glass or key press). */
  const tap = (
    at: number,
    out: AudioNode,
    buf: AudioBuffer,
    type: BiquadFilterType,
    freq: number,
    q: number,
    peak: number,
    decay: number,
  ) => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    const f = filter(type, freq, q);
    const g = gain(0);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0005, at + decay);
    chain(s, f, g, out);
    s.start(at, rand() * 3);
    s.stop(at + decay + 0.02);
  };

  /** Soft woody body of a muted key press: a short low sine "thock". */
  const thock = (at: number, peak: number) => {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(170 + rand() * 70, at);
    o.frequency.exponentialRampToValueAtTime(110, at + 0.05);
    const g = gain(0);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0005, at + 0.06);
    chain(o, g, gKeys);
    o.start(at);
    o.stop(at + 0.08);
  };

  // Event scheduling on the audio clock (works live and offline).
  let nextDrop = 0.5;
  let nextBurst = 2.5;
  let nextThunder = 4;
  const scheduleUntil = (until: number) => {
    const wet = weather === "rain" || weather === "storm";
    while (nextDrop < until) {
      if (wet)
        tap(
          nextDrop,
          gDrops,
          pink,
          "bandpass",
          2200 + rand() * 2600,
          4 + rand() * 4,
          0.25 + rand() * 0.45,
          0.03 + rand() * 0.05,
        );
      nextDrop += 0.08 + rand() * (weather === "storm" ? 0.3 : 0.55);
    }
    while (nextBurst < until) {
      // A short burst of 3-9 taps, then a long pause.
      let at = nextBurst;
      const n = 3 + Math.floor(rand() * 7);
      for (let i = 0; i < n; i++) {
        tap(
          at,
          gKeys,
          pink,
          "bandpass",
          700 + rand() * 900,
          2.5,
          0.5 + rand() * 0.4,
          0.045,
        );
        tap(at, gKeys, pink, "highpass", 2500, 0.7, 0.08, 0.015);
        thock(at, 0.35 + rand() * 0.3);
        at += 0.09 + rand() * 0.16;
      }
      nextBurst = at + 6 + rand() * 10;
    }
    while (nextThunder < until) {
      if (weather === "storm") {
        const len = 3.5 + rand() * 2.5;
        const s = ctx.createBufferSource();
        s.buffer = brown;
        s.loop = true;
        const g = gain(0);
        const peak = 0.35 + rand() * 0.25;
        g.gain.setValueAtTime(0, nextThunder);
        g.gain.linearRampToValueAtTime(peak, nextThunder + 0.9 + rand() * 0.6);
        g.gain.linearRampToValueAtTime(peak * 0.55, nextThunder + len * 0.55);
        g.gain.linearRampToValueAtTime(peak * 0.8, nextThunder + len * 0.7);
        g.gain.linearRampToValueAtTime(0, nextThunder + len);
        chain(s, filter("lowpass", 85), filter("highpass", 25), g, gThunder);
        s.start(nextThunder, rand() * 2);
        s.stop(nextThunder + len + 0.05);
      }
      nextThunder += 9 + rand() * 8;
    }
  };

  let ticker: ReturnType<typeof setInterval> | undefined;
  if (opts.preSchedule) {
    scheduleUntil(opts.preSchedule);
  } else {
    scheduleUntil(ctx.currentTime + 2);
    ticker = setInterval(() => scheduleUntil(ctx.currentTime + 2), 700);
  }

  const live = ctx as AudioContext;
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  };
  const clearTimers = () => {
    timers.forEach(clearTimeout);
    timers.clear();
  };

  const update = () => {
    if (disposed || opts.preSchedule) return;
    clearTimers();
    const audible = enabled && !frozen && !hidden;
    const t = ctx.currentTime;
    if (audible) {
      if (live.state === "suspended")
        void live.resume?.().catch(() => undefined);
      ramp(duck.gain, 1, t, RAMP);
      ramp(master.gain, 1, t, RAMP);
    } else {
      ramp(duck.gain, enabled ? 0 : 1, t, 0.6);
      if (!enabled) ramp(master.gain, 0, t, RAMP);
      // Suspend once the fade has finished, if still inaudible.
      later(() => {
        if (
          !disposed &&
          !(enabled && !frozen && !hidden) &&
          live.state === "running"
        )
          void live.suspend?.().catch(() => undefined);
      }, 1100);
    }
  };

  return {
    context: ctx,
    setEnabled(on) {
      enabled = on;
      update();
    },
    setScene(w, p) {
      if (w === weather && p === phase) return;
      weather = w;
      phase = p;
      applyScene();
    },
    setFrozen(f) {
      if (f === frozen) return;
      frozen = f;
      update();
    },
    setHidden(h) {
      if (h === hidden) return;
      hidden = h;
      update();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (ticker) clearInterval(ticker);
      clearTimers();
      const t = ctx.currentTime;
      ramp(master.gain, 0, t, 0.3);
      later(() => {
        sources.forEach((s) => {
          try {
            s.stop();
          } catch {
            /* already stopped */
          }
        });
        if (typeof live.close === "function" && live.state !== "closed")
          void live.close().catch(() => undefined);
      }, 350);
    },
  };
}

type Ctor = new () => AudioContext;

/** Creates the live engine from a user gesture; null if Web Audio is missing. */
export function createLiveSoundscape(
  opts: SoundscapeOptions = {},
): Soundscape | null {
  const w = globalThis as unknown as {
    AudioContext?: Ctor;
    webkitAudioContext?: Ctor;
  };
  const C = w.AudioContext ?? w.webkitAudioContext;
  if (!C) return null;
  try {
    return createSoundscape(new C(), opts);
  } catch {
    return null;
  }
}
