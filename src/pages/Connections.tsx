import { useMemo, useRef, useState } from "react";
import { CheckCircle2, FileUp, Plug, Upload } from "lucide-react";
import { useStore } from "../lib/store";
import {
  FIELD_LABELS,
  PLATFORMS,
  REQUIRED,
  autoMap,
  detectPlatform,
  parseCsvText,
  rowsToTrades,
  type FieldKey,
  type Platform,
} from "../lib/importers";
import { money, uid } from "../lib/format";
import { MAX_CSV_BYTES, MAX_CSV_ROWS } from "../lib/safety";
import { Modal, Money, PageHead, useToast } from "../components/ui";
import { Select } from "../components/pickers/Select";

const SAMPLE = `Ticket,Open Time,Type,Volume,Symbol,Price,S / L,T / P,Close Time,Close Price,Commission,Swap,Profit
1001,2026.11.10 08:15:00,buy,0.50,EURUSD,1.08520,1.08320,1.08920,2026.11.10 10:02:11,1.08870,-3.50,0,175.00
1002,2026.11.10 13:40:00,sell,0.30,XAUUSD,2381.40,2386.40,2371.40,2026.11.10 14:05:43,2385.90,-2.10,0,-135.00
1003,2026.11.11 09:01:00,buy,1.00,GBPUSD,1.27010,,,2026.11.11 09:20:00,1.26810,-7.00,0,-200.00`;

export default function Connections() {
  const accounts = useStore((s) => s.accounts);
  const trades = useStore((s) => s.trades);
  const [platform, setPlatform] = useState<Platform | null>(null);
  const { toast, toastNode } = useToast();

  const sources = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of trades) m.set(t.source, (m.get(t.source) ?? 0) + 1);
    return m;
  }, [trades]);

  return (
    <div className="col" style={{ gap: 18 }}>
      {toastNode}
      <PageHead title="Import" sub="Bring past trades in with a CSV export from your platform." />

      <div className="grid g4">
        {PLATFORMS.map((p) => {
          const n = sources.get(`csv:${p.id}`) ?? 0;
          return (
            <button
              key={p.id}
              className="card"
              style={{ textAlign: "left", cursor: "pointer", transition: "transform .15s, border-color .15s" }}
              onClick={() => setPlatform(p)}
              onMouseEnter={(e) => (e.currentTarget.style.transform = "translateY(-3px)")}
              onMouseLeave={(e) => (e.currentTarget.style.transform = "")}
            >
              <div className="row between">
                <div
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: 15,
                    background: "var(--panel2)",
                    border: "1px solid var(--line2)",
                    color: "var(--text)",
                    display: "grid",
                    placeItems: "center",
                    fontWeight: 600,
                    fontSize: 15,
                  }}
                >
                  {p.name
                    .split(" ")
                    .map((w) => w[0])
                    .join("")
                    .slice(0, 2)}
                </div>
                {n > 0 ? (
                  <span className="chip good">
                    <CheckCircle2 size={13} /> {n} trades
                  </span>
                ) : (
                  <span className="chip">{p.kind}</span>
                )}
              </div>
              <div className="bold" style={{ marginTop: 14, fontSize: 16 }}>
                {p.name}
              </div>
              <div className="tiny muted" style={{ marginTop: 4 }}>
                {n > 0 ? "Imported, add more" : "Import CSV export"}
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid g2">
        <div className="card">
          <div className="card-title">Your accounts</div>
          <div className="col">
            {accounts.map((a) => {
              const ts = trades.filter((t) => t.accountId === a.id);
              const net = ts.reduce((s, t) => s + t.pnl, 0);
              return (
                <div
                  key={a.id}
                  className="row between"
                  style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}
                >
                  <div className="row">
                    <div style={{ width: 12, height: 12, borderRadius: 4, background: a.color }} />
                    <div>
                      <div className="bold">{a.name}</div>
                      <div className="tiny dim">
                        {a.broker} · {ts.length} trades
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="mono bold">{money(a.startingBalance + net, a.currency)}</div>
                    <Money v={net} className="tiny" />
                  </div>
                </div>
              );
            })}
            <div className="tiny dim">Manage accounts in Settings.</div>
          </div>
        </div>
        <div className="card">
          <div className="card-title">
            <Plug size={16} /> How importing works
          </div>
          <div className="small muted" style={{ lineHeight: 1.7 }}>
            Your journal and imported files stay <b>in this browser</b>. They are not uploaded. Export your history from
            any platform as CSV and drop it in. We auto-detect the format (MT4/MT5, cTrader, TradingView, Binance,
            Bybit, OKX, Tradovate, NinjaTrader, IBKR), map the columns, and <b>skip duplicates</b>, so you can re-import
            the same file every week safely.
            <br />
            <br /> After importing, open each trade to add your strategy, tags, emotions and notes. That's where the
            insights come from.
          </div>
        </div>
      </div>

      <div className="tiny dim">
        Platform names belong to their owners. PaperEdge is not affiliated with or endorsed by them.
      </div>
      <ImportModal
        platform={platform}
        onClose={() => setPlatform(null)}
        onDone={(msg) => {
          toast(msg);
          setPlatform(null);
        }}
      />
    </div>
  );
}

