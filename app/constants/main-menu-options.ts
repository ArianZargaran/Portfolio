import type { Option } from "~/components/main-menu-nav/main-menu-nav-item";
import type { Features } from "~/features";

/** Option ids gated by a feature flag. */
const GATED: Record<string, keyof Features> = { ID4: "skillsChat" };

/** Menu entries for the enabled features only (flags default off). */
export const menuOptionsFor = (features: Features): Option[] =>
  MAIN_MENU_OPTIONS.filter((o) => !GATED[o.id] || features[GATED[o.id]]);

/* One menu at every width. It keeps Ari's chosen order (Home, About, Work,
   Articles, Contact) and places each added page beside the one it belongs
   with: Resume with About, Case studies with Work, Podcast with Articles. */
export const MAIN_MENU_OPTIONS: Option[] = [
  {
    id: "ID1",
    option: "Home",
    caption: "Turning Interfaces into Experiences.",
    href: "/",
    theme: "home",
  },
  {
    id: "ID2",
    option: "About",
    caption: "Passion, Experience, and Commitment.",
    href: "/about",
    theme: "about",
  },
  {
    id: "ID8",
    option: "Resume",
    caption: "Experience and PDF.",
    href: "/resume",
    theme: "resume",
  },
  {
    id: "ID3",
    option: "Work",
    caption: "Thoughts go LIVE: My code in action.",
    href: "/work",
    theme: "work",
  },
  {
    id: "ID7",
    option: "Case studies",
    caption: "Deep dives and architecture.",
    href: "/case-studies",
    theme: "case-studies",
  },
  {
    id: "ID6",
    option: "Articles",
    caption: "Notes and Reflections from the Notebook.",
    href: "/articles",
    theme: "blog",
  },
  {
    id: "ID9",
    option: "Podcast",
    caption: "SWE — daily software engineering.",
    href: "/podcast",
    theme: "podcast",
  },
  {
    id: "ID4",
    option: "Skills",
    caption: "Tools and Tech to deliver excellence.",
    href: "/skills",
    theme: "skills",
  },
  {
    id: "ID5",
    option: "Contact",
    caption: "Let's build something together.",
    href: "/contact",
    theme: "contact",
  },
];
