/**
 * Feature flags. Values come from env on the server and reach the client only
 * through the root loader. Every flag defaults to OFF, except
 * FEATURE_HERO_ROTATION_PREFETCH, which Ari turned ON on 6 Dec 2026 (set it
 * to 0/false/off to switch it back off).
 *
 *   FEATURE_SKILLS_CHAT=1   /skills page, its nav entry and POST /api/chat.
 *                           Paused for the launch (Arian, 2026-10-13); code kept.
 *   (F4, the "Click to pause" hint flag, is gone with click-to-pause:
 *   Ari, Nov 21 2026.)
 *   FEATURE_HERO_PAUSE_LINK=1   F5: a "Pause animations" control below the scene
 *                           that toggles the same freeze state (pending Ari).
 *   FEATURE_HERO_ROTATION_PREFETCH  ON by default (Ari, 2026-12-06: "turn on the
 *                           bounce preload"). The auto-rotation fetches its
 *                           next clip 6 s ahead, so the locked S1b bounce
 *                           plays in cycle 2. =0/false/off: hero media is
 *                           fetched only on intent or a trigger and the
 *                           rotation clips are skipped.
 *   FEATURE_HERO_ROTATION_NOD=1  Keep the nod (E2) in the draft auto-rotation.
 *                           Off: PLAN §3 removed it (Ari, Q3). Review N1.
 *   FEATURE_HERO_S5_PHONE=1  The phone hotspot plays the S5 reach (v1). S5 is NOT
 *                           locked (Ari has to see it first), so it is off.
 */
export interface Features {
  skillsChat: boolean;
  heroPauseLink: boolean;
  heroRotationPrefetch: boolean;
  heroRotationNod: boolean;
  heroS5Phone: boolean;
}

const truthy = (v: string | undefined) =>
  /^(1|true|on|yes)$/i.test((v ?? "").trim());

/** A flag that is ON unless the env value says off (unset or blank = on). */
const onUnlessOff = (v: string | undefined) =>
  !/^(0|false|off|no)$/i.test((v ?? "").trim());

export function readFeatures(
  env: Record<string, string | undefined> = process.env,
): Features {
  return {
    skillsChat: truthy(env.FEATURE_SKILLS_CHAT),
    heroPauseLink: truthy(env.FEATURE_HERO_PAUSE_LINK),
    heroRotationPrefetch: onUnlessOff(env.FEATURE_HERO_ROTATION_PREFETCH),
    heroRotationNod: truthy(env.FEATURE_HERO_ROTATION_NOD),
    heroS5Phone: truthy(env.FEATURE_HERO_S5_PHONE),
  };
}

export const DEFAULT_FEATURES: Features = {
  skillsChat: false,
  heroPauseLink: false,
  heroRotationPrefetch: true,
  heroRotationNod: false,
  heroS5Phone: false,
};

/** 404 for a route whose feature is off (thrown from loaders/actions). */
export function featureNotFound(): Response {
  return new Response("Not Found", { status: 404 });
}
