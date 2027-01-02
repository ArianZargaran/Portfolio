import classnames from "classnames";
import { AnimatePresence, LazyMotion, domAnimation } from "motion/react";
import { div as MotionDiv } from "motion/react-m";
import React, { useEffect, useRef, useState } from "react";

import "./work-card.css";
import { RESPONSIVE_WORK_IMAGES } from "~/constants/responsive-images";
import type { WorkCard as WorkCardData } from "~/constants/work-cards";
import { renderInlineMarkdown } from "~/utils/inline-markdown";

/** Cycle interval range, ms — per-card pace within this range so faces don't
    all flip in lockstep (same drift trick as the old gallery tiles). */
const CYCLE_BASE = 5500;
const CYCLE_JITTER = 2500;

interface WorkCardProps {
  card: WorkCardData;
  /** First row of the grid: its images can be visible on first load. */
  priority?: "high" | "eager" | "lazy";
  isExpanded: boolean;
  /** True when ANY card on the page is expanded — freezes all cycling so the
      page goes calm while the visitor reads. */
  anyExpanded: boolean;
  /** True only in the grid's "open" phase — the body mounts after the row
      choreography has handed this card its full-width line. */
  showBody: boolean;
  /** Phase-derived modifier classes (is-expanded / is-vacating /
      is-relocated), owned by the grid's choreography state machine. */
  stateClass: string;
  /** Fires exactly when the body's own exit animation genuinely finishes —
      the grid waits for this real event instead of guessing a matching
      duration with a timer, which is what kept racing Framer's actual
      completion (it starts a frame or two late). Only relevant on close. */
  onBodyExitComplete: () => void;
  onToggle: () => void;
}

