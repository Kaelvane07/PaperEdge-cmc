import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, X } from "lucide-react";
import { useSession } from "../lib/api";
import { TOUR_STEPS, useOpenStep, useTour } from "../lib/tour";
import { GUIDES } from "../lib/guides";
import { useGuideVisible } from "./Guide";

export function TourBar() {
  const demo = useSession((s) => s.config?.demo);
  const handle = useSession((s) => s.handle);
  const active = useTour((s) => s.active);
  const end = useTour((s) => s.end);
  const showGuide = useTour((s) => s.showGuide);
  const guiding = useGuideVisible();
  const { open, busy, error } = useOpenStep();
  const { pathname } = useLocation();
  const nav = useNavigate();
  const i = TOUR_STEPS.findIndex((s) => s.id === active);
  if (!demo || i < 0 || pathname === "/" || guiding) return null;
  const step = TOUR_STEPS[i];
  const next = TOUR_STEPS[i + 1];

  return (
    <div className="tour-bar" role="region" aria-label="Demo tour">
      <div className="tour-bar-main">
        <span className="tour-count mono">
          {i + 1}/{TOUR_STEPS.length}
        </span>
        <span className="tour-now">
          <b>{step.title}</b>
          <span className="tour-detail">{step.detail}</span>
        </span>
      </div>
      <div className="tour-actions">
        <Link className="btn sm ghost" to="/">
          All steps
        </Link>
        {GUIDES[TOUR_STEPS[i].id] && (
          <button type="button" className="btn sm" onClick={() => showGuide(true)}>
            Show guide
          </button>
        )}
        {next ? (
          <button type="button" className="btn sm primary" disabled={!!busy} onClick={() => void open(next)}>
            {busy ? (
              "Starting the demo"
            ) : (
              <>
                <span className="tour-next-label">Next: {next.title}</span>
                <span className="tour-next-short">Next</span>
              </>
            )}
            <ArrowRight size={14} />
          </button>
        ) : (
          <button
            type="button"
            className="btn sm primary"
            onClick={() => {
              end();
              nav("/");
            }}
          >
            Finish tour
          </button>
        )}
        <button type="button" className="btn sm icon ghost" aria-label="End the tour" onClick={end}>
          <X size={14} />
        </button>
      </div>
      {(error || (next?.account && !handle)) && (
        <span className={`tiny tour-note ${error ? "neg" : "dim"}`}>
          {error || (
            <>
              The next step starts a throwaway demo account. Starting it means you're 18 or older and have read the{" "}
              <a href="#/legal/demo" target="_blank" rel="noopener noreferrer">
                Demo notice
              </a>
              .
            </>
          )}
        </span>
      )}
    </div>
  );
}
