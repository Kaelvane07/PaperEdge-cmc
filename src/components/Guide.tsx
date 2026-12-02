import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, MousePointerClick, X } from "lucide-react";
import { useSession } from "../lib/api";
import { GUIDES } from "../lib/guides";
import { TOUR_STEPS, useOpenStep, useTour } from "../lib/tour";
import { inMenu, useSpotlight, visible } from "../lib/spotlight";
import { startDemoAccount } from "../lib/demoJournal";
import { DemoTerms } from "./practice/shared";

export function useGuideVisible() {
  const demo = useSession((s) => s.config?.demo);
  const active = useTour((s) => s.active);
  const guide = useTour((s) => s.guide);
  return !!demo && guide && !!active && !!GUIDES[active];
}

export function Guide() {
  const shown = useGuideVisible();
  const active = useTour((s) => s.active);
  const sub = useTour((s) => s.sub);
  const setSub = useTour((s) => s.setSub);
  const showGuide = useTour((s) => s.showGuide);
  const mark = useTour((s) => s.mark);
  const offer = useTour((s) => s.offer);
  const end = useTour((s) => s.end);
  const { open, busy } = useOpenStep();
  const nav = useNavigate();
  const ring = useRef<HTMLDivElement>(null);
  const handle = useSession((s) => s.handle);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState("");

  const stopIndex = TOUR_STEPS.findIndex((s) => s.id === active);
  const stop = TOUR_STEPS[stopIndex];
  const nextStop = TOUR_STEPS[stopIndex + 1];
  const steps = (active && GUIDES[active]) || [];
  const finished = sub >= steps.length;
  const step = finished ? null : steps[sub];
  const target = step?.target ?? null;
  const needsAccount = !!stop?.account && !handle;
  const spot = useSpotlight(shown && !needsAccount ? target : null, ring);

  useEffect(() => {
    if (!shown || needsAccount || !target || !step?.click) return;
    const { goto } = step;
    const onClick = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest(target)) return;
      const now = useTour.getState();
      if (now.active !== active || now.sub !== sub) return;
      if (goto) mark(goto);
      else setSub(sub + 1);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [shown, needsAccount, target, step, active, sub, mark, setSub]);

  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") showGuide(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, showGuide]);

  if (!shown || !stop) return null;

  const startDemo = async () => {
    setStarting(true);
    setProblem("");
    try {
      await startDemoAccount();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setStarting(false);
    }
  };
  const goNext = () => {
    if (nextStop) void open(nextStop);
    else {
      end();
      nav("/");
    }
  };
  const doIt = () => {
    const el = target ? visible(target) : null;
    if (el && !el.matches(":disabled")) {
      el.click();
      return;
    }
    if (step?.to) nav(step.to);
    if (step?.goto) mark(step.goto);
    else setSub(sub + 1);
  };
  const next = () => {
    if (step?.fill) offer(step.fill.field, step.fill.value);
    setSub(sub + 1);
  };
  const lastStep = finished || (sub === steps.length - 1 && !step?.click);
  const underMore = !!spot && inMenu(target) && !spot.matches(target!);

  return (
    <div className="guide" role="dialog" aria-labelledby="guide-title">
      <div ref={ring} className={`guide-ring ${step?.click && spot ? "act" : ""}`} />
      <div className="guide-panel">
        <div className="row between guide-top">
          <span className="tiny dim">
            {stopIndex + 1}/{TOUR_STEPS.length} · {stop.title}
          </span>
          <button
            type="button"
            className="btn sm icon ghost"
            aria-label="Close the guide"
            onClick={() => showGuide(false)}
          >
            <X size={14} />
          </button>
        </div>
        <div key={`${active}:${sub}:${needsAccount}`} className="guide-body">
          {needsAccount ? (
            <>
              <b id="guide-title">Start the demo</b>
              <p>This part needs a throwaway account with $100,000 of practice money. No sign-up.</p>
              {problem && (
                <p className="small neg" role="alert">
                  {problem}
                </p>
              )}
              <DemoTerms />
            </>
          ) : finished ? (
            <>
              <b id="guide-title">{nextStop ? "Nice, done here" : "You did it"}</b>
              <p>
                {nextStop
                  ? "Ready for the next part?"
                  : "That's PaperEdge. Practice, prove your edge, then trade with rules."}
              </p>
            </>
          ) : (
            <>
              <b id="guide-title">{step!.title}</b>
              <p>{step!.body}</p>
              {step!.act && (
                <div className="guide-act">
                  <MousePointerClick size={15} />
                  <span>
                    {step!.act}
                    {underMore ? " (under More)" : ""} <span className="dim">or press Next</span>
                  </span>
                </div>
              )}
            </>
          )}
          {lastStep && nextStop && <span className="tiny dim">Up next: {nextStop.title}</span>}
        </div>
        <div className="guide-foot">
          <div className="guide-dots" aria-hidden>
            {steps.map((_, n) => (
              <span key={n} className={n === sub ? "on" : n < sub ? "done" : ""} />
            ))}
          </div>
          <div className="row guide-buttons">
            {sub > 0 && (
              <button type="button" className="btn sm ghost" onClick={() => setSub(Math.max(0, sub - 1))}>
                Back
              </button>
            )}
            {needsAccount ? (
              <button type="button" className="btn sm primary" disabled={starting} onClick={() => void startDemo()}>
                {starting ? "Starting" : "Start the demo"}
              </button>
            ) : lastStep ? (
              <button type="button" className="btn sm primary" disabled={!!busy} onClick={goNext}>
                {busy ? "Starting" : nextStop ? "Next stop" : "Finish"}
                <ArrowRight size={14} />
              </button>
            ) : (
              <button type="button" className="btn sm primary" onClick={step?.click ? doIt : next}>
                Next <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
