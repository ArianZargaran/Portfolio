export interface FieldCanvas {
  clientWidth: number;
  clientHeight: number;
  width: number;
  height: number;
}

export interface FieldEnvironment {
  devicePixelRatio: () => number;
  observeResize?: (callback: () => void) => () => void;
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** The original Murmuration simulation, shared by the worker and fallback. */
export function startMurmuration(
  canvas: FieldCanvas,
  ctx: Context,
  env: FieldEnvironment,
  reduced: boolean,
) {
  const STOPS = ["#16255f", "#5c1cb4", "#c81f63", "#e8642f", "#e8a25a"];
  const BG = "#07060a";
  const STEPS = 26;
  const INK = 0.3;

  // 2D gradient noise on an integer hash: no permutation table to carry.
  const GN = 16;
  const GX = new Float32Array(GN);
  const GY = new Float32Array(GN);
  for (let i = 0; i < GN; i++) {
    const a = (i / GN) * Math.PI * 2;
    GX[i] = Math.cos(a);
    GY[i] = Math.sin(a);
  }
  function grad(ix: number, iy: number, seed: number) {
    let k =
      Math.imul(ix, 0x27d4eb2d) ^
      Math.imul(iy, 0x165667b1) ^
      Math.imul(seed, 0x9e3779b1);
    k = Math.imul(k ^ (k >>> 15), 0x85ebca6b);
    k ^= k >>> 13;
    return Math.imul(k, 0xc2b2ae35) >>> 28;
  }
  function noise2(x: number, y: number, seed: number) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const g00 = grad(ix, iy, seed);
    const g10 = grad(ix + 1, iy, seed);
    const g01 = grad(ix, iy + 1, seed);
    const g11 = grad(ix + 1, iy + 1, seed);
    const n00 = GX[g00] * fx + GY[g00] * fy;
    const n10 = GX[g10] * (fx - 1) + GY[g10] * fy;
    const n01 = GX[g01] * fx + GY[g01] * (fy - 1);
    const n11 = GX[g11] * (fx - 1) + GY[g11] * (fy - 1);
    const p = n00 + u * (n10 - n00);
    const q = n01 + u * (n11 - n01);
    return (p + v * (q - p)) * 1.4;
  }

