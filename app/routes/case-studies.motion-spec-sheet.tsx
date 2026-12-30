import { LinksFunction, MetaFunction, Link } from "react-router";

import { MotionSpecSheet } from "~/components/work-diagrams/motion-spec-sheet";
import commonThemePage from "~/stylesheets/common-page-themes.css?url";
import motionSpecSheet from "~/stylesheets/motion-spec-sheet.css?url";
import work from "~/stylesheets/work.css?url";
import { mergeMeta } from "~/utils/seo";

/* Unlike the sibling diagram routes this one does NOT load work-diagram.css:
   the page is a deliberately standalone dark "instrument panel" world with
   its own palette, so it ships a dedicated stylesheet instead of the shared
   --wd-* token system (including its own back-link styling). Every rule in
   that stylesheet is scoped under .motion-lab-page / .motion-lab so nothing
   leaks onto other routes. */
export const links: LinksFunction = () => [
  { rel: "stylesheet", href: commonThemePage },
  { rel: "stylesheet", href: work },
  { rel: "stylesheet", href: motionSpecSheet },
];

export const meta: MetaFunction = mergeMeta(() => [
  { title: "Motion Spec Sheet — Arian Zargaran" },
]);

const MotionSpecSheetRoute = () => (
  <section role="main" className="page motion-lab-page">
    <Link className="motion-lab-page_back" to="/case-studies">
      ← All case studies
    </Link>
    <MotionSpecSheet />
  </section>
);

export default MotionSpecSheetRoute;
