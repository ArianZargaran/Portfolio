import { Link, LinksFunction, MetaFunction, useLoaderData } from "react-router";

import { RoutePage } from "~/components/route-page/route-page";
import { ARTICLES, NOTEBOOK } from "~/content/articles";
import routePage from "~/stylesheets/route-page.css?url";
import scene from "~/stylesheets/scene.css?url";
import { mergeMeta } from "~/utils/seo";

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: routePage },
  { rel: "stylesheet", href: scene },
];

export const meta: MetaFunction = mergeMeta(() => [
  { title: "Notebook — Arian Zargaran" },
  { name: "description", content: NOTEBOOK.intro },
]);

export const loader = () => ({ notebook: NOTEBOOK, articles: ARTICLES });

/** Intentionally empty static notebook at launch (Ari, Dec 29, 2026). */
export default function ArticlesPage() {
  const { notebook, articles } = useLoaderData<typeof loader>();
  return (
    <RoutePage id="articles" title={notebook.title}>
      <p className="route-page_lede">{notebook.intro}</p>
      {articles.length > 0 ? (
        <ul className="route-page_list">
          {articles.map((a) => (
            <li key={a.slug}>
              <h2>{a.title}</h2>
              <p className="route-page_meta">
                <time dateTime={a.date}>{a.date}</time>
              </p>
              <p>{a.summary}</p>
            </li>
          ))}
        </ul>
      ) : (
        <section
          className="route-page_empty"
          aria-labelledby="articles-empty-heading"
        >
          <p className="route-page_eyebrow">First entries ahead</p>
          <h2 id="articles-empty-heading" className="route-page_empty-title">
            {notebook.emptyHeading}
          </h2>
          <p>{notebook.emptyBody}</p>
          <p className="route-page_empty-links">
            <Link to="/work">Explore Work</Link>
            <span aria-hidden="true"> · </span>
            <Link to="/case-studies">Read Case studies</Link>
          </p>
        </section>
      )}
    </RoutePage>
  );
}
