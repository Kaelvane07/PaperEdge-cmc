import { useEffect, useMemo, useState } from "react";
import { Brain, Camera, ClipboardCheck, LineChart, Trash2, Upload } from "lucide-react";
import { useStore } from "../lib/store";
import type { Emotion, Market, Side, Trade } from "../lib/types";
import { EMOTIONS } from "../lib/types";
import { grossPnl, money, riskFromStop, toLocalInput, uid } from "../lib/format";
import { guessMarket } from "../lib/importers";
import { MAX_SHOTS, isInlineImage, safeLink } from "../lib/safety";
import { ChipPicker, Modal, Stars } from "./ui";
import { Select } from "./pickers/Select";
import { DateTimePicker } from "./pickers/DateTimePicker";

const MARKETS: Market[] = ["forex", "crypto", "stocks", "futures", "options", "indices", "other"];

function defaultMultiplier(symbol: string, market: Market) {
  const s = symbol.toUpperCase();
  if (market === "forex") return /^XAU/.test(s) ? 100 : /^XAG/.test(s) ? 5000 : 100000;
  if (market === "futures")
    return (
      (
        { ES: 50, MES: 5, NQ: 20, MNQ: 2, YM: 5, MYM: 0.5, RTY: 50, CL: 1000, GC: 100, MGC: 10 } as Record<
          string,
          number
        >
      )[s.replace(/[FGHJKMNQUVXZ]\d{1,2}$/, "")] ?? 1
    );
  if (market === "options") return 100;
  return 1;
}

type F = Record<string, string>;

function blank(accountId: string): Trade {
  const now = new Date();
  return {
    id: uid(),
    accountId,
    symbol: "",
    market: "forex",
    side: "long",
    openTime: new Date(now.getTime() - 3600000).toISOString(),
    closeTime: now.toISOString(),
    entry: 0,
    exit: 0,
    qty: 1,
    multiplier: 100000,
    fees: 0,
    pnl: 0,
    tags: [],
    mistakes: [],
    followedPlan: null,
    notes: "",
    lesson: "",
    screenshots: [],
    source: "manual",
    createdAt: now.toISOString(),
  };
}

export async function compressImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  await new Promise((res, rej) => {
    img.onload = res;
    img.onerror = rej;
    img.src = url;
  });
  const scale = Math.min(1, 1400 / img.width);
  const c = document.createElement("canvas");
  c.width = img.width * scale;
  c.height = img.height * scale;
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return c.toDataURL("image/jpeg", 0.78);
}

