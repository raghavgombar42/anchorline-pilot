"use client";

import { useRef } from "react";

// Small motion kit. Patterns borrowed from GSAP timelines and ReactBits (BlurText, SpotlightCard),
// kept restrained: every effect runs once, eases out, and is skipped for reduced-motion users.


/** Headline whose words rise out of a soft blur, one after another (ReactBits BlurText).
 *  Pure CSS: the browser times it, so a painted frame always shows the right state and no script
 *  is needed to un-hide anything (a throttled tab or a headless capture can never catch it hidden). */
export function BlurText({ text, className = "", delay = 0, as: Tag = "h1" }: { text: string; className?: string; delay?: number; as?: "h1" | "h2" | "p" }) {
  const words = text.split(" ");
  return (
    <Tag className={className} aria-label={text}>
      {words.map((w, i) => (
        <span key={i} aria-hidden className="blur-word inline-block whitespace-pre" style={{ "--d": `${Math.round((delay + i * 0.05) * 1000)}ms` } as React.CSSProperties}>
          {w}{i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </Tag>
  );
}

/** Children marked data-reveal lift in, in sequence (CSS, staggered by position). */
export function Reveal({ children, className = "" }: { children: React.ReactNode; className?: string; delay?: number; stagger?: number }) {
  return <div className={`reveal ${className}`}>{children}</div>;
}

/** A card with a soft sage light that follows the cursor (ReactBits SpotlightCard). */
export function Spotlight({ children, className = "", color = "rgba(176,138,74,0.22)" }: { children: React.ReactNode; className?: string; color?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      onMouseMove={(e) => {
        const r = ref.current!.getBoundingClientRect();
        ref.current!.style.setProperty("--mx", `${e.clientX - r.left}px`);
        ref.current!.style.setProperty("--my", `${e.clientY - r.top}px`);
      }}
      className={`spotlight relative ${className}`}
      style={{ "--spot": color } as React.CSSProperties}
    >
      {children}
    </div>
  );
}

