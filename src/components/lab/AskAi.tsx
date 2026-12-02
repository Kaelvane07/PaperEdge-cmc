import { useEffect, useRef, useState } from "react";
import { Check, Send, Square, X } from "lucide-react";
import { Link } from "react-router-dom";
import { Bot as BotIcon } from "lucide-react";
import { api, useLive, usePortfolioPick, useSession, type BotProposal, type Found } from "../../lib/api";
import { describeStrategy } from "../../lib/lab";
import { money } from "../../lib/format";
import type { Frame, Tested } from "../../lib/lab";
import { pctText, useFees } from "../../lib/fees";
import { FeePen } from "../FeePen";
import { SymbolDot } from "../ui";
import { SearchBox } from "../practice/shared";
import { Pip } from "../Pip";
import { LoadError, RowsSkeleton } from "../Skeleton";
import { TestSkeleton } from "./TestCard";
import { AiResult } from "./AiResult";
import { SAMPLE, sampleLab, type SampleTurn } from "../../lib/sample";

export type AgentTest = Tested & { ref: string; asset: string; symbol: string; tf: Frame; original?: Tested };
interface Step {
  id: number;
  label: string;
  status: "running" | "done" | "error";
}
interface Job {
  status: "running" | "done" | "error";
  steps: Step[];
  reply?: string;
  tested?: AgentTest[];
  skipped?: string[];
  leftPct?: number;
  needsMarket?: boolean;
  proposals?: BotProposal[];
  error?: string;
}
export type Market = Pick<Found, "id" | "symbol">;
const POPULAR: Market[] = [
  { id: "c:BTC", symbol: "BTC" },
  { id: "c:ETH", symbol: "ETH" },
  { id: "c:SOL", symbol: "SOL" },
  { id: "c:XRP", symbol: "XRP" },
  { id: "m:5176", symbol: "XAUT" },
  { id: "m:36992", symbol: "NVDAX" },
];

function MarketPicker({ onPick }: { onPick: (m: Market) => void }) {
  return (
    <div className="market-pick">
      <div className="chips">
        {POPULAR.map((m) => (
          <button key={m.id} type="button" className="chip market-chip" onClick={() => onPick(m)}>
            <SymbolDot asset={m.id} symbol={m.symbol} size={18} />
            {m.symbol}
          </button>
        ))}
      </div>
      <SearchBox placeholder="Or search any coin, stock token or gold" onPick={(f) => onPick(f)} />
    </div>
  );
}

function CreditBar({ pct, resets }: { pct: number; resets: number }) {
  const when = new Date(resets).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const tone = pct <= 10 ? "neg" : pct <= 30 ? "warn" : "";
  return (
    <div
      className="credit"
      title={`Each answer uses credit by how much work it takes. Resets on ${when}.`}
      role="meter"
      aria-label="AI credit left this month"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <span className="tiny dim">AI credit</span>
      <span className={`credit-track ${tone}`}>
        <span style={{ width: `${pct}%` }} />
      </span>
      <span className="tiny mono">{pct}%</span>
    </div>
  );
}
interface Turn {
  id: number;
  message: string;
  steps: Step[];
  reply: string;
  tested: AgentTest[];
  skipped: string[];
  needsMarket?: boolean;
  proposals: BotProposal[];
  sample?: boolean;
}

const IDEAS = [
  "Test a 50-day trend strategy",
  "Which weekday does BTC rise most often?",
  "Compare a 20-day and a 55-day breakout",
  "How big are ETH's daily swings this year?",
];

interface Props {
  onReplay: () => void;
  seed?: { text: string; market: Market | null; key: number } | null;
  onChat?: (has: boolean) => void;
}