function ImportModal({
  platform,
  onClose,
  onDone,
}: {
  platform: Platform | null;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const accounts = useStore((s) => s.accounts);
  const upsertAccount = useStore((s) => s.upsertAccount);
  const addTrades = useStore((s) => s.addTrades);
  const currency = useStore((s) => s.settings.currency);
  const [accountId, setAccountId] = useState("");
  const [parsed, setParsed] = useState<{ headers: string[]; rows: Record<string, string>[]; name: string } | null>(
    null,
  );
  const [map, setMap] = useState<Partial<Record<FieldKey, string>>>({});
  const [detected, setDetected] = useState("");
  const [over, setOver] = useState(false);
  const [symbolHint, setSymbolHint] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setParsed(null);
    setMap({});
    setDetected("");
    setAccountId("");
  };
  const close = () => {
    reset();
    onClose();
  };

  const load = (text: string, name: string) => {
    const p = parseCsvText(text);
    if (p.rows.length > MAX_CSV_ROWS) return alert("That file has too many rows. Import up to 20,000 at a time.");
    if (!p.headers.length) return alert("Couldn't read any columns from that file.");
    setParsed({ ...p, name });

    const fromName = name
      .replace(/\.[a-z]+$/i, "")
      .split(/[_\s-]+/)
      .filter(
        (x) =>
          /^[A-Z][A-Z0-9!.]{2,}$/.test(x) &&
          !/^(BINANCE|BYBIT|OANDA|FX|NASDAQ|NYSE|CME|COMEX|FOREXCOM|CAPITALCOM|PEPPERSTONE|ICMARKETS|TVC|CSV)$/.test(x),
      );
    setSymbolHint(fromName[fromName.length - 1] ?? "");
    setMap(autoMap(p.headers));
    setDetected(detectPlatform(p.headers));
  };
  const onFile = async (f?: File | null) => {
    if (!f) return;
    if (/\.(xlsx?|xml|htm|html)$/i.test(f.name))
      return alert("Please save the report as CSV first (File → Save As → CSV), then drop it here.");
    if (f.size > MAX_CSV_BYTES) return alert("That file is too large. The limit is 5 MB.");
    load(await f.text(), f.name);
  };

  const pid = platform?.id === "generic" ? detected || "generic" : (platform?.id ?? "generic");
  const accId = accountId || accounts[0]?.id || "";
  const preview = useMemo(
    () =>
      parsed && accId
        ? rowsToTrades(parsed.rows, map, { accountId: accId, platform: pid, fallbackSymbol: symbolHint })
        : null,
    [parsed, map, accId, pid, symbolHint],
  );
  const missing = REQUIRED.filter((f) => !map[f] && !(f === "symbol" && symbolHint)) as FieldKey[];
  const tvCollapsed = pid === "tradingview" && parsed?.headers.some((h) => /trade\s*#/i.test(h));

  const doImport = () => {
    if (!preview) return;
    let target = accId;
    if (accountId === "__new" && platform) {
      target = uid();
      upsertAccount({
        id: target,
        name: `${platform.name} account`,
        broker: platform.name,
        currency,
        startingBalance: 10000,
        color: platform.color,
      });
      preview.trades.forEach((t) => (t.accountId = target));
    }
    const r = addTrades(preview.trades);
    reset();
    onDone(`Imported ${r.added} trades${r.skipped ? ` · ${r.skipped} duplicates skipped` : ""} `);
  };

  if (!platform) return null;
  return (
    <Modal
      open={!!platform}
      onClose={close}
      title={`Import from ${platform.name}`}
      footer={
        parsed ? (
          <>
            <button className="btn ghost" onClick={reset}>
              Back
            </button>
            <button
              className="btn primary"
              disabled={!preview?.trades.length || (!tvCollapsed && missing.length > 0)}
              onClick={doImport}
            >
              <Upload size={16} /> Import {preview?.trades.length ?? 0} trades
            </button>
          </>
        ) : undefined
      }
    >
      {!parsed ? (
        <>
          <div>
            <div className="section-h">How to export</div>
            <ol className="small" style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8 }}>
              {platform.how.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ol>
          </div>
          <div className="field">
            <label className="label">Import into account</label>
            <Select
              label="Import into account"
              value={accountId || accounts[0]?.id || ""}
              onChange={setAccountId}
              options={[
                ...accounts.map((a) => ({ value: a.id, label: a.name, hint: a.broker })),
                { value: "__new", label: `Create a new ${platform.name} account` },
              ]}
            />
          </div>
          <div
            className={`dropzone ${over ? "over" : ""}`}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              onFile(e.dataTransfer.files[0]);
            }}
          >
            <FileUp size={36} className="muted" />
            <div className="bold" style={{ marginTop: 10 }}>
              Drop your CSV here or click to browse
            </div>
            <div className="tiny muted">CSV / TXT · stays on your device</div>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.txt,text/csv"
              hidden
              onChange={(e) => onFile(e.target.files?.[0])}
            />
          </div>
          <button
            className="btn ghost sm"
            style={{ alignSelf: "flex-start" }}
            onClick={() => load(SAMPLE, "sample-mt5.csv")}
          >
            Try with a sample MT5 file
          </button>
        </>
      ) : (
        <>
          <div className="row wrap small">
            <span className="chip on"> {parsed.name}</span>
            <span className="chip">{parsed.rows.length} rows</span>
            <span className="chip info">Detected: {PLATFORMS.find((p) => p.id === detected)?.name ?? "Generic"}</span>
            {accountId === "__new" && <span className="chip warn">New account will be created</span>}
          </div>
          {(tvCollapsed || !map.symbol) && (
            <div className="field" style={{ maxWidth: 320 }}>
              <label className="label">Symbol for these trades (file has no symbol column)</label>
              <input
                className="input"
                value={symbolHint}
                onChange={(e) => setSymbolHint(e.target.value.toUpperCase())}
                placeholder="e.g. BTCUSDT"
              />
            </div>
          )}
          {!tvCollapsed && (
            <div>
              <div className="section-h">Column mapping</div>
              <div className="form-grid">
                {(Object.keys(FIELD_LABELS) as FieldKey[]).map((f) => (
                  <div key={f} className="field">
                    <label className="label">
                      {FIELD_LABELS[f]}
                      {REQUIRED.includes(f) && <span className="neg"> *</span>}
                    </label>
                    <Select
                      label={FIELD_LABELS[f]}
                      invalid={REQUIRED.includes(f) && !map[f]}
                      value={map[f] ?? ""}
                      onChange={(header) => setMap({ ...map, [f]: header || undefined })}
                      options={[
                        { value: "", label: "Not mapped" },
                        ...[...new Set(parsed.headers.filter(Boolean))].map((h) => ({
                          value: h,
                          label: h,
                          hint: parsed.rows[0]?.[h]?.slice(0, 24),
                        })),
                      ]}
                    />
                  </div>
                ))}
              </div>
              {missing.length > 0 && (
                <div className="neg small" style={{ marginTop: 8 }}>
                  Map required fields: {missing.map((m) => FIELD_LABELS[m]).join(", ")}
                </div>
              )}
            </div>
          )}
          <div>
            <div className="section-h">
              Preview ({preview?.trades.length ?? 0} trades
              {preview?.errors.length ? `, ${preview.errors.length} rows skipped` : ""})
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Symbol</th>
                    <th>Side</th>
                    <th>Opened</th>
                    <th className="r">Entry</th>
                    <th className="r">Exit</th>
                    <th className="r">Size</th>
                    <th className="r">P&L</th>
                  </tr>
                </thead>
                <tbody>
                  {preview?.trades.slice(0, 6).map((t) => (
                    <tr key={t.id}>
                      <td className="bold">{t.symbol}</td>
                      <td>
                        <span className={`side-pill ${t.side}`}>{t.side}</span>
                      </td>
                      <td className="small">{new Date(t.openTime).toLocaleString()}</td>
                      <td className="r mono">{t.entry}</td>
                      <td className="r mono">{t.exit}</td>
                      <td className="r mono">{t.qty}</td>
                      <td className="r">
                        <Money v={t.pnl} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview?.errors.slice(0, 4).map((e) => (
              <div key={e.row} className="tiny neg">
                Row {e.row}: {e.reason}
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
