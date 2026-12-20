// Hero media byte budgets (M8). Run any time (no build needed):
//   node scripts/ci/check-media.mjs [--budgets media-budgets.json] [--dir <clips>] [--manifest <json>|--no-manifest]
// Runs for the locked dusk set (budgets.dir) and then for each time-of-day phase
// in budgets.phases (budgets.dir/<phase>, manifest.phases.<phase>.clips), each on
// its own: a visit fetches one phase only. Checks every <name>.<av1|h264>.mp4 in the clip folder against its cap
// (base loop, reaction, or an explicit exception), that the files match the
// sizes recorded in hero-media.build.json (which the player's budget table
// is tested against), and that the worst-case visit fits the per-visit
// budget: every clip of a single-variant action, and the largest variant of
// a multi-variant one (`<action>.k<join>.<codec>.mp4`; intent fetch loads
// one variant per visit), plus any `reserved` group not installed yet (none
// now: the S5 phone check shipped on 20 Dec 2026 and its reserve row is gone). `staticWorstCase: "enforced"` (the setting since the
// 6 Dec 2026 budget raise) fails the build when that sum is over the cap;
// "runtime-gated" would make it an info line. It also models repeated
// hotspot hovers in one visit (review N1; S1a glances and T6 grooves): the player's runtime budget
// fetches a variant only while every single-clip action (the E2 egg nod)
// still fits beside it (budget.canFetchKeeping), so the runtime total,
// under any number of hovers in the worst (largest-first) order or one
// family before the other, with the egg before or after them, must never
// exceed the per-visit cap. Exits 1 on any failure.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const budgets = JSON.parse(
  readFileSync(arg("--budgets") ?? "media-budgets.json", "utf8"),
);
const baseDir = arg("--dir") ?? budgets.dir;
const manifestPath = args.includes("--no-manifest")
  ? null
  : (arg("--manifest") ?? budgets.manifest);
const manifestJson =
  manifestPath && existsSync(manifestPath)
    ? JSON.parse(readFileSync(manifestPath, "utf8"))
    : null;

const kB = (b) => (b / 1000).toFixed(1) + " kB";
const rows = [];
let failed = false;
const globalReport = (ok, msg) => {
  if (!ok) failed = true;
  rows.push(`${ok ? "ok  " : "FAIL"} ${msg}`);
};

/**
 * One clip pack: the locked dusk set (budgets.dir, manifest.clips) or one
 * time-of-day phase (budgets.dir/<phase>, manifest.phases.<phase>.clips). Each
 * is checked on its own against the per-clip caps and the per-visit budget,
 * because a visit fetches the clips of exactly one phase.
 */