function WorkImage({
  image,
  visible,
  eager,
  high,
  isExpanded,
}: {
  image: WorkCardData["images"][number];
  visible: boolean;
  eager: boolean;
  high: boolean;
  isExpanded: boolean;
}) {
  const ref = useRef<HTMLImageElement>(null);
  // Chrome's native lazy-loading distance can cover the entire Work grid.
  // Load below-the-fold images only when they approach the viewport.
  const [loaded, setLoaded] = useState(eager);
  const load = loaded || eager;

  useEffect(() => {
    if (eager) setLoaded(true);
  }, [eager]);

  useEffect(() => {
    if (load) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== "function") {
      setLoaded(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setLoaded(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px 0px" },
    );
    observer.observe(el);
    const beforePrint = () => setLoaded(true);
    window.addEventListener("beforeprint", beforePrint);
    return () => {
      observer.disconnect();
      window.removeEventListener("beforeprint", beforePrint);
    };
  }, [load]);

  const responsive = RESPONSIVE_WORK_IMAGES[image.src];
  const sizes = responsive
    ? isExpanded
      ? "100vw"
      : image.src === "/ask-nova-eval.webp"
        ? "(max-width: 800px) 110vw, 60vw"
        : "(max-width: 800px) 100vw, 50vw"
    : undefined;
  const className = classnames("work-card_img", { "is-visible": visible });

  return (
    <>
      <img
        ref={ref}
        src={load ? image.src : undefined}
        srcSet={load ? responsive?.srcSet : undefined}
        sizes={sizes}
        alt={image.alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        {...(eager && high ? { fetchpriority: "high" } : {})}
        aria-hidden={!visible}
        className={className}
      />
      {!load ? (
        <noscript>
          <img
            src={image.src}
            srcSet={responsive?.srcSet}
            sizes={sizes}
            alt={image.alt}
            loading="lazy"
            aria-hidden={!visible}
            className={className}
          />
        </noscript>
      ) : null}
    </>
  );
}

export const WorkCardTile: React.FC<WorkCardProps> = ({
  card,
  priority = "eager",
  isExpanded,
  anyExpanded,
  showBody,
  stateClass,
  onBodyExitComplete,
  onToggle,
}) => {
  /* The face rotation: the Signal is frame 0, each block's teaser follows.
     kind is null for the Signal (no tag shown on the default face). */
  const frames = [
    { kind: null as string | null, text: card.signal },
    ...card.blocks.map((b) => ({
      kind: b.kind as string | null,
      text: b.face,
    })),
  ];
  const [frameIdx, setFrameIdx] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const intervalMs = useRef(CYCLE_BASE + Math.random() * CYCLE_JITTER).current;

  const paused = isHovered || anyExpanded || frames.length <= 1;

  useEffect(() => {
    if (paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const timer = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % frames.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [paused, frames.length, intervalMs]);

  const frame = frames[frameIdx];
  const id = React.useId();
  /* Images ride along with the text frames instead of on their own timer, so
     a card never flips text and image at slightly different moments. */
  const imageIdx = card.images.length > 0 ? frameIdx % card.images.length : 0;

  return (
    /* Plain li, no Framer layout prop: layout animations tween cards along
       transform flights between their old and new rects, which is exactly
       what made them cross each other and escape the wrapper. All movement
       here is in-flow (CSS flex transitions driven by the grid's phase
       classes), so cards can only slide along their row. */
    <LazyMotion features={domAnimation} strict>
      <li
        className={classnames("work-card", stateClass)}
        data-work-card={card.id}
        data-testid="work-card"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        <div className="work-card_face">
          {/* The control is separate from the cycling content so its name
              stays short and stable. It covers the whole face. */}
          <button
            type="button"
            className="work-card_toggle"
            onClick={onToggle}
            aria-expanded={isExpanded}
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-description`}
          />
          <span id={`${id}-description`} hidden>
            {renderInlineMarkdown(card.signal)}
          </span>
          <div
            className={classnames("work-card_media", {
              "is-pending": card.images.length === 0,
            })}
          >
            {card.images.map((image, idx) => (
              <WorkImage
                key={image.src}
                image={image}
                visible={idx === imageIdx}
                eager={idx === imageIdx ? priority !== "lazy" || isExpanded : false}
                high={priority === "high" || isExpanded}
                isExpanded={isExpanded}
              />
            ))}
          </div>
          <div className="work-card_content">
            <p id={`${id}-title`} className="work-card_eyebrow">
              {card.eyebrow}
            </p>
            <AnimatePresence mode="wait" initial={false}>
              <MotionDiv
                key={frameIdx}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
              >
                {/* Rendered even when empty (Signal frame): the kind row keeps
                  its one-line slot so the headline never jumps between
                  frames — the CSS reserves its height either way. */}
                <p className="work-card_kind">{frame.kind ?? ""}</p>
                <h2 className="work-card_headline">
                  {renderInlineMarkdown(frame.text)}
                </h2>
              </MotionDiv>
            </AnimatePresence>
          </div>
        </div>

        <AnimatePresence initial={false} onExitComplete={onBodyExitComplete}>
          {showBody ? (
            /* Height and opacity are split across two nested elements rather
             than animated together on one: a single element fading and
             shrinking at the same time lets the text reflow/squeeze into an
             ever-smaller box WHILE still visible, which reads as the content
             itself blinking. The outer element owns only height (slower,
             300ms) so it clips smoothly; the inner owns only opacity
             (faster, 150ms) so the content is already fully invisible well
             before the box has shrunk much — nothing visible is ever
             reflowing. */
            <MotionDiv
              className="work-card_body"
              initial={{ height: 0 }}
              animate={{ height: "auto" }}
              exit={{ height: 0 }}
              transition={{ duration: 0.3, ease: "easeInOut" }}
            >
              <MotionDiv
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15, ease: "easeInOut" }}
              >
                {card.blocks.map((block) => (
                  <section key={block.kind} className="work-card_block">
                    <h3 className="work-card_block-kind">{block.kind}</h3>
                    <p className="work-card_block-text">
                      {renderInlineMarkdown(block.expanded)}
                    </p>
                  </section>
                ))}
                <p className="work-card_meta">{card.meta}</p>
                {card.link ? (
                  <a
                    className="work-card_link"
                    href={card.link.href}
                    {...(card.link.href.startsWith("/")
                      ? {}
                      : { target: "_blank", rel: "noopener noreferrer" })}
                  >
                    {card.link.label}
                  </a>
                ) : null}
                {card.references?.length ? (
                  <ul className="work-card_diagrams">
                    {card.references.map((reference) => (
                      <li key={reference.href}>
                        <a
                          className="work-card_link"
                          href={reference.href}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {reference.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {card.diagrams?.length ? (
                  <ul className="work-card_diagrams">
                    {card.diagrams.map((diagram) => (
                      <li key={diagram.href}>
                        <a className="work-card_link" href={diagram.href}>
                          {diagram.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </MotionDiv>
            </MotionDiv>
          ) : null}
        </AnimatePresence>
      </li>
    </LazyMotion>
  );
};
