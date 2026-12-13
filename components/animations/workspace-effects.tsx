"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";


export default function WorkspaceEffects() {
  const glow = useRef<HTMLDivElement>(null);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const root = document.querySelector(".pos-app");
    const glowNode = glow.current;
    if (!root || !glowNode) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (reduced) return;

    let move: ((event: PointerEvent) => void) | undefined;
    if (!coarse) {
      move = (event) => {
        gsap.to(glowNode, {
          x: event.clientX,
          y: event.clientY,
          duration: 0.55,
          ease: "power3.out",
          overwrite: true,
        });
      };
      window.addEventListener("pointermove", move, { passive: true });
    }

    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>(".pos-panel, .pos-kpi, .pos-product-card, .pos-catalog-card").forEach((node) => {
        gsap.fromTo(node, { y: 18, opacity: 0.72 }, {
          y: 0,
          opacity: 1,
          duration: 0.55,
          ease: "power2.out",
          scrollTrigger: { trigger: node, start: "top 96%", once: true },
        });
      });
      gsap.to(".rk-grid-texture", { yPercent: 12, ease: "none", scrollTrigger: { trigger: ".pos-main", start: "top top", end: "bottom bottom", scrub: 0.7 } });
    }, root);

    return () => {
      if (move) window.removeEventListener("pointermove", move);
      ctx.revert();
      gsap.killTweensOf(glowNode);
    };
  }, []);

  return <><div className="rk-grid-texture" aria-hidden="true" /><div ref={glow} className="rk-cursor-glow" aria-hidden="true" /></>;
}
