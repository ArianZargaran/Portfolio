/*
 * Local copy of animatea's HamburgerIcon (same markup, variants and defaults),
 * drawn with motion's lazy `m` elements instead of the full `motion` ones.
 * animatea imports `motion` from framer-motion, which bundles the layout
 * projection and drag features the site never uses. Inside the menu's
 * <LazyMotion features={domAnimation}> the `m` elements animate identically.
 */
import { line as MotionLine, svg as MotionSvg } from "motion/react-m";
import React from "react";

interface HamburgerIconProps extends React.SVGProps<SVGSVGElement> {
  isOpen?: boolean;
  reducedMotion?: boolean;
  width?: number;
  height?: number;
  strokeWidth?: number;
  color?: string;
  transition?: object;
  lineProps?: Record<string, unknown>;
}

const topVariants = {
  closed: { rotate: 0, translateY: 0 },
  opened: { rotate: 45, translateY: 2 },
};
const middleVariants = {
  closed: { opacity: 1 },
  opened: { opacity: 0 },
};
const bottomVariants = {
  closed: { rotate: 0, translateY: 0 },
  opened: { rotate: -45, translateY: -2 },
};

const HamburgerIcon: React.FC<HamburgerIconProps> = ({
  isOpen = false,
  reducedMotion = false,
  width = 24,
  height = 24,
  strokeWidth = 1,
  color = "#000",
  transition,
  lineProps,
  ...rest
}) => {
  const state = isOpen ? "opened" : "closed";
  const line = {
    stroke: color,
    strokeWidth,
    vectorEffect: "non-scaling-stroke",
    initial: "closed",
    animate: state,
    transition: reducedMotion ? { duration: 0 } : transition,
    ...lineProps,
  } as const;
  const vbHeight = 4;
  const vbWidth = (vbHeight * width) / height;
  return (
    <MotionSvg
      viewBox={`0 0 ${vbWidth} ${vbHeight}`}
      overflow="visible"
      preserveAspectRatio="none"
      width={width}
      height={height}
      {...(rest as object)}
    >
      <MotionLine
        x1="0"
        x2={vbWidth}
        y1="0"
        y2="0"
        variants={topVariants}
        {...line}
      />
      <MotionLine
        x1="0"
        x2={vbWidth}
        y1="2"
        y2="2"
        variants={middleVariants}
        {...line}
      />
      <MotionLine
        x1="0"
        x2={vbWidth}
        y1="4"
        y2="4"
        variants={bottomVariants}
        {...line}
      />
    </MotionSvg>
  );
};

export default HamburgerIcon;
