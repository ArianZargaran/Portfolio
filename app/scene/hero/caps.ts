/**
 * Hero byte numbers the always-loaded scene chunk needs (the network gate,
 * net-gate.ts), kept apart from the clip registry so that importing them
 * never pulls a clip URL or the registry into the first-paint path
 * (docs/hero-player.md, "Code split").
 */

export type Codec = "av1" | "h264";

/**
 * Per-visit hero media cap. PLAN v3.3 §4 set 750 / 970 KiB (768,000 /
 * 993,280 B); Ari raised it on 6 Dec 2026 ("turn on the bounce preload and
 * raise the visit budget so the clips can play") to 932 KiB AV1 (954,368 B)
 * and 1196 KiB H.264 (1,224,704 B). That is the static worst case rounded up
 * to a whole KiB: typing + the largest variant of the nod, S1a, S1b, T2 and
 * T6 (834,098 B AV1 / 1,094,250 B H.264) + the S5 phone check reserve (v28
 * maxima, 119,520 / 130,013 B) = 953,618 / 1,224,263 B. S5 is now locked and
 * shipped (20 Dec 2026, Option C v45: largest 116,864 / 129,496 B), so the
 * real sum is 950,962 / 1,223,746 B and the budget was NOT raised.
 * Keep it equal to `visitBudget` in media-budgets.json (a test pins both);
 * check:media derives the sums. budget.ts enforces it per clip.
 */
export const VISIT_BUDGET_BYTES: Record<Codec, number> = {
  av1: 932 * 1024,
  h264: 1196 * 1024,
};

/** Typing loop file sizes (media-files.test.ts keeps them equal to hero-media.build.json). */
export const TYPING_BYTES: Record<Codec, number> = {
  av1: 332_028,
  h264: 442_525,
};
