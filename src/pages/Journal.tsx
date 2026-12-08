import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { NotebookPen, Search, X } from "lucide-react";
import { useAnalysis } from "../lib/useAnalysis";
import { useStore } from "../lib/store";
import { FLAG_META, emotionLabel, type FlagId } from "../lib/stats";
import { dayKey, fmtDuration, holdMinutes, NO_VALUE, pct, rMult, tradeR } from "../lib/format";
import { EMOTIONS, type DayNote, type Emotion } from "../lib/types";
import { GlobalFilters, Modal, Money, PageHead, SymbolDot } from "../components/ui";
import { PositionsPanel } from "../components/Positions";
import { FlagIcon } from "../components/icons";
import { Select } from "../components/pickers/Select";

const BEHAVIOUR_OPTIONS = [
  { value: "", label: "All behaviour" },
  { value: "clean", label: "Clean only" },
  ...(Object.keys(FLAG_META) as FlagId[]).map((f) => ({ value: f, label: FLAG_META[f].label, group: "Broke a rule" })),
];

export default function Journal() {
  const { trades, a, ctx } = useAnalysis();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const tagLibrary = useStore((s) => s.tagLibrary);
  const mistakeLibrary = useStore((s) => s.mistakeLibrary);
  const notes = useStore((s) => s.notes);
  const [q, setQ] = useState("");
  const [strategy, setStrategy] = useState("");
  const [tag, setTag] = useState("");
  const [outcome, setOutcome] = useState<"all" | "win" | "loss">("all");
  const [flag, setFlag] = useState<FlagId | "" | "clean">("");
  const [noteDay, setNoteDay] = useState<string | null>(null);
  const day = params.get("day");
  const tagOptions = [
    { value: "", label: "All tags" },
    ...tagLibrary.map((t) => ({ value: t, label: t, group: "Setup tags" })),

    ...mistakeLibrary.filter((m) => !tagLibrary.includes(m)).map((m) => ({ value: m, label: m, group: "Mistakes" })),
  ];

  const filtered = useMemo(() => {
    const ql = q.toLowerCase();
    return trades
      .filter((t) => {
        if (day && dayKey(t.closeTime) !== day) return false;
        if (ql && !`${t.symbol} ${t.notes} ${t.tags.join(" ")} ${t.mistakes.join(" ")}`.toLowerCase().includes(ql))
          return false;
        if (strategy && (t.strategyId ?? "none") !== strategy) return false;
        if (tag && !t.tags.includes(tag) && !t.mistakes.includes(tag)) return false;
        if (outcome === "win" && t.pnl <= 0) return false;
        if (outcome === "loss" && t.pnl >= 0) return false;
        const f = a.flags.get(t.id) ?? [];
        if (flag === "clean" && f.length) return false;
        if (flag && flag !== "clean" && !f.includes(flag)) return false;
        return true;
      })
      .sort((x, y) => +new Date(y.closeTime) - +new Date(x.closeTime));
  }, [trades, q, strategy, tag, outcome, flag, day, a.flags]);

  const byDay = useMemo(() => {
    const m = new Map<string, typeof filtered>();
    for (const t of filtered) {
      const k = dayKey(t.closeTime);
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(t);
    }
    return [...m.entries()];
  }, [filtered]);

  const total = filtered.reduce((s, t) => s + t.pnl, 0);
  const wins = filtered.filter((t) => t.pnl > 0).length;
  const anyFilter = q || strategy || tag || outcome !== "all" || flag || day;

  return (
    <div className="col" style={{ gap: 18 }}>
      <PageHead
        title="Journal"
        sub="Trades you close in Markets land here. Review them to see what you do well and what costs you."
        right={<GlobalFilters />}
      />

      <PositionsPanel />

      <div className="card" style={{ padding: 14 }} data-guide="journal-filters">
        <div className="row wrap">
          <div
            className="row grow"
            style={{
              minWidth: 220,
              background: "var(--bg2)",
              border: "1px solid var(--line)",
              borderRadius: 13,
              padding: "0 12px",
            }}
          >
            <Search size={16} className="muted" />
            <input
              className="input"
              style={{ border: 0, background: "transparent", boxShadow: "none", paddingLeft: 0 }}
              placeholder="Search symbol, notes, tags…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <Select
            className="inline"
            label="Strategy"
            value={strategy}
            onChange={setStrategy}
            options={[
              { value: "", label: "All strategies" },
              ...ctx.strategies.map((s) => ({ value: s.id, label: s.name })),
              { value: "none", label: "No strategy" },
            ]}
          />
          <Select className="inline" label="Tag" value={tag} onChange={setTag} options={tagOptions} />
          <Select className="inline" label="Behaviour" value={flag} onChange={setFlag} options={BEHAVIOUR_OPTIONS} />
          <div className="seg">
            {(["all", "win", "loss"] as const).map((o) => (
              <button key={o} className={outcome === o ? "on" : ""} onClick={() => setOutcome(o)}>
                {o === "all" ? "All" : o === "win" ? "Wins" : "Losses"}
              </button>
            ))}
          </div>
          {anyFilter && (
            <button
              className="btn ghost sm"
              onClick={() => {
                setQ("");
                setStrategy("");
                setTag("");
                setOutcome("all");
                setFlag("");
                setParams({});
              }}
            >
              <X size={14} /> Clear
            </button>
          )}
        </div>
        <div className="row wrap small" style={{ marginTop: 12, gap: 16 }}>
          {day && <span className="chip on"> {day}</span>}
          <span className="muted">{filtered.length} trades</span>
          <span className="muted">
            Win rate <b className="mono">{filtered.length ? pct(wins / filtered.length, 0) : NO_VALUE}</b>
          </span>
          <span className="muted">
            Net <Money v={total} className="bold" />
          </span>
        </div>
      </div>

      {byDay.map(([d, ts]) => {
        const net = ts.reduce((s, t) => s + t.pnl, 0);
        const note = notes.find((n) => n.date === d);
        return (
          <div key={d} className="card" style={{ padding: 0, overflow: "hidden" }}>
            <div className="day-head">
              <div className="row day-date">
                <div className="bold">
                  {new Date(d + "T12:00:00").toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "short",
                    day: "numeric",
                  })}
                </div>
                <span className="tiny muted">
                  {ts.length} trade{ts.length > 1 ? "s" : ""}
                </span>
                {note?.mood && <span className="chip">{emotionLabel(note.mood)}</span>}
              </div>
              <div className="day-total">
                <button className="btn ghost sm" onClick={() => setNoteDay(d)}>
                  <NotebookPen size={14} /> {note ? "Day notes" : "Add day notes"}
                </button>
                <Money v={net} className="bold" />
              </div>
            </div>
            {note && (note.plan || note.review) && (
              <div className="small muted" style={{ padding: "10px 18px", borderBottom: "1px solid var(--line)" }}>
                {note.plan && (
                  <div>
                    <b>Plan:</b> {note.plan}
                  </div>
                )}
                {note.review && (
                  <div>
                    <b>Review:</b> {note.review}
                  </div>
                )}
              </div>
            )}
            <div className="table-wrap" style={{ margin: 0, padding: "0 6px" }}>
              <table className="table trade-rows" data-guide="journal-trades">
                <tbody>
                  {ts.map((t) => {
                    const flags = a.flags.get(t.id) ?? [];
                    return (
                      <tr key={t.id} className="click" onClick={() => nav(`/trade/${t.id}`)}>
                        <td style={{ width: 210 }}>
                          <div className="row">
                            <SymbolDot symbol={t.symbol} />
                            <div>
                              <div className="bold">{t.symbol}</div>
                              <div className="tiny dim">
                                {new Date(t.openTime).toLocaleTimeString(undefined, {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}{" "}
                                · {fmtDuration(holdMinutes(t))}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`side-pill ${t.side}`}>{t.side}</span>
                        </td>
                        <td className="small hide-mobile">
                          {ctx.strategies.find((s) => s.id === t.strategyId)?.name ?? <span className="dim">-</span>}
                        </td>
                        <td className="hide-mobile" style={{ whiteSpace: "normal" }}>
                          <div className="chips">
                            {t.emotionBefore && (
                              <span className="chip">{EMOTIONS.find((e) => e.id === t.emotionBefore)?.label}</span>
                            )}
                            {t.tags.slice(0, 2).map((x) => (
                              <span key={x} className="chip">
                                {x}
                              </span>
                            ))}
                            {flags.slice(0, 2).map((f) => (
                              <span key={f} className="chip bad">
                                <FlagIcon id={f} /> {FLAG_META[f].label}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="r mono small">{rMult(tradeR(t))}</td>
                        <td className="r bold" style={{ width: 120 }}>
                          <Money v={t.pnl} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      {!byDay.length && (
        <div className="card empty">No trades match. Try clearing filters or changing the date range.</div>
      )}
      <DayNoteModal day={noteDay} onClose={() => setNoteDay(null)} />
    </div>
  );
}

function DayNoteModal({ day, onClose }: { day: string | null; onClose: () => void }) {
  const notes = useStore((s) => s.notes);
  const upsert = useStore((s) => s.upsertNote);
  const existing = notes.find((n) => n.date === day);
  const [n, setN] = useState<DayNote | null>(null);
  if (day && (!n || n.date !== day)) setN(existing ?? { date: day, plan: "", review: "" });
  if (!day || !n) return null;
  return (
    <Modal
      open={!!day}
      onClose={() => {
        setN(null);
        onClose();
      }}
      title={`Day notes · ${day}`}
      width={620}
      footer={
        <>
          <button
            className="btn ghost"
            onClick={() => {
              setN(null);
              onClose();
            }}
          >
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() => {
              upsert(n);
              setN(null);
              onClose();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div>
        <label className="label">Overall mood today</label>
        <div className="chips">
          {EMOTIONS.map((e) => (
            <button
              key={e.id}
              className={`chip ${n.mood === e.id ? "on" : ""}`}
              onClick={() => setN({ ...n, mood: n.mood === e.id ? undefined : (e.id as Emotion) })}
            >
              {e.label}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label className="label">Pre-market plan (bias, levels, news, max trades)</label>
        <textarea className="textarea" value={n.plan} onChange={(e) => setN({ ...n, plan: e.target.value })} />
      </div>
      <div className="field">
        <label className="label">End of day review (what went well, what to fix)</label>
        <textarea className="textarea" value={n.review} onChange={(e) => setN({ ...n, review: e.target.value })} />
      </div>
    </Modal>
  );
}