export function AskAi({ onReplay, seed, onChat }: Props) {
  const { handle, askJoin, config, say } = useSession();
  const { data: status, error } = useLive<{ enabled: boolean; leftPct: number; resets: number }>("lab");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState<{ message: string; steps: Step[] } | null>(null);
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [left, setLeft] = useState<number | null>(null);

  const [market, setMarket] = useState<Market | null>(null);
  const [changing, setChanging] = useState(false);
  const stopped = useRef(false);
  const { fees } = useFees("backtest");
  const end = useRef<HTMLDivElement>(null);
  const [samples, setSamples] = useState<{ recorded: number | null; turns: SampleTurn[] } | null>(null);
  useEffect(() => {
    void sampleLab().then(setSamples);
  }, []);
  useEffect(() => {
    onChat?.(turns.length > 0 || !!pending);
  }, [turns.length, pending, onChat]);
  useEffect(() => {
    if (!seed) return;
    setMessage(seed.text);
    if (seed.market) setMarket(seed.market);
  }, [seed]);

  useEffect(() => {
    if (pending || turns.length) end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [pending, turns.length]);
  useEffect(() => () => void (stopped.current = true), []);

  if (!status) return error ? <LoadError error={error} /> : <RowsSkeleton rows={3} />;
  const live = status.enabled && !SAMPLE;
  const recorded = samples?.turns.length ? samples : null;
  const recordedOn = recorded?.recorded
    ? new Date(recorded.recorded).toLocaleDateString(undefined, { day: "numeric", month: "short" })
    : null;
  const showSample = (t: SampleTurn) =>
    setTurns((all) => [
      ...all,
      {
        id: Date.now(),
        message: t.message,
        steps: t.steps,
        reply: t.reply,
        tested: t.tested as AgentTest[],
        skipped: t.skipped,
        proposals: (t.proposals ?? []) as BotProposal[],
        sample: true,
      },
    ]);
  const sampleList = recorded && (
    <div className="ai-samples">
      <span className="tiny dim">
        Sample answers{recordedOn ? `, recorded ${recordedOn}` : ""} on real CMC data. No AI credit used.
      </span>
      <div className="chips">
        {recorded.turns.map((t, i) => (
          <button
            key={t.message}
            type="button"
            className="chip"
            data-guide={t.proposals?.length ? "sample-bot" : `sample-${i + 1}`}
            onClick={() => showSample(t)}
          >
            {t.message}
          </button>
        ))}
      </div>
    </div>
  );
  if (!live && !recorded) {
    return (
      <div className="card empty lab-off">
        <Pip size={44} />
        <h3>AI chat isn't switched on yet</h3>
        {config && !config.isPublic ? (
          <p>
            Add <code>OPENAI_API_KEY</code> (or <code>ANTHROPIC_API_KEY</code>) to the <code>.env</code> file and
            restart. It's billed to that account.
          </p>
        ) : (
          <p>Replay still works: trade past candles yourself.</p>
        )}
        <button className="btn primary" onClick={onReplay}>
          Open Replay
        </button>
      </div>
    );
  }

  const send = async (again?: { text: string; market: Market }) => {
    if (!handle) return askJoin();
    const text = again?.text ?? message.trim();
    const picked = again?.market ?? market;
    if (!text || !consent || pending) return;
    stopped.current = false;
    setPending({ message: text, steps: [] });
    setMessage("");
    const last = [...turns].reverse().find((t) => t.tested.length);
    try {
      const { job } = await api<{ job: string }>("lab/chat", {
        asset: picked?.id,
        fees,
        message: text,
        consent,
        earlier: turns.flatMap((t) => [
          { role: "user", text: t.message },
          {
            role: "assistant",
            text: [
              t.reply,
              t.tested.length
                ? `Tested: ${t.tested.map((x) => `${x.strategy.name} on ${x.symbol} ${x.tf}`).join("; ")}`
                : "",
            ]
              .filter(Boolean)
              .join("\n"),
          },
        ]),

        previous: last?.tested.map((t) => t.strategy) ?? [],
      });
      let state: Job = { status: "running", steps: [] };
      while (state.status === "running" && !stopped.current) {
        await new Promise((r) => setTimeout(r, 900));
        state = await api<Job>(`lab/jobs/${job}`);
        setPending({ message: text, steps: state.steps });
      }
      if (state.status === "error") throw new Error(state.error);
      if (state.status === "done") {
        setTurns((all) => [
          ...all,
          {
            id: Date.now(),
            message: text,
            steps: state.steps,
            reply: state.reply ?? "",
            tested: state.tested ?? [],
            skipped: state.skipped ?? [],
            needsMarket: state.needsMarket,
            proposals: state.proposals ?? [],
          },
        ]);
        if (typeof state.leftPct === "number") setLeft(state.leftPct);

        const lastTest = state.tested?.at(-1);
        if (lastTest) setMarket({ id: lastTest.asset, symbol: lastTest.symbol });
      }
    } catch (e) {
      say((e as Error).message, true);
      if (!again) setMessage(text);
    } finally {
      setPending(null);
    }
  };

  const pickFor = (turn: Turn, m: Market) => {
    setMarket(m);
    setTurns((all) =>
      all.map((t) => (t.id === turn.id ? { ...t, needsMarket: false, reply: `Using ${m.symbol}.` } : t)),
    );
    void send({ text: turn.message, market: m });
  };

  const askBot = (t: AgentTest) => {
    const text = `Run "${t.strategy.name}" on ${t.symbol} ${t.tf} as a paper trading bot with $1,000 a trade in my main portfolio.`;
    if (!consent) {
      setMessage(text);
      say("Tick the box below to send this to the AI.");
      return;
    }
    void send({ text, market: { id: t.asset, symbol: t.symbol } });
  };

  const update = (turnId: number, i: number, next: AgentTest) =>
    setTurns((all) =>
      all.map((turn) =>
        turn.id === turnId ? { ...turn, tested: turn.tested.map((x, j) => (j === i ? next : x)) } : turn,
      ),
    );

  return (
    <div className="ai-chat">
      <p className="ai-label" role="note">
        You're talking to an AI. It can be wrong, it doesn't know your situation, and nothing it says is financial
        advice. <a href="/#/legal/ai">How the AI works</a>
      </p>
      {!turns.length && !pending && (
        <div className="ai-intro">
          <Pip size={44} />
          <h3>Ask about any market, or describe a setup.</h3>
          <p>
            Name a coin in your question, or I'll ask. I look up real prices and history, pick the candle size that
            fits, build the strategy and test it. You can customize every result after.
          </p>
          {live && (
            <div className="chips">
              {IDEAS.filter((idea) => !recorded?.turns.some((t) => t.message === idea)).map((idea) => (
                <button key={idea} className="chip" onClick={() => setMessage(idea)}>
                  {idea}
                </button>
              ))}
            </div>
          )}
          {sampleList}
        </div>
      )}
      {turns.map((turn) => (
        <section className="ai-turn" key={turn.id}>
          <p className="ai-question">{turn.message}</p>
          {turn.steps.length > 0 && <Steps steps={turn.steps} done />}
          <span className="ai-tag">
            AI-generated{turn.sample ? ` · sample${recordedOn ? ` recorded ${recordedOn}` : ""}` : ""}
          </span>
          <AnswerText text={turn.reply} />
          {turn.tested.length > 0 && (
            <div className="test-grid">
              {turn.tested.map((t, i) => (
                <AiResult
                  key={t.ref}
                  item={t}
                  onChange={(next) => update(turn.id, i, next as AgentTest)}
                  onBot={live ? () => askBot(t) : undefined}
                />
              ))}
            </div>
          )}
          {turn.proposals.map((p) => (
            <BotCard key={p.ref} proposal={p} />
          ))}
          {turn.needsMarket && <MarketPicker onPick={(m) => pickFor(turn, m)} />}

          {!turn.tested.length &&
            turn.skipped.map((s) => (
              <p key={s} className="tiny warn-text">
                Couldn't test {s}
              </p>
            ))}
        </section>
      ))}
      {pending && (
        <section className="ai-turn">
          <p className="ai-question">{pending.message}</p>
          <Steps steps={pending.steps} />
          <TestSkeleton />
        </section>
      )}
      <div ref={end} />
      {turns.length > 0 && !pending && sampleList}
      {!live && (
        <div className="card small muted ai-off-note">
          {SAMPLE ? (
            "Asking your own questions opens with real accounts, coming soon. Pick a sample above to see how it works."
          ) : config && !config.isPublic ? (
            <>
              Live AI isn't switched on. Add <code>OPENAI_API_KEY</code> to the <code>.env</code> file and restart to
              ask your own questions.
            </>
          ) : (
            "Live AI isn't available right now. Pick a sample above to see how it works."
          )}{" "}
          <button type="button" className="btn sm" onClick={onReplay}>
            Open Replay
          </button>
        </div>
      )}
      {live && (
        <>
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              rows={1}
              maxLength={1500}
              aria-label="Ask the AI"
              value={message}
              placeholder={
                turns.length
                  ? "Ask a follow-up, or change it: tighter stop, other market..."
                  : "e.g. test buying dips on BTC when it's above the 200-day average"
              }
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            {pending ? (
              <button
                type="button"
                className="btn icon"
                aria-label="Stop waiting"
                title="Stop waiting (the answer still counts toward today's limit)"
                onClick={() => (stopped.current = true)}
              >
                <Square size={15} />
              </button>
            ) : (
              <button
                className="btn primary icon"
                aria-label="Send"
                disabled={!!handle && (!consent || !message.trim())}
              >
                <Send size={17} />
              </button>
            )}
          </form>
          <div className="ai-foot">
            <label className="check">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>Send my message to our AI provider. AI can be wrong and isn't financial advice.</span>
            </label>
            <div className="ai-settings">
              {market && (
                <span className="setting-chip">
                  <SymbolDot asset={market.id} symbol={market.symbol} size={16} />
                  {market.symbol}
                  <button
                    type="button"
                    className="setting-x"
                    aria-label="Change market"
                    onClick={() => setChanging(!changing)}
                  >
                    <X size={12} />
                  </button>
                </span>
              )}
              <span className="setting-chip fee-chip">
                Fee {pctText(fees.rate)} a side
                <FeePen product="backtest" />
              </span>
              {handle && <CreditBar pct={left ?? status.leftPct} resets={status.resets} />}
            </div>
          </div>
        </>
      )}
      {changing && (
        <MarketPicker
          onPick={(m) => {
            setMarket(m);
            setChanging(false);
          }}
        />
      )}
    </div>
  );
}

function Steps({ steps, done = false }: { steps: Step[]; done?: boolean }) {
  if (!steps.length)
    return done ? null : (
      <div className="ai-steps">
        <span className="ai-step running">Thinking</span>
      </div>
    );
  return (
    <div className="ai-steps" aria-live="polite">
      {steps.map((s) => (
        <span key={s.id} className={`ai-step ${s.status}`}>
          {s.status === "done" ? <Check size={13} /> : s.status === "error" ? <X size={13} /> : <i />}
          {s.label}
        </span>
      ))}
    </div>
  );
}

function AnswerText({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="ai-answer">
      {blocks.map((block, i) => {
        const lines = block.split("\n");
        if (lines.every((l) => /^\s*[-•]\s+/.test(l)))
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{l.replace(/^\s*[-•]\s+/, "")}</li>
              ))}
            </ul>
          );
        return <p key={i}>{block}</p>;
      })}
    </div>
  );
}

