"use client";

import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger);

export function AuthMotion() {
  useEffect(() => {
    const root = document.querySelector(".auth-layout");
    if (!root) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) return;

    const lenis = new Lenis({
      duration: 1.05,
      smoothWheel: true,
      syncTouch: false,
      autoRaf: false,
    });

    let frame = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      frame = requestAnimationFrame(raf);
    };
    frame = requestAnimationFrame(raf);

    const ctx = gsap.context(() => {
      const words = gsap.utils.toArray<HTMLElement>("[data-auth-word]");
      if (words.length) {
        gsap.fromTo(
          words,
          { yPercent: 115, opacity: 0, rotateX: -45, transformOrigin: "50% 100%" },
          {
            yPercent: 0,
            opacity: 1,
            rotateX: 0,
            duration: 0.75,
            stagger: 0.09,
            ease: "power3.out",
            scrollTrigger: {
              trigger: ".intro-copy h1",
              start: "top 88%",
              once: true,
            },
          }
        );
      }

      gsap.fromTo(
        ".feature-list > div",
        { y: 22, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.55,
          stagger: 0.12,
          ease: "power2.out",
          scrollTrigger: {
            trigger: ".feature-list",
            start: "top 90%",
            once: true,
          },
        }
      );
    }, root);

    const onRefresh = () => ScrollTrigger.refresh();
    window.addEventListener("load", onRefresh);
    const resizeObserver = new ResizeObserver(onRefresh);
    resizeObserver.observe(root);

    return () => {
      window.removeEventListener("load", onRefresh);
      resizeObserver.disconnect();
      ctx.revert();
      cancelAnimationFrame(frame);
      lenis.destroy();
    };
  }, []);

  return null;
}

export function AnimatedIntroHeading() {
  const lines = ["Satu ruang untuk", "semua urusan usaha."];
  return (
    <h1 aria-label={lines.join(" ")}>
      {lines.map((line, lineIndex) => (
        <span className="auth-heading-line" key={line}>
          {line.split(" ").map((word, wordIndex) => (
            <span className="auth-word-mask" key={word}>
              <span data-auth-word>{word}</span>
            </span>
          ))}
          {lineIndex === 0 ? <br /> : null}
        </span>
      ))}
    </h1>
  );
}
