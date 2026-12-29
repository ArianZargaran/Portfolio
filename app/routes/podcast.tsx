import { LinksFunction, MetaFunction, useLoaderData } from "react-router";

import { RoutePage } from "~/components/route-page/route-page";
import { PODCAST } from "~/content/podcast";
import routePage from "~/stylesheets/route-page.css?url";
import scene from "~/stylesheets/scene.css?url";
import { mergeMeta } from "~/utils/seo";

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: routePage },
  { rel: "stylesheet", href: scene },
];

export const meta: MetaFunction = mergeMeta(() => [
  { title: "Podcast — Arian Zargaran" },
  { name: "description", content: `${PODCAST.name}. ${PODCAST.tagline}` },
]);

export const loader = () => ({ podcast: PODCAST });

/** Minimal polished podcast page (Ari, Dec 29, 2026). */
export default function PodcastPage() {
  const { podcast } = useLoaderData<typeof loader>();
  return (
    <RoutePage id="podcast" title={podcast.title}>
      <section className="route-page_card" aria-labelledby="podcast-show-name">
        <p className="route-page_eyebrow">{podcast.eyebrow}</p>
        <h2 id="podcast-show-name" className="route-page_card-title">
          {podcast.name}
        </h2>
        <p className="route-page_lede">{podcast.tagline}</p>
        <p className="route-page_meta">{podcast.cadence}</p>
        <p className="route-page_actions">
          <a
            className="route-page_button route-page_button--primary"
            href={podcast.listenHref}
            target="_blank"
            rel="noopener noreferrer"
          >
            {podcast.listenLabel}
            <span aria-hidden="true"> ↗</span>
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        </p>
        <p className="route-page_meta">{podcast.platforms}</p>
      </section>
    </RoutePage>
  );
}