  function mix(c0: number[], c1: number[], f: number) {
    return [
      Math.round(c0[0] + (c1[0] - c0[0]) * f),
      Math.round(c0[1] + (c1[1] - c0[1]) * f),
      Math.round(c0[2] + (c1[2] - c0[2]) * f),
    ];
  }
  const rgb = STOPS.map((s) => {
    const n = parseInt(s.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  });
  const COLORS: string[] = [];
  for (let s = 0; s < STEPS; s++) {
    const t = (s / (STEPS - 1)) * (rgb.length - 1);
    const lo = Math.min(Math.floor(t), rgb.length - 2);
    const c = mix(rgb[lo], rgb[lo + 1], t - lo);
    COLORS.push(`rgba(${c[0]},${c[1]},${c[2]},${INK})`);
  }

  let W = 0;
  let H = 0;
  let dpr = 1;
  let N = 0;
  let px: Float32Array = new Float32Array(0);
  let py: Float32Array = new Float32Array(0);
  let qx: Float32Array = new Float32Array(0);
  let qy: Float32Array = new Float32Array(0);
  let age: Float32Array = new Float32Array(0);
  let life: Float32Array = new Float32Array(0);
  let rate: Float32Array = new Float32Array(0);
  let stray: Float32Array = new Float32Array(0);
  let bucket: Uint16Array = new Uint16Array(0);
  let order: Uint32Array = new Uint32Array(0);
  const counts = new Int32Array(STEPS);
  const cursor = new Int32Array(STEPS);

  function centreY(x: number) {
    return H * (0.5 + 0.13 * Math.sin((x / W) * 2.2 - 0.6));
  }
  function slope(x: number) {
    return ((H * 0.13 * 2.2) / W) * Math.cos((x / W) * 2.2 - 0.6);
  }
  function bell() {
    return Math.random() + Math.random() - 1;
  }

  function spawn(i: number, seed: boolean) {
    const x = Math.random() * W * 1.2 - W * 0.1;
    px[i] = qx[i] = x;
    py[i] = qy[i] = centreY(x) + bell() * H * 0.23;
    life[i] = 1.1 + Math.random() * 3.5;
    age[i] = seed ? Math.random() * life[i] : 0;
    rate[i] = 0.75 + Math.random() * 0.5;
    stray[i] = Math.random() * 2 - 1;
  }

  function size() {
    const w = canvas!.clientWidth;
    const h = canvas!.clientHeight;
    if (!w || !h || (w === W && h === H)) return;
    W = w;
    H = h;
    dpr = Math.min(env.devicePixelRatio() || 1, 2);
    canvas!.width = Math.round(W * dpr);
    canvas!.height = Math.round(H * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx!.lineCap = "round";
    ctx!.fillStyle = BG;
    ctx!.fillRect(0, 0, W, H);

    N = Math.min(26000, Math.round((W * H) / 34));
    px = new Float32Array(N);
    py = new Float32Array(N);
    qx = new Float32Array(N);
    qy = new Float32Array(N);
    age = new Float32Array(N);
    life = new Float32Array(N);
    rate = new Float32Array(N);
    stray = new Float32Array(N);
    bucket = new Uint16Array(N);
    order = new Uint32Array(N);
    for (let i = 0; i < N; i++) spawn(i, true);
  }

  let t = 0;
  let last = 0;
  const speed = 250;
  const ns = 0.0035;

  function step(dt: number) {
    if (!W || !H) return;
    t += dt * 6 * speed * ns;
    ctx!.globalAlpha = Math.min(1 - Math.exp(-1.6 * dt), 1);
    ctx!.fillStyle = BG;
    ctx!.fillRect(0, 0, W, H);
    ctx!.globalAlpha = 1;

    counts.fill(0);
    const half = H * 0.23;

    for (let i = 0; i < N; i++) {
      const x = px[i];
      const y = py[i];
      const ax = (x * 0.8776 - y * 0.4794) * ns;
      const ay = (x * 0.4794 + y * 0.8776) * ns;
      const dx = (x * 0.7756 + y * 0.6312) * ns;
      const dy = (-x * 0.6312 + y * 0.7756) * ns;
      const n1 = (noise2(ax + t, ay, 0) + noise2(dx - t, dy, 7)) * 0.707;
      const n2 = noise2(x * ns * 2.7 - t * 1.9, y * ns * 2.7 + t * 0.7, 101);
      const wob = (n1 + n2 * 0.45) / 1.45;

      const lifeT = age[i] / life[i];
      const d = stray[i];
      const ang =
        Math.atan(slope(x)) +
        wob * 1.15 +
        d * d * d * 2.4 * 0.35 * lifeT * lifeT;

      const edge = Math.min(Math.abs(y - centreY(x)) / half, 1.4);
      const sp = speed * rate[i] * (0.3 + edge * 1.25);

      qx[i] = x;
      qy[i] = y;
      const nx = x + Math.cos(ang) * sp * dt;
      const ny = y + Math.sin(ang) * sp * dt;
      px[i] = nx;
      py[i] = ny;
      age[i] += dt;

      if (
        age[i] >= life[i] ||
        nx > W * 1.08 ||
        nx < -W * 0.12 ||
        ny < -H * 0.2 ||
        ny > H * 1.2
      ) {
        spawn(i, false);
        bucket[i] = 65535;
        continue;
      }
      let ci = ((nx / W) * STEPS + (Math.random() - 0.5) * 4) | 0;
      if (ci < 0) ci = 0;
      else if (ci >= STEPS) ci = STEPS - 1;
      bucket[i] = ci;
      counts[ci]++;
    }

    let acc = 0;
    for (let b = 0; b < STEPS; b++) {
      cursor[b] = acc;
      acc += counts[b];
    }
    for (let j = 0; j < N; j++) {
      const bk = bucket[j];
      if (bk !== 65535) order[cursor[bk]++] = j;
    }

    ctx!.lineWidth = 1;
    for (let c2 = 0; c2 < STEPS; c2++) {
      const n = counts[c2];
      if (!n) continue;
      const end = cursor[c2];
      ctx!.strokeStyle = COLORS[c2];
      ctx!.beginPath();
      for (let k = end - n; k < end; k++) {
        const m = order[k];
        ctx!.moveTo(qx[m], qy[m]);
        ctx!.lineTo(px[m], py[m]);
      }
      ctx!.stroke();
    }
  }

  let raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    size();
    if (!W || !H) return;
    const now = performance.now();
    if (!last) last = now;
    const el = (now - last) / 1000;
    last = now;
    if (el <= 0) return;
    step(Math.min(el, 1 / 30));
  }

  let stopObserving: (() => void) | undefined;
  let settle: (() => void) | undefined;

  if (reduced) {
    // Settle to a still frame rather than animating.
    settle = () => {
      const before = W;
      size();
      if (!W || !H || W === before) return;
      for (let g = 0; g < 220; g++) step(1 / 60);
    };
    stopObserving = env.observeResize?.(settle);
    settle();
  } else {
    size();
    raf = requestAnimationFrame(frame);
  }

  return {
    resize: () => {
      if (settle) settle();
      else size();
    },
    stop: () => {
      if (raf) cancelAnimationFrame(raf);
      stopObserving?.();
    },
  };
}
