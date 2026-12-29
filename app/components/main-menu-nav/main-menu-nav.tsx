import classnames from "classnames";
import {
  AnimatePresence,
  LazyMotion,
  domAnimation,
  type Variants,
} from "motion/react";
import { li as MotionLi, nav as MotionNav } from "motion/react-m";
import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useLocation } from "react-router";

import MainMenuToggle from "./hamburger-icon";
import { MainMenuNavItem, Option } from "./main-menu-nav-item";
import styles from "./main-menu-nav.module.css";

export interface MainMenuProps {
  options: Option[];
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const subscribeReducedMotion = (notify: () => void) => {
  const mq = window.matchMedia(REDUCED_MOTION);
  mq.addEventListener("change", notify);
  return () => mq.removeEventListener("change", notify);
};
const getReducedMotion = () => window.matchMedia(REDUCED_MOTION).matches;
const getServerReducedMotion = () => false;

const reducedFade = { type: "tween", ease: "linear", duration: 0.12 } as const;
// Keep position keys in both modes: removing them makes Motion animate the
// tiles back toward their initial off-screen position when the preference changes.
const reducedItemTransition = {
  ...reducedFade,
  x: { duration: 0 },
  y: { duration: 0 },
} as const;
const MainMenuNav: React.FC<MainMenuProps> = ({ options }) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [hoveredItemId, setHoveredItemId] = useState<string | undefined>(
    undefined,
  );
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getServerReducedMotion,
  );
  const [isWide, setIsWide] = useState<boolean>(false);

  const location = useLocation();
  const data = location.state;

  useEffect(() => {
    if (data?.isMenuNavigation) {
      setIsOpen(false);
    }
  }, [data]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Close only the menu, not the scene or notebook underneath it.
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
      toggleRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const toggle = toggleRef.current;
    const menu = document.getElementById("main-menu");
    if (!toggle || !menu) return;

    // Keep every branch outside the full-screen menu and its toggle inert.
    const protectedElements = new Set<Element>([toggle, menu]);
    const ancestors = new Set<Element>();
    for (const el of [toggle, menu]) {
      let parent = el.parentElement;
      while (parent) {
        ancestors.add(parent);
        protectedElements.add(parent);
        if (parent === document.body) break;
        parent = parent.parentElement;
      }
    }
    const changed = new Set<Element>();
    const isolate = () => {
      for (const parent of ancestors) {
        for (const child of Array.from(parent.children)) {
          if (
            protectedElements.has(child) ||
            child.hasAttribute("inert") ||
            ["SCRIPT", "STYLE", "LINK"].includes(child.tagName)
          )
            continue;
          child.setAttribute("inert", "");
          changed.add(child);
        }
      }
    };
    isolate();
    const observer = new MutationObserver(isolate);
    for (const parent of ancestors) {
      observer.observe(parent, { childList: true });
    }

    const onTab = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
      const items: HTMLElement[] = [
        toggle,
        ...Array.from(menu.querySelectorAll<HTMLElement>("a[href]")),
      ];
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement;
      const outside = !items.includes(active);
      if (e.shiftKey && (active === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || outside)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onTab, true);

    return () => {
      observer.disconnect();
      window.removeEventListener("keydown", onTab, true);
      for (const el of changed) el.removeAttribute("inert");
    };
  }, [isOpen]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 992px)");
    const update = () => setIsWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Resolve at animation time: AnimatePresence can retain an exiting menu
  // from an earlier render, and the preference may have changed since then.
  const liveReducedMotion = () =>
    typeof window !== "undefined" ? getReducedMotion() : reducedMotion;

  // The backdrop fades separately from the tiles. Only the backdrop is visible
  // while it is translucent, so menu text and page text never appear together.
  const containerVariants: Variants = {
    hidden: () => ({
      backgroundColor: "rgba(27, 22, 34, 0)",
      transition: {
        when: "afterChildren",
        backgroundColor: {
          type: "tween",
          ease: "linear",
          duration: liveReducedMotion() ? 0.12 : 0.16,
        },
        staggerChildren: liveReducedMotion() ? 0 : 0.08,
        staggerDirection: isWide ? 1 : -1,
      },
    }),
    visible: () => ({
      backgroundColor: "rgba(27, 22, 34, 1)",
      transition: {
        when: "beforeChildren",
        backgroundColor: {
          type: "tween",
          ease: "easeOut",
          duration: liveReducedMotion() ? 0.12 : 0.16,
        },
        staggerChildren: liveReducedMotion() ? 0 : 0.06,
        staggerDirection: isWide ? -1 : 1,
      },
    }),
  };

  const itemVariants: Variants = {
    hidden: () =>
      liveReducedMotion()
        ? {
            opacity: 0,
            x: 0,
            y: 0,
            transition: reducedItemTransition,
          }
        : {
            opacity: 0,
            x: isWide ? 100 : 0,
            y: isWide ? 0 : -100,
            transition: {
              type: "tween",
              ease: "easeIn",
              duration: 0.3,
            },
          },
    visible: () =>
      liveReducedMotion()
        ? {
            opacity: 1,
            x: 0,
            y: 0,
            transition: reducedItemTransition,
          }
        : {
            opacity: 1,
            x: 0,
            y: 0,
            transition: {
              type: "tween",
              ease: "easeOut",
              duration: 0.35,
            },
          },
  };

  return (
    <LazyMotion features={domAnimation} strict>
      <button
        ref={toggleRef}
        type="button"
        className={classnames(
          {
            index: !isOpen && location.pathname === "/",
            about: !isOpen && location.pathname === "/about",
            work: !isOpen && location.pathname === "/work",
            skills: !isOpen && location.pathname === "/skills",
            blog: !isOpen && location.pathname === "/articles",
            contact: (!isOpen && location.pathname === "/contact") || isOpen,
            [styles["mobile-open-reset"]]: isOpen,
          },
          styles[`main-menu_toggle`],
        )}
        aria-label={isOpen ? "Close menu" : "Open menu"}
        aria-expanded={isOpen}
        aria-controls={isOpen ? "main-menu" : undefined}
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <MainMenuToggle
          reducedMotion={reducedMotion}
          className={styles["main-menu_icon"]}
          isOpen={isOpen}
          aria-hidden="true"
          focusable="false"
          height={48}
          width={64}
        />
      </button>
      <AnimatePresence mode="wait" initial={false}>
        {isOpen ? (
          <MotionNav
            id="main-menu"
            aria-label="Main menu"
            initial="hidden"
            animate="visible"
            exit="hidden"
            variants={containerVariants}
            className={styles["main-menu_nav"]}
          >
            <ul className={styles["main-menu_ul"]}>
              {options.map(({ id, option, caption, href, theme }) => (
                <MotionLi
                  onHoverStart={() => setHoveredItemId(id)}
                  onHoverEnd={() => setHoveredItemId(undefined)}
                  style={{ "--options-length": options.length }}
                  variants={itemVariants}
                  className={classnames(styles["main-menu_nav-item"], theme)}
                  key={id}
                >
                  <MainMenuNavItem
                    id={id}
                    option={option}
                    caption={caption}
                    href={href}
                    isHovered={hoveredItemId === id}
                  />
                </MotionLi>
              ))}
            </ul>
          </MotionNav>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
};

export default MainMenuNav;
