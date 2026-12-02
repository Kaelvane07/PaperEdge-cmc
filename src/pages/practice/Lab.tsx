import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, Eraser } from "lucide-react";
import type { Found } from "../../lib/api";
import type { Frame } from "../../lib/lab";
import { PageHead } from "../../components/ui";
import { SearchBox } from "../../components/practice/shared";
import { AskAi, type Market } from "../../components/lab/AskAi";
import { ChartScanner } from "../../components/lab/ChartScanner";
import { Replay } from "../../components/lab/Replay";
import { SAMPLE } from "../../lib/sample";

type Tab = "backtest" | "scan";

export default function Lab() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "scan" ? "scan" : "backtest";
  const setTab = (t: Tab) => setParams(t === "scan" ? { tab: t } : {}, { replace: true });
  const [replay, setReplay] = useState(false);
  const [chat, setChat] = useState(0);
  const [hasChat, setHasChat] = useState(false);
  const [seed, setSeed] = useState<{ text: string; market: Market | null; key: number } | null>(null);
  const [market, setMarket] = useState<Pick<Found, "id" | "symbol">>({ id: "c:BTC", symbol: "BTC" });

  const tf: Frame = "1d";

  return (
    <div className="col page lab-page">
      <PageHead
        title="Test"
        sub={
          tab === "scan"
            ? "Pick a market and a range. See its pattern, support and resistance, what could happen next and the risk."
            : "Test a setup on real past prices before you trade it, then let a bot trade it."
        }
        right={
          tab === "backtest" &&
          hasChat && (
            <button
              className="btn"
              onClick={() => {
                setChat((n) => n + 1);
                setHasChat(false);
                setSeed(null);
              }}
            >
              <Eraser size={14} /> Clear chat
            </button>
          )
        }
      />
      <div className="seg lab-tabs" role="tablist" aria-label="Test tools">
        <button
          role="tab"
          aria-selected={tab === "backtest"}
          className={tab === "backtest" ? "on" : ""}
          onClick={() => setTab("backtest")}
        >
          Backtest
        </button>
        <button
          role="tab"
          aria-selected={tab === "scan"}
          className={tab === "scan" ? "on" : ""}
          data-guide="tab-scanner"
          onClick={() => setTab("scan")}
        >
          Chart Scanner
        </button>
      </div>

      <div hidden={tab !== "scan"}>
        <ChartScanner
          onBot={
            SAMPLE
              ? undefined
              : (text, m) => {
                  setSeed({ text, market: m, key: Date.now() });
                  setReplay(false);
                  setTab("backtest");
                }
          }
        />
      </div>
      <div hidden={tab !== "backtest"} className="col lab-backtest">
        {replay && (
          <>
            <button className="btn sm ghost lab-back" onClick={() => setReplay(false)}>
              <ArrowLeft size={14} /> Back to Ask AI
            </button>
            <SearchBox placeholder={`Market: ${market.symbol}. Search to change`} onPick={setMarket} />
            <Replay key={market.id} asset={market.id} tf={tf} />
          </>
        )}
        <div hidden={replay}>
          <AskAi key={chat} onReplay={() => setReplay(true)} seed={seed} onChat={setHasChat} />
        </div>
      </div>
      <p className="tiny dim">
        Past results don't predict future results. Testing many variants finds lucky ones by chance.
      </p>
    </div>
  );
}
