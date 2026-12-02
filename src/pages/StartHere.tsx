import { ArrowRight, Check } from "lucide-react";
import { useSession } from "../lib/api";
import { DemoTerms } from "../components/practice/shared";
import { TOUR_STEPS, useOpenStep, useTour } from "../lib/tour";

export default function StartHere() {
  const handle = useSession((s) => s.handle);
  const done = useTour((s) => s.done);
  const reset = useTour((s) => s.reset);
  const { open, busy, error } = useOpenStep();

  const first = TOUR_STEPS.find((s) => !done.includes(s.id));

  return (
    <div className="start col">
      <div className="start-head">
        <h1 className="page-title">Prove you have an edge before you risk real money.</h1>
        <p className="page-sub">
          Practice trading and a trading journal on live CoinMarketCap data. This is a demo with practice money, not
          financial advice. Real accounts are coming soon.
        </p>
      </div>

      <div className="row between">
        <span className="label">
          Demo tour · {done.length} of {TOUR_STEPS.length} done
        </span>
        {done.length > 0 && (
          <button type="button" className="btn ghost sm" onClick={reset}>
            Start over
          </button>
        )}
      </div>

      <ol className="start-choices">
        {TOUR_STEPS.map((step, i) => {
          const finished = done.includes(step.id);
          const Icon = step.icon;
          return (
            <li key={step.id}>
              <button
                type="button"
                className={`start-choice ${step === first ? "primary" : ""} ${finished ? "done" : ""}`}
                disabled={!!busy}
                onClick={() => void open(step)}
              >
                <span className="start-icon">
                  {finished ? <Check size={20} strokeWidth={2.4} /> : <Icon size={20} />}
                </span>
                <span className="start-text">
                  <b>
                    <span className="start-num">{i + 1}.</span> {busy === step.id ? "Starting the demo" : step.title}
                  </b>
                  <span>{step.detail}</span>
                </span>
                <ArrowRight size={18} className="start-arrow" />
              </button>
            </li>
          );
        })}
      </ol>

      {error && (
        <div className="small neg" role="alert">
          {error}
        </div>
      )}
      {!handle && <DemoTerms />}
    </div>
  );
}
