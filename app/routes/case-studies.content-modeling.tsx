import { LinksFunction, MetaFunction, Link } from "react-router";

import { ContentModelingDiagram } from "~/components/work-diagrams/content-modeling";
import commonThemePage from "~/stylesheets/common-page-themes.css?url";
import workDiagram from "~/stylesheets/work-diagram.css?url";
import work from "~/stylesheets/work.css?url";
import { mergeMeta } from "~/utils/seo";

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: commonThemePage },
  { rel: "stylesheet", href: work },
  { rel: "stylesheet", href: workDiagram },
];

export const meta: MetaFunction = mergeMeta(() => [
  { title: "Two Ways to Model Content — Arian Zargaran" },
]);

const ContentModelingRoute = () => (
  <section role="main" className="page work work-diagram-page">
    <Link className="work-diagram-page_back" to="/case-studies">
      ← All case studies
    </Link>
    <div className="work-diagram_wrap">
      <ContentModelingDiagram />
    </div>
  </section>
);

export default ContentModelingRoute;