export function TradeForm() {
  const editing = useStore((s) => s.editing);
  const close = useStore((s) => s.closeTradeForm);
  const accounts = useStore((s) => s.accounts);
  const strategies = useStore((s) => s.strategies);
  const tagLibrary = useStore((s) => s.tagLibrary);
  const mistakeLibrary = useStore((s) => s.mistakeLibrary);
  const upsert = useStore((s) => s.upsertTrade);
  const del = useStore((s) => s.deleteTrade);
  const addTag = useStore((s) => s.addTag);
  const addMistake = useStore((s) => s.addMistake);
  const filters = useStore((s) => s.filters);
  const currency = useStore((s) => s.settings.currency);

  const [t, setT] = useState<Trade | null>(null);
  const [f, setF] = useState<F>({});
  const [pnlManual, setPnlManual] = useState(false);
  const [err, setErr] = useState("");
  const [shotUrl, setShotUrl] = useState("");

  useEffect(() => {
    if (!editing) return;
    const base =
      editing === "new" ? blank(filters.accountId !== "all" ? filters.accountId : (accounts[0]?.id ?? "")) : editing;
    setT(base);
    setF({
      symbol: base.symbol,
      entry: base.entry ? String(base.entry) : "",
      exit: base.exit ? String(base.exit) : "",
      qty: String(base.qty),
      multiplier: String(base.multiplier),
      stop: base.stop !== undefined ? String(base.stop) : "",
      target: base.target !== undefined ? String(base.target) : "",
      fees: String(base.fees || ""),
      pnl: editing === "new" ? "" : String(base.pnl),
      risk: base.riskAmount !== undefined && base.stop === undefined ? String(base.riskAmount) : "",
      openTime: toLocalInput(base.openTime),
      closeTime: toLocalInput(base.closeTime),
    });
    setPnlManual(editing !== "new");
    setErr("");
  }, [editing]);

  const n = (k: string) => (f[k] === "" || f[k] === undefined ? NaN : parseFloat(f[k]));
  const calc = useMemo(() => {
    if (!t) return { gross: NaN, risk: undefined as number | undefined, net: NaN };
    const base = {
      side: t.side,
      entry: n("entry"),
      exit: n("exit"),
      qty: n("qty") || 0,
      multiplier: n("multiplier") || 1,
    };
    const gross = grossPnl(base);
    const net = gross - (n("fees") || 0);
    const risk =
      riskFromStop({ ...base, stop: Number.isNaN(n("stop")) ? undefined : n("stop") }) ??
      (Number.isNaN(n("risk")) ? undefined : n("risk"));
    return { gross, net, risk };
  }, [t, f]);

  if (!t) return null;
  const set = (p: Partial<Trade>) => setT({ ...t, ...p });
  const setField = (k: string, v: string) => setF((o) => ({ ...o, [k]: v }));
  const pnlValue = pnlManual ? f.pnl : Number.isFinite(calc.net) ? calc.net.toFixed(2) : "";
  const pnlNum = parseFloat(pnlValue);
  const r = calc.risk && Number.isFinite(pnlNum) ? pnlNum / calc.risk : undefined;

  const save = () => {
    if (!f.symbol.trim()) return setErr("Symbol is required");
    if (!t.accountId) return setErr("Pick an account (create one in Settings)");
    if (!Number.isFinite(pnlNum)) return setErr("Enter entry/exit/size or a P&L amount");
    const open = new Date(f.openTime),
      cls = new Date(f.closeTime || f.openTime);
    if (isNaN(+open)) return setErr("Open time is invalid");
    if (cls < open) return setErr("Close time is before open time");
    const out: Trade = {
      ...t,
      symbol: f.symbol.trim().toUpperCase(),
      entry: n("entry") || 0,
      exit: Number.isFinite(n("exit")) ? n("exit") : n("entry") || 0,
      qty: n("qty") || 1,
      multiplier: n("multiplier") || 1,
      stop: Number.isNaN(n("stop")) ? undefined : n("stop"),
      target: Number.isNaN(n("target")) ? undefined : n("target"),
      fees: n("fees") || 0,
      pnl: +pnlNum.toFixed(2),
      riskAmount: calc.risk,
      openTime: open.toISOString(),
      closeTime: cls.toISOString(),
      reviewed: t.status === "open" ? t.reviewed : true,
    };
    upsert(out);
    close();
  };

  const onSymbolBlur = () => {
    if (!f.symbol) return;
    const m = guessMarket(f.symbol);
    const market = t.symbol ? t.market : m;
    set({ symbol: f.symbol.toUpperCase(), market });
    if (editing === "new") setField("multiplier", String(defaultMultiplier(f.symbol, market)));
  };

  const addShot = async (files: FileList | null) => {
    if (!files) return;
    const urls = await Promise.all([...files].slice(0, 4).map(compressImage));
    set({ screenshots: [...t.screenshots, ...urls].slice(0, MAX_SHOTS) });
  };

  return (
    <Modal
      open={!!editing}
      onClose={close}
      title={editing === "new" ? "Log a trade " : `Edit ${t.symbol}`}
      footer={
        <>
          {err && <span className="neg small grow">{err}</span>}
          {editing !== "new" && (
            <button
              className="btn danger"
              onClick={() => {
                if (confirm("Delete this trade?")) {
                  del(t.id);
                  close();
                }
              }}
            >
              <Trash2 size={16} /> Delete
            </button>
          )}
          <button className="btn ghost" onClick={close}>
            Cancel
          </button>
          <button className="btn primary" onClick={save}>
            Save trade
          </button>
        </>
      }
    >
      <section>
        <h4 className="section-h">
          <LineChart size={15} /> Execution
        </h4>
        <div className="form-grid">
          <div className="field s2">
            <label className="label">Symbol</label>
            <input
              className="input"
              autoFocus
              placeholder="EURUSD, BTCUSDT, AAPL, NQ…"
              value={f.symbol}
              onChange={(e) => setField("symbol", e.target.value)}
              onBlur={onSymbolBlur}
            />
          </div>
          <div className="field">
            <label className="label">Side</label>
            <div className="seg long-short" style={{ width: "100%" }}>
              {(["long", "short"] as Side[]).map((s) => (
                <button
                  type="button"
                  key={s}
                  style={{ flex: 1 }}
                  className={`${t.side === s ? "on" : ""} ${s}`}
                  onClick={() => set({ side: s })}
                >
                  {s === "long" ? "Long" : "Short"}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label className="label">Account</label>
            <Select
              label="Account"
              value={t.accountId}
              onChange={(accountId) => set({ accountId })}
              options={accounts.map((a) => ({ value: a.id, label: a.name, hint: a.broker }))}
            />
          </div>
          <div className="field s2">
            <label className="label">Opened</label>
            <DateTimePicker label="Opened" value={f.openTime} onChange={(v) => setField("openTime", v)} />
          </div>
          <div className="field s2">
            <label className="label">Closed</label>
            <DateTimePicker label="Closed" value={f.closeTime} onChange={(v) => setField("closeTime", v)} />
          </div>
          <div className="field">
            <label className="label">Entry price</label>
            <input
              className="input mono"
              inputMode="decimal"
              value={f.entry}
              onChange={(e) => setField("entry", e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label">Exit price</label>
            <input
              className="input mono"
              inputMode="decimal"
              value={f.exit}
              onChange={(e) => setField("exit", e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label">Size (lots / qty)</label>
            <input
              className="input mono"
              inputMode="decimal"
              value={f.qty}
              onChange={(e) => setField("qty", e.target.value)}
            />
          </div>
          <div className="field">
            <label
              className="label"
              title="Value of a 1.0 price move per 1 unit of size. Forex lot = 100000, XAUUSD = 100, ES = 50, NQ = 20, stocks/crypto = 1"
            >
              Point value{" "}
            </label>
            <input
              className="input mono"
              inputMode="decimal"
              value={f.multiplier}
              onChange={(e) => setField("multiplier", e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label">Stop loss</label>
            <input
              className="input mono"
              inputMode="decimal"
              placeholder="recommended"
              value={f.stop}
              onChange={(e) => setField("stop", e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label">Take profit</label>
            <input
              className="input mono"
              inputMode="decimal"
              value={f.target}
              onChange={(e) => setField("target", e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label">Fees + commission</label>
            <input
              className="input mono"
              inputMode="decimal"
              value={f.fees}
              onChange={(e) => setField("fees", e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label">Market</label>
            <Select
              label="Market"
              value={t.market}
              onChange={(market: Market) => set({ market })}
              options={MARKETS.map((m) => ({ value: m, label: m[0].toUpperCase() + m.slice(1) }))}
            />
          </div>
          <div className="field s2">
            <label className="label">
              Net P&L{" "}
              {pnlManual ? (
                <button
                  type="button"
                  className="btn ghost sm"
                  style={{ padding: "0 6px" }}
                  onClick={() => setPnlManual(false)}
                >
                  Use auto
                </button>
              ) : (
                <span className="dim">(auto, type to override)</span>
              )}
            </label>
            <input
              className={`input mono ${pnlNum > 0 ? "pos" : pnlNum < 0 ? "neg" : ""}`}
              style={{ fontSize: 18, fontWeight: 600 }}
              inputMode="decimal"
              value={pnlValue}
              onChange={(e) => {
                setPnlManual(true);
                setField("pnl", e.target.value);
              }}
            />
          </div>
          {Number.isNaN(n("stop")) && (
            <div className="field">
              <label className="label">Or $ risked</label>
              <input
                className="input mono"
                inputMode="decimal"
                value={f.risk}
                onChange={(e) => setField("risk", e.target.value)}
              />
            </div>
          )}
          <div className="field" style={{ justifyContent: "flex-end" }}>
            <div className="card" style={{ padding: "8px 12px", borderRadius: 13 }}>
              <div className="tiny muted">Risk · R-multiple</div>
              <div className="mono bold">
                {calc.risk ? money(calc.risk, currency) : "-"} ·{" "}
                <span className={r !== undefined ? (r >= 0 ? "pos" : "neg") : "dim"}>
                  {r !== undefined ? `${r >= 0 ? "+" : ""}${r.toFixed(2)}R` : "no stop"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section>
        <h4 className="section-h">
          <ClipboardCheck size={15} /> Setup & plan
        </h4>
        <div className="col" style={{ gap: 14 }}>
          <div className="form-grid">
            <div className="field s2">
              <label className="label">Strategy (from your Playbook)</label>
              <Select
                label="Strategy"
                value={t.strategyId ?? ""}
                onChange={(id) => set({ strategyId: id || undefined })}
                options={[
                  { value: "", label: "No strategy" },
                  ...strategies.map((s) => ({ value: s.id, label: s.name })),
                ]}
              />
            </div>
            <div className="field s2">
              <label className="label">Did you follow your plan?</label>
              <div className="seg" style={{ width: "100%" }}>
                {[
                  { v: true, l: "Yes" },
                  { v: false, l: "No" },
                  { v: null, l: "Not sure" },
                ].map((o) => (
                  <button
                    type="button"
                    key={String(o.v)}
                    style={{ flex: 1 }}
                    className={t.followedPlan === o.v ? "on" : ""}
                    onClick={() => set({ followedPlan: o.v })}
                  >
                    {o.l}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {t.strategyId && (
            <div className="card" style={{ padding: 14, background: "var(--bg2)" }}>
              <div className="tiny muted" style={{ marginBottom: 6 }}>
                Rules for this strategy
              </div>
              {strategies
                .find((s) => s.id === t.strategyId)
                ?.rules.map((rule) => (
                  <div key={rule} className="small">
                    • {rule}
                  </div>
                ))}
            </div>
          )}
          <div>
            <label className="label">Setup tags</label>
            <ChipPicker
              options={tagLibrary}
              value={t.tags}
              onChange={(v) => set({ tags: v })}
              onAdd={addTag}
              placeholder="+ new tag"
            />
          </div>
          <div className="row wrap" style={{ gap: 30 }}>
            <div>
              <label className="label">Confidence before entry</label>
              <Stars value={t.confidence} onChange={(v) => set({ confidence: v })} />
            </div>
            <div>
              <label className="label">Execution grade</label>
              <Stars value={t.rating} onChange={(v) => set({ rating: v })} />
            </div>
          </div>
        </div>
      </section>

      <section>
        <h4 className="section-h">
          <Brain size={15} /> Psychology
        </h4>
        <div className="col" style={{ gap: 14 }}>
          {(["emotionBefore", "emotionAfter"] as const).map((k) => (
            <div key={k}>
              <label className="label">
                {k === "emotionBefore" ? "How did you feel before entering?" : "How did you feel after?"}
              </label>
              <div className="chips">
                {EMOTIONS.map((e) => (
                  <button
                    type="button"
                    key={e.id}
                    className={`chip ${t[k] === e.id ? "on" : ""}`}
                    onClick={() => set({ [k]: t[k] === e.id ? undefined : (e.id as Emotion) })}
                  >
                    {e.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div>
            <label className="label">Mistakes (be honest, this is where the money is)</label>
            <ChipPicker
              options={mistakeLibrary}
              value={t.mistakes}
              onChange={(v) => set({ mistakes: v })}
              onAdd={addMistake}
              tone="bad"
              placeholder="+ new mistake"
            />
          </div>
        </div>
      </section>

      <section>
        <h4 className="section-h">
          <Camera size={15} /> Notes & screenshots
        </h4>
        <div className="form-grid">
          <div className="field s2">
            <label className="label">What happened? Why did you take it?</label>
            <textarea className="textarea" value={t.notes} onChange={(e) => set({ notes: e.target.value })} />
          </div>
          <div className="field s2">
            <label className="label">Lesson learned</label>
            <textarea className="textarea" value={t.lesson} onChange={(e) => set({ lesson: e.target.value })} />
          </div>
          <div className="field s4">
            <div className="row wrap">
              <label className="btn sm">
                <Upload size={15} /> Upload chart
                <input type="file" accept="image/*" multiple hidden onChange={(e) => addShot(e.target.files)} />
              </label>
              <input
                className="input grow"
                style={{ minWidth: 200 }}
                placeholder="…or paste a TradingView snapshot link and press Enter"
                value={shotUrl}
                onChange={(e) => setShotUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && shotUrl.trim()) {
                    e.preventDefault();
                    const link = safeLink(shotUrl.trim());
                    if (!link) return setErr("Chart links must start with https://");
                    set({ screenshots: [...t.screenshots, link].slice(0, MAX_SHOTS) });
                    setShotUrl("");
                  }
                }}
              />
            </div>
            {t.screenshots.length > 0 && (
              <div className="grid g4" style={{ marginTop: 12 }}>
                {t.screenshots.map((s, i) => (
                  <div key={i} style={{ position: "relative" }}>
                    {isInlineImage(s) ? (
                      <img src={s} className="shot" alt="" />
                    ) : (
                      safeLink(s) && (
                        <a className="chip" href={safeLink(s)!} target="_blank" rel="noopener noreferrer">
                          Chart link
                        </a>
                      )
                    )}
                    <button
                      type="button"
                      className="btn icon sm"
                      style={{ position: "absolute", top: 6, right: 6 }}
                      onClick={() => set({ screenshots: t.screenshots.filter((_, j) => j !== i) })}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </Modal>
  );
}
