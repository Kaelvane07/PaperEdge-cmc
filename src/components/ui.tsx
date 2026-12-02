import { useEffect, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { money, pnlClass } from "../lib/format";
import { useStore } from "../lib/store";
import { AssetIcon } from "./AssetIcon";
import { Select } from "./pickers/Select";

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  width = 860,
  required = false,
}: {
  required?: boolean;
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", h);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === "string" ? title : undefined}
            style={{ maxWidth: width }}
            initial={{ y: 30, scale: 0.96, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 20, scale: 0.97, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
          >
            <div className="modal-head">
              <div style={{ fontWeight: 600, fontSize: 19 }}>{title}</div>
              {!required && (
                <button className="btn icon ghost" onClick={onClose} aria-label="Close">
                  <X size={20} />
                </button>
              )}
            </div>
            <div className="modal-body">{children}</div>
            {footer && <div className="modal-foot">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Money({
  v,
  sign = true,
  compact = false,
  className = "",
}: {
  v: number;
  sign?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const cur = useStore((s) => s.settings.currency);
  return <span className={`mono ${pnlClass(v)} ${className}`}>{money(v, cur, { sign, compact })}</span>;
}

export function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <motion.div
      className="card kpi"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
    >
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </motion.div>
  );
}

export function SymbolDot({ symbol, asset, size = 32 }: { symbol: string; asset?: string; size?: number }) {
  return <AssetIcon symbol={symbol} asset={asset} size={size} />;
}

export function ChipPicker({
  options,
  value,
  onChange,
  onAdd,
  tone,
  placeholder = "Add…",
}: {
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
  onAdd?: (v: string) => void;
  tone?: "bad";
  placeholder?: string;
}) {
  const [draft, setDraft] = useState("");
  const all = [...new Set([...options, ...value])];
  const toggle = (o: string) => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o]);
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    onAdd?.(v);
    if (!value.includes(v)) onChange([...value, v]);
    setDraft("");
  };
  return (
    <div className="chips">
      {all.map((o) => (
        <button
          type="button"
          key={o}
          className={`chip ${value.includes(o) ? "on" : ""} ${tone && value.includes(o) ? tone : ""}`}
          onClick={() => toggle(o)}
        >
          {o}
        </button>
      ))}
      <input
        className="input"
        style={{ width: 120, padding: "5px 11px", borderRadius: 999, fontSize: 12.5 }}
        placeholder={placeholder}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
      />
    </div>
  );
}

export function Stars({ value, onChange }: { value?: number; onChange: (v: number | undefined) => void }) {
  return (
    <div className="scale">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          type="button"
          key={n}
          className={value === n ? "on" : ""}
          onClick={() => onChange(value === n ? undefined : n)}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

export function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  const node = (
    <AnimatePresence>
      {msg && (
        <motion.div
          className="toast"
          initial={{ y: 30, opacity: 0, x: "-50%" }}
          animate={{ y: 0, opacity: 1, x: "-50%" }}
          exit={{ y: 30, opacity: 0, x: "-50%" }}
        >
          {msg}
        </motion.div>
      )}
    </AnimatePresence>
  );
  return { toast: setMsg, toastNode: node };
}

export function PageHead({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="topbar">
      <div>
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {right && <div className="row wrap">{right}</div>}
    </div>
  );
}

export function GlobalFilters() {
  const accounts = useStore((s) => s.accounts);
  const filters = useStore((s) => s.filters);
  const setFilters = useStore((s) => s.setFilters);
  return (
    <>
      <Select
        className="inline"
        label="Account"
        value={filters.accountId}
        onChange={(accountId) => setFilters({ accountId })}
        options={[
          { value: "all", label: "All portfolios and accounts" },
          ...accounts.map((a) => ({ value: a.id, label: a.name })),
        ]}
      />
      <div className="seg">
        {(["7d", "30d", "90d", "ytd", "all"] as const).map((r) => (
          <button key={r} className={filters.range === r ? "on" : ""} onClick={() => setFilters({ range: r })}>
            {r.toUpperCase()}
          </button>
        ))}
      </div>
    </>
  );
}

export function Markdown({ text }: { text: string }) {
  return <div className="md" dangerouslySetInnerHTML={{ __html: mdToHtml(text) }} />;
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function inline(s: string) {
  return esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])_([^_]+)_(?=[\s.,)!?]|$)/g, "$1<em>$2</em>")
    .replace(/(^|[\s(])\*([^*]+)\*(?=[\s.,)!?]|$)/g, "$1<em>$2</em>");
}

function mdToHtml(md: string) {
  const lines = md.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  let table: string[][] | null = null;
  const closeList = () => {
    if (list) {
      out.push(`</${list}>`);
      list = null;
    }
  };
  const closeTable = () => {
    if (!table) return;
    const [head, ...body] = table.filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c.trim())));
    out.push(
      `<table><thead><tr>${head.map((c) => `<th>${inline(c.trim())}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c.trim())}</td>`).join("")}</tr>`).join("")}</tbody></table>`,
    );
    table = null;
  };
  for (const raw of lines) {
    const l = raw.trimEnd();
    if (/^\|.*\|$/.test(l.trim())) {
      closeList();
      (table ??= []).push(l.trim().slice(1, -1).split("|"));
      continue;
    }
    closeTable();
    let m: RegExpMatchArray | null;
    if ((m = l.match(/^#{1,4}\s+(.*)/))) {
      closeList();
      out.push(`<h3>${inline(m[1])}</h3>`);
    } else if ((m = l.match(/^\s*[-*•]\s+(.*)/))) {
      if (list !== "ul") {
        closeList();
        out.push("<ul>");
        list = "ul";
      }
      out.push(`<li>${inline(m[1])}</li>`);
    } else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) {
      if (list !== "ol") {
        closeList();
        out.push("<ol>");
        list = "ol";
      }
      out.push(`<li>${inline(m[1])}</li>`);
    } else if ((m = l.match(/^>\s?(.*)/))) {
      closeList();
      out.push(`<blockquote>${inline(m[1])}</blockquote>`);
    } else if (!l.trim()) {
      closeList();
    } else {
      closeList();
      out.push(`<p>${inline(l)}</p>`);
    }
  }
  closeList();
  closeTable();
  return out.join("");
}
