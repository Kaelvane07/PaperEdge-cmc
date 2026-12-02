import { useStore } from "../lib/store";
import { CloseFlow } from "./flows/CloseFlow";
import { ReviewFlow } from "./flows/ReviewFlow";

export function Flows() {
  const flow = useStore((s) => s.flow);
  const setFlow = useStore((s) => s.setFlow);
  const trades = useStore((s) => s.trades);
  const close = () => setFlow(null);
  if (!flow) return null;
  const t = trades.find((x) => x.id === flow.id);
  if (!t) return null;
  if (flow.kind === "close") return <CloseFlow key={t.id} t={t} onClose={close} />;
  return <ReviewFlow key={t.id} t={t} onClose={close} />;
}