const checkPack = (label, dir, manifest) => {
  const tag = label === "dusk" ? "" : `[${label}] `;
  const report = (ok, msg) => globalReport(ok, tag + msg);
  const info = (msg) => rows.push(`info ${tag}${msg}`);
  const files = readdirSync(dir).filter((f) => /\.(av1|h264)\.mp4$/.test(f));
  if (!files.length) {
    console.error(`No clips found in ${dir}`);
    process.exit(1);
  }
  if (label !== "dusk")
    report(
      files.length === 64,
      `${files.length} clips in ${dir} (every phase ships the same 64 as dusk)`,
    );
  // Worst case per codec: the largest file of each action group.
  const worst = { av1: new Map(), h264: new Map() };
  // Every clip per codec and group (for the multi-glance model).
  const clips = { av1: new Map(), h264: new Map() };
  // Variant names: <action>.k<join>[.<sha8>] (variants.py adds the content hash).
  const groupOf = (name) => name.replace(/[._-]k\d+(\.[0-9a-f]{8})?$/, "");
  for (const f of files.sort()) {
    const [, name, codec] = f.match(/^(.+)\.(av1|h264)\.mp4$/);
    const bytes = statSync(path.join(dir, f)).size;
    const g = groupOf(name);
    worst[codec].set(g, Math.max(worst[codec].get(g) ?? 0, bytes));
    clips[codec].set(g, [...(clips[codec].get(g) ?? []), { name, bytes }]);
    const exc = budgets.exceptions?.[name];
    const role = budgets.roles?.[name] ?? "reaction";
    const cap = exc?.[codec] ?? budgets.caps[role][codec];
    const why = exc ? `exception: ${exc.reason}` : role;
    report(bytes <= cap, `${f}: ${kB(bytes)} / ${kB(cap)} (${why})`);
    if (manifest) {
      const m = manifest[f]?.bytes;
      report(
        m === bytes,
        `${f}: matches hero-media.build.json (${m ?? "missing"} B)`,
      );
    }
  }
  // Reserved headroom for an action that is wired in the plan but not shipped
  // yet (the S5 phone check was one until 20 Dec 2026): media-budgets.json
  // `reserved.<group>`. It counts toward the static worst case until a clip
  // group of that name is installed, so locking an action can't push the visit
  // over the cap unnoticed.
  const reservedFor = (codec) =>
    Object.entries(worst[codec].size ? (budgets.reserved ?? {}) : {})
      .filter(([g]) => !worst[codec].has(g))
      .map(([g, r]) => [g, r[codec] ?? 0]);
  for (const codec of ["av1", "h264"]) {
    const cap = budgets.visitBudget[codec];
    const reserved = reservedFor(codec);
    const total =
      [...worst[codec].values()].reduce((a, b) => a + b, 0) +
      reserved.reduce((a, [, b]) => a + b, 0);
    const msg =
      `worst-case ${codec} visit (base + one variant per action` +
      `${reserved.length ? ` + reserved ${reserved.map(([g, b]) => `${g} ${kB(b)}`).join(", ")}` : ""}): ` +
      `${kB(total)} / ${kB(cap)}`;
    if (total > cap && budgets.staticWorstCase === "runtime-gated") {
      // Opt-in (media-budgets.json): once the actions together are bigger than
      // a visit, the sum is no longer an invariant. The runtime gate
      // (budget.ts canFetch, the player's fetchReactionClip) refuses a clip
      // that doesn't fit, and the multi-hover model below, which fails the
      // build, proves a visit never goes over the cap. Not the setting since
      // the 6 Dec 2026 budget raise ("enforced": the sum must fit).
      info(`${msg} (over: runtime-gated, see the multi-hover checks)`);
    } else report(total <= cap, msg);
  }
  // Multi-hover runtime model (mirrors app/scene/hero/budget.ts and the
  // player's fetchReactionClip). Base and single-clip groups (the egg nod)
  // are the reserve; multi-variant groups (S1a, T6) are the hotspot hovers.
  const GLANCE_ROUNDS = 4; // every variant asked for 4 times over: >> any visit
  for (const codec of ["av1", "h264"]) {
    const cap = budgets.visitBudget[codec];
    const groups = [...clips[codec].entries()];
    const isBase = ([, c]) => c.some((x) => budgets.roles?.[x.name] === "base");
    const base = groups.filter(isBase);
    const single = groups.filter((g) => g[1].length === 1 && !isBase(g));
    const multi = groups.filter(([, c]) => c.length > 1);
    if (!multi.length) continue;
    const reserve = single.map(([, c]) => c[0]);
    const bySize = (a, b) => b.bytes - a.bytes;
    // Orders: every variant largest first, and each family (largest first)
    // ahead of the others.
    const orders = [
      ["largest first", multi.flatMap(([, c]) => c).sort(bySize)],
      ...multi.map(([g]) => [
        `${g} first`,
        [
          ...clips[codec].get(g).slice().sort(bySize),
          ...multi
            .filter(([h]) => h !== g)
            .flatMap(([, c]) => c)
            .sort(bySize),
        ],
      ]),
    ];
    for (const [order, glances] of orders)
      for (const eggFirst of [false, true]) {
        const fetched = new Set();
        let spent = 0;
        let peak = 0;
        const charge = (c) => {
          if (fetched.has(c.name)) return;
          fetched.add(c.name);
          spent += c.bytes;
          peak = Math.max(peak, spent);
        };
        const cost = (c) => (fetched.has(c.name) ? 0 : c.bytes);
        base.forEach(([, c]) => c.forEach(charge));
        const egg = () =>
          reserve.forEach((r) => spent + cost(r) <= cap && charge(r));
        if (eggFirst) egg();
        let n = 0;
        for (let round = 0; round < GLANCE_ROUNDS; round++)
          for (const c of glances) {
            const keep = reserve.reduce((a, r) => a + cost(r), 0);
            if (spent + cost(c) + keep <= cap) {
              if (!fetched.has(c.name)) n++;
              charge(c);
            }
          }
        const eggFits = reserve.every((r) => spent + cost(r) <= cap);
        if (!eggFirst) egg();
        const when = eggFirst ? "egg first" : "egg after";
        const per = multi
          .map(
            ([g, c]) => `${g} ${c.filter((x) => fetched.has(x.name)).length}`,
          )
          .join(", ");
        report(
          peak <= cap && eggFits && reserve.every((r) => fetched.has(r.name)),
          `multi-hover ${codec} visit (${GLANCE_ROUNDS}x every variant, ${order}, ${when}): ` +
            `${n} variant(s) [${per}] + ${reserve.map((r) => r.name).join(", ")} fetched, runtime peak ${kB(peak)} / ${kB(cap)}`,
        );
        report(
          n >= 1,
          `multi-hover ${codec} (${order}, ${when}): at least one hover fits`,
        );
      }
    // Without the egg reserve one more glance would fit and starve the egg,
    // and fetching every variant would not fit at all: the gate is load-bearing.
    const all = base
      .flatMap(([, c]) => c)
      .concat(
        multi.flatMap(([, c]) => c),
        reserve,
      );
    const everything = all.reduce((a, c) => a + c.bytes, 0);
    info(
      `every clip in one visit (no runtime gate) ${codec}: ${kB(everything)} / ${kB(cap)}${everything > cap ? " (over: the runtime gate is what keeps a visit inside the cap)" : ""}`,
    );
  }
};

checkPack("dusk", baseDir, manifestJson?.clips ?? null);
// An explicit --dir checks that folder only (the fixtures); phases are the shipped tree's.
for (const phase of arg("--dir") ? [] : (budgets.phases ?? [])) {
  const dir = path.join(baseDir, phase);
  if (!existsSync(dir)) {
    globalReport(false, `[${phase}] clip folder ${dir} is missing`);
    continue;
  }
  const clips = manifestJson
    ? (manifestJson.phases?.[phase]?.clips ?? null)
    : null;
  if (manifestJson && !clips)
    globalReport(false, `[${phase}] missing from hero-media.build.json phases`);
  checkPack(phase, dir, clips);
}
console.log(rows.join("\n"));
process.exit(failed ? 1 : 0);
