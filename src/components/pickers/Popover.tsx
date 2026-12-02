import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

const GAP = 6;
const EDGE = 8;
const MAX_HEIGHT = 420;
const SHEET = "(max-width: 600px)";

interface PopoverProps {
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  label: string;
  children: ReactNode;

  minWidth?: number;
  maxWidth?: number;
}

function place(anchor: HTMLElement, height: number, minWidth: number, maxWidth: number): CSSProperties {
  const box = anchor.getBoundingClientRect();

  const screen = document.documentElement.clientWidth;
  const width = Math.min(screen - EDGE * 2, maxWidth, Math.max(box.width, minWidth));
  const left = Math.max(EDGE, Math.min(box.left, screen - width - EDGE));
  const below = window.innerHeight - box.bottom - GAP - EDGE;
  const above = box.top - GAP - EDGE;
  const wanted = Math.min(height, MAX_HEIGHT);
  if (wanted <= below) return { left, width, top: box.bottom + GAP, maxHeight: Math.min(below, MAX_HEIGHT) };
  if (wanted <= above)
    return { left, width, bottom: window.innerHeight - box.top + GAP, maxHeight: Math.min(above, MAX_HEIGHT) };

  const maxHeight = Math.min(MAX_HEIGHT, window.innerHeight - EDGE * 2);
  return { left, width, top: Math.max(EDGE, window.innerHeight - EDGE - Math.min(wanted, maxHeight)), maxHeight };
}

export function Popover({ anchor, onClose, label, children, minWidth = 190, maxWidth = 420 }: PopoverProps) {
  const panel = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden" });
  const [sheet, setSheet] = useState(() => window.matchMedia(SHEET).matches);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const media = window.matchMedia(SHEET);
    const update = () => {
      const el = anchor.current;
      if (!el?.isConnected) return close.current();
      setSheet(media.matches);
      if (media.matches) {
        const view = window.visualViewport;
        const covered = view ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0;
        setStyle({ bottom: covered, maxHeight: (view?.height ?? window.innerHeight) * 0.75 });
        return;
      }
      const box = el.getBoundingClientRect();
      if (box.bottom < 0 || box.top > window.innerHeight) return close.current();
      setStyle(place(el, content.current?.scrollHeight ?? MAX_HEIGHT, minWidth, maxWidth));
    };
    const onScroll = (e: Event) => {
      if (!panel.current?.contains(e.target as Node)) update();
    };
    update();
    const observer = new ResizeObserver(update);
    if (anchor.current) observer.observe(anchor.current);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", onScroll, true);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", onScroll, true);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, [anchor, minWidth, maxWidth]);

  const placed = style.visibility !== "hidden";
  useEffect(() => {
    if (!placed) return;
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const target = panel.current?.querySelector<HTMLElement>("[data-autofocus]");

    (target && !(touch && target.tagName === "INPUT") ? target : panel.current)?.focus({ preventScroll: true });
  }, [placed]);

  useEffect(() => {
    const trigger = anchor.current;
    return () => {
      const now = document.activeElement;
      if (!now || now === document.body || now.closest(".popover")) trigger?.focus({ preventScroll: true });
    };
  }, [anchor]);

  return createPortal(
    <div className="popover-layer" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
      <div className={`popover-backdrop ${sheet ? "dim-page" : ""}`} onClick={onClose} />
      <div
        ref={panel}
        className={`popover ${sheet ? "sheet" : ""}`}
        style={style}
        role="dialog"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") onClose();
          if (e.key !== "Tab") return;

          const items = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input")];
          if (!items.length) {
            e.preventDefault();
            return onClose();
          }
          const at = items.indexOf(document.activeElement as HTMLElement);
          const next = e.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : at === items.length - 1 ? 0 : at + 1;
          e.preventDefault();
          items[next].focus();
        }}
      >
        <div ref={content} className="popover-content">
          {sheet && <div className="sheet-title">{label}</div>}
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
