import { useEffect, useRef, useState, type RefObject } from "react";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const PAD = 6;
const GLIDE_MS = 420;
const MORE = ".mobile-nav > button";
const WATCHED = ["class", "hidden", "open", "disabled", "aria-selected", "aria-pressed"];

export const inMenu = (selector: string | null) => !!selector && selector.startsWith('a[href="#/');

export function visible(selector: string) {
  for (const el of document.querySelectorAll<HTMLElement>(selector)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

function locate(selector: string) {
  return visible(selector) ?? (inMenu(selector) ? visible(MORE) : null);
}

function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 };
}

const mix = (a: Box, b: Box, t: number): Box => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  w: a.w + (b.w - a.w) * t,
  h: a.h + (b.h - a.h) * t,
});

const easeOut = (t: number) => 1 - (1 - t) ** 3;

function bringIntoView(el: HTMLElement, smooth: boolean) {
  const r = el.getBoundingClientRect();
  if (r.top >= 80 && r.bottom <= window.innerHeight - 220) return;
  el.scrollIntoView({
    block: r.height > window.innerHeight * 0.5 ? "start" : "center",
    behavior: smooth ? "smooth" : "auto",
  });
}

export function useSpotlight(selector: string | null, ring: RefObject<HTMLElement | null>) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const last = useRef<Box | null>(null);

  useEffect(() => {
    const node = ring.current;
    if (!node) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let el: HTMLElement | null = null;
    let glide: { from: Box; start: number } | null = null;
    let frame = 0;

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    function paint(box: Box | null) {
      node!.style.opacity = box ? "1" : "0";
      if (!box) return;
      node!.style.transform = `translate3d(${box.x}px, ${box.y}px, 0)`;
      node!.style.width = `${box.w}px`;
      node!.style.height = `${box.h}px`;
    }

    function update(now: number) {
      frame = 0;
      const found = selector ? locate(selector) : null;
      if (found !== el) {
        if (el) sizes.unobserve(el);
        el = found;
        setTarget(found);
        if (found) {
          sizes.observe(found);
          bringIntoView(found, !still);
          glide = last.current && !still ? { from: last.current, start: now } : null;
        }
      }
      if (!el) {
        paint(null);
        return;
      }
      let box = boxOf(el);
      if (glide) {
        const t = Math.min(1, (now - glide.start) / GLIDE_MS);
        box = mix(glide.from, box, easeOut(t));
        if (t < 1) schedule();
        else glide = null;
      }
      last.current = box;
      paint(box);
    }

    const layer = node.parentElement;
    const sizes = new ResizeObserver(schedule);
    const changes = new MutationObserver((records) => {
      if (records.some((r) => !layer?.contains(r.target))) schedule();
    });
    sizes.observe(document.documentElement);
    changes.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: WATCHED });
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    schedule();

    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      changes.disconnect();
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
    };
  }, [selector, ring]);

  return selector ? target : null;
}