function BotCard({ proposal: p }: { proposal: BotProposal }) {
  const { handle, askJoin, say } = useSession();
  const setPf = usePortfolioPick((s) => s.setPf);
  const [amount, setAmount] = useState(String(p.amount));
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState(false);
  const rules = describeStrategy(p.strategy).filter((r) => !r.startsWith("Risk"));
  const start = async () => {
    if (!handle) return askJoin();
    setBusy(true);
    try {
      await api("bots", {
        name: p.name,
        asset: p.asset,
        tf: p.tf,
        portfolio: p.portfolio,
        amount: Number(amount),
        strategy: p.strategy,
        source: "backtest",
      });
      setStarted(true);
      setPf(p.portfolio);
      say(`${p.name} is running`);
    } catch (e) {
      say((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card col bot-proposal">
      <div className="row between wrap">
        <div className="row">
          <span className="bot-badge">
            <BotIcon size={18} />
          </span>
          <span className="col">
            <b>{p.name}</b>
            <span className="tiny dim">
              {p.symbol} · {p.tf} candles · {p.strategy.side} · into {p.portfolioName}
            </span>
          </span>
        </div>
        {p.verdict && p.verdict !== "held" && (
          <span className="chip warn">
            {p.verdict === "losing"
              ? "Lost money in the test"
              : p.verdict === "fragile"
                ? "Weak recently"
                : p.verdict === "few"
                  ? "Few test trades"
                  : "Never traded in the test"}
          </span>
        )}
      </div>
      <ul className="bot-rules small muted">
        {rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {started ? (
        <div className="row between wrap">
          <span className="small">
            Running. It trades {money(Number(amount))} of practice money each time the entry rules fire.
          </span>
          <Link className="btn sm" data-guide="bot-open" to="/portfolio?tab=bots">
            See it in Portfolio
          </Link>
        </div>
      ) : (
        <div className="row between wrap bot-start">
          <label className="row small muted">
            Per trade $
            <input
              className="input mono bot-amount"
              inputMode="decimal"
              value={amount}
              aria-label="Practice dollars per trade"
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn primary"
            data-guide="bot-start"
            disabled={busy || !(Number(amount) >= 10)}
            onClick={() => void start()}
          >
            <BotIcon size={15} /> {busy ? "Starting" : "Start bot"}
          </button>
        </div>
      )}
      <span className="tiny dim">
        Practice money only. It checks after each {p.tf} candle closes, even with this tab closed. Pause or delete it
        any time in Portfolio, Bots.
      </span>
    </div>
  );
}
