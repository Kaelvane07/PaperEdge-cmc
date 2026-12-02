import { useState } from "react";
import { Bot } from "lucide-react";
import { api, useSession } from "../../lib/api";
import { useFees } from "../../lib/fees";
import type { Tested } from "../../lib/lab";
import type { AgentTest } from "./AskAi";
import { TestCard, TestSkeleton } from "./TestCard";
import { ShareButton } from "../share/ShareLink";
import { WatchButton } from "./WatchButton";
import { ConfigEditor, fromDraft, toDraft, type Draft } from "./ConfigEditor";

interface Props {
  item: AgentTest;
  onChange: (next: AgentTest) => void;
  onBot?: () => void;
}

export function AiResult({ item, onChange, onBot }: Props) {
  const { asset, tf, symbol } = item;
  const say = useSession((s) => s.say);
  const { fees } = useFees("backtest");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  const test = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const next = await api<Tested>("lab/run", { asset, tf, fees, strategy: fromDraft(draft) });
      onChange({ ...item, ...next, original: item.original ?? item });
      setDraft(null);
    } catch (e) {
      say((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ai-result" data-guide="ai-result">
      <div className="ai-result-head">
        {symbol} · {tf}
      </div>
      {busy ? (
        <TestSkeleton />
      ) : (
        <TestCard
          {...item}
          saveAs={{ asset, symbol, tf }}
          share={
            <>
              {onBot && (
                <button type="button" className="btn sm" onClick={onBot}>
                  <Bot size={14} /> Run as a bot
                </button>
              )}
              <WatchButton strategy={item.strategy} asset={asset} symbol={symbol} tf={tf} />
              <ShareButton
                className="btn sm"
                request={{
                  kind: "backtest",
                  asset,
                  tf,
                  fees,
                  strategy: item.strategy,
                  label: `"${item.strategy.name}"`,
                }}
              />
            </>
          }
          edited={!!item.original}
          editing={!!draft}
          onCustomize={() => setDraft(draft ? null : toDraft(structuredClone(item.strategy)))}
          onUndo={item.original ? () => onChange({ ...item, ...item.original, original: undefined }) : undefined}
        />
      )}
      {draft && (
        <ConfigEditor draft={draft} busy={busy} onChange={setDraft} onRun={test} onCancel={() => setDraft(null)} />
      )}
    </div>
  );
}
