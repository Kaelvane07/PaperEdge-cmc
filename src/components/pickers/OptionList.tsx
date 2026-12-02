import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, Search } from "lucide-react";

export interface Option {
  value: string;
  label: string;

  hint?: string;
  group?: string;
}

const SEARCH_FROM = 9;
const TYPEAHEAD_MS = 700;

export function OptionList({
  options,
  value,
  label,
  onPick,
}: {
  options: Option[];
  value: string;
  label: string;
  onPick: (value: string) => void;
}) {
  const id = useId();
  const searchable = options.length >= SEARCH_FROM;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value),
    ),
  );
  const typed = useRef({ text: "", at: 0 });
  const list = useRef<HTMLDivElement>(null);

  const needle = query.trim().toLowerCase();
  const shown = needle
    ? options.filter((o) => `${o.label} ${o.hint ?? ""} ${o.group ?? ""}`.toLowerCase().includes(needle))
    : options;
  const current = Math.min(active, shown.length - 1);

  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>("[data-active]");
    if (!box || !row) return;
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + row.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = top + row.offsetHeight - box.clientHeight;
  }, [current]);

  const onKeyDown = (e: KeyboardEvent) => {
    const inSearch = e.target instanceof HTMLInputElement;
    let next: number | null = null;
    if (e.key === "ArrowDown") next = Math.min(shown.length - 1, current + 1);
    else if (e.key === "ArrowUp") next = Math.max(0, current - 1);
    else if (e.key === "Home" && !inSearch) next = 0;
    else if (e.key === "End" && !inSearch) next = shown.length - 1;
    else if (e.key === "Enter" || (e.key === " " && !inSearch)) {
      e.preventDefault();
      if (shown[current]) onPick(shown[current].value);
      return;
    } else if (!inSearch && e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
      const now = Date.now();
      const text = (now - typed.current.at < TYPEAHEAD_MS ? typed.current.text : "") + e.key.toLowerCase();
      typed.current = { text, at: now };
      const match = shown.findIndex((o) => o.label.toLowerCase().startsWith(text));
      if (match >= 0) next = match;
    }
    if (next === null) return;
    e.preventDefault();
    setActive(next);
  };

  const activeId = current >= 0 ? `${id}-${current}` : undefined;
  return (
    <div className="option-list" onKeyDown={onKeyDown}>
      {searchable && (
        <div className="option-search">
          <Search size={14} />
          <input
            data-autofocus
            aria-label={`Search ${label}`}
            aria-controls={id}
            aria-activedescendant={activeId}
            placeholder="Search"
            autoComplete="off"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
          />
        </div>
      )}
      <div
        ref={list}
        id={id}
        className="option-scroll"
        role="listbox"
        aria-label={label}
        tabIndex={searchable ? -1 : 0}
        aria-activedescendant={activeId}
        {...(!searchable && { "data-autofocus": true })}
      >
        {shown.map((o, i) => (
          <Fragment key={o.value}>
            {o.group && o.group !== shown[i - 1]?.group && (
              <div className="option-group" role="presentation">
                {o.group}
              </div>
            )}
            <div
              id={`${id}-${i}`}
              role="option"
              aria-selected={o.value === value}
              data-active={i === current || undefined}
              className="option"
              onPointerMove={() => i !== current && setActive(i)}
              onClick={() => onPick(o.value)}
            >
              <Check size={15} className="option-check" />
              <span className="option-label">{o.label}</span>
              {o.hint && <span className="option-hint">{o.hint}</span>}
            </div>
          </Fragment>
        ))}
        {!shown.length && <div className="option-none">{needle ? "Nothing matches" : "Nothing to pick yet"}</div>}
      </div>
    </div>
  );
}
