import classnames from "classnames";
import {
  AnimatePresence,
  LazyMotion,
  domAnimation,
  type Variants,
} from "motion/react";
import { li as MotionLi, nav as MotionNav } from "motion/react-m";
import React, { useEffect, useState } from "react";
import { useLocation } from "react-router";

import MainMenuToggle from "./hamburger-icon";
import { MainMenuNavItem, Option } from "./main-menu-nav-item";
import styles from "./main-menu-nav.module.css";

export interface MainMenuProps {
  options: Option[];
}

const MainMenuNav: React.FC<MainMenuProps> = ({ options }) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [hoveredItemId, setHoveredItemId] = useState<string | undefined>(
    undefined,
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
    const mq = window.matchMedia("(min-width: 992px)");
    const update = () => setIsWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const containerVariants: Variants = {
    hidden: {
      transition: {
        staggerChildren: 0.08,
        staggerDirection: isWide ? 1 : -1,
      },
    },
    visible: {
      transition: {
        staggerChildren: 0.08,
        staggerDirection: isWide ? -1 : 1,
      },
    },
  };

  const itemVariants: Variants = {
    hidden: {
      opacity: 0,
      x: isWide ? 100 : 0,
      y: isWide ? 0 : -100,
      transition: {
        type: "tween",
        ease: "easeIn",
        duration: 0.3,
      },
    },
    visible: {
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
      <MainMenuToggle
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
        isOpen={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        height={48}
        width={64}
      />
      <AnimatePresence mode="wait" initial={false}>
        {isOpen ? (
          <MotionNav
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
