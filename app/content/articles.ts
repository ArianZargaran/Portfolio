/**
 * /articles — the notebook. Intentionally empty at launch (Ari, Dec 29, 2026);
 * entries get wired up later.
 */
export interface Article {
  slug: string;
  title: string;
  date: string;
  summary: string;
}

export const ARTICLES: Article[] = [];

export const NOTEBOOK = {
  title: "Notebook",
  intro: "Notes on design engineering, UI motion, and front-end craft.",
  emptyHeading: "The notebook is open, not yet filled.",
  emptyBody:
    "No articles are published here yet. Until the first entry lands, the craft lives in the work and case studies.",
};
