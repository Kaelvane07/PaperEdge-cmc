import { useEffect, useState } from "react";
import { Check, Upload, X } from "lucide-react";
import { useStore } from "../../lib/store";
import { EMOTIONS, type Emotion, type Trade } from "../../lib/types";
import { rMult, tradeR } from "../../lib/format";
import { MAX_SHOTS } from "../../lib/safety";
import { compressImage } from "../TradeForm";
import { ChipPicker, Modal, Money, Stars } from "../ui";
import { Choice, Nav, Q, Steps } from "./shared";

export function ReviewFlow({ t, onClose }: { t: Trade; onClose: () => void }) {
  const upsert = useStore((s) => s.upsertTrade);
  const tagLibrary = useStore((s) => s.tagLibrary);
  const mistakeLibrary = useStore((s) => s.mistakeLibrary);
  const addTag = useStore((s) => s.addTag);
  const addMistake = useStore((s) => s.addMistake);
  const strategies = useStore((s) => s.strategies);
  const [d, setD] = useState<Trade>(t);
  const [step, setStep] = useState(0);
  useEffect(() => setD(t), [t.id]);
  const set = (p: Partial<Trade>) => setD({ ...d, ...p });
  const labels = ["Plan", "Mindset", "Mistakes", "Notes"];
  const r = tradeR(d);

  const finish = () => {
    upsert({ ...d, reviewed: true });
    onClose();
  };
  const next = () => (step < 3 ? setStep(step + 1) : finish());

  const emotionRow = (k: "emotionBefore" | "emotionAfter", label: string) => (
    <div>
      <div className="label">{label}</div>
      <div className="chips">
        {EMOTIONS.map((e) => (
          <button
            key={e.id}
            className={`chip ${d[k] === e.id ? "on" : ""}`}
            onClick={() => set({ [k]: d[k] === e.id ? undefined : (e.id as Emotion) })}
          >
            {e.label}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <Modal
      open
      onClose={onClose}
      width={560}
      title={
        <span className="row" style={{ gap: 10 }}>
          Review{" "}
          <span className="mono small muted">
            {d.symbol} {d.side}
          </span>
          <Money v={d.pnl} className="small" />
          <span className="mono small muted">{rMult(r)}</span>
        </span>
      }
      footer={
        <Nav
          step={step}
          last={step === 3}
          onBack={() => setStep(step - 1)}
          onNext={next}
          nextLabel={step === 3 ? "Save review" : undefined}
          extra={
            <button className="btn ghost sm" onClick={onClose}>
              <X size={14} /> Finish later
            </button>
          }
        />
      }
    >
      <Steps labels={labels} i={step} />

      {step === 0 && (
        <Q
          title="Did you follow your plan?"
          hint="Judge the process, not the result. A losing trade can be a perfect trade."
        >
          <div className="row" style={{ gap: 8 }}>
            <Choice on={d.followedPlan === true} onClick={() => set({ followedPlan: true })} tone="pos">
              Yes
            </Choice>
            <Choice on={d.followedPlan === false} onClick={() => set({ followedPlan: false })} tone="neg">
              No
            </Choice>
            <Choice on={d.followedPlan === null} onClick={() => set({ followedPlan: null })}>
              Not sure
            </Choice>
          </div>
          <div>
            <div className="label">Strategy</div>
            <div className="chips">
              {strategies.map((s) => (
                <button
                  key={s.id}
                  className={`chip ${d.strategyId === s.id ? "on" : ""}`}
                  onClick={() => set({ strategyId: d.strategyId === s.id ? undefined : s.id })}
                >
                  <span className="dot" style={{ background: s.color }} /> {s.name}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="label">Execution grade</div>
            <Stars value={d.rating} onChange={(v) => set({ rating: v })} />
          </div>
        </Q>
      )}

      {step === 1 && (
        <Q title="How did you feel?" hint="Your emotions are a variable. Vega will show which ones cost you money.">
          {emotionRow("emotionBefore", "Before entering")}
          {emotionRow("emotionAfter", "After closing")}
          <div>
            <div className="label">Confidence going in</div>
            <Stars value={d.confidence} onChange={(v) => set({ confidence: v })} />
          </div>
        </Q>
      )}

      {step === 2 && (
        <Q title="Any mistakes?" hint="Be honest. This is where the money is.">
          <ChipPicker
            options={mistakeLibrary}
            value={d.mistakes}
            onChange={(v) => set({ mistakes: v })}
            onAdd={addMistake}
            tone="bad"
            placeholder="+ other"
          />
          <button
            className={`btn sm ${d.mistakes.length === 0 ? "" : "ghost"}`}
            style={{ alignSelf: "flex-start" }}
            onClick={() => {
              set({ mistakes: [] });
              setStep(3);
            }}
          >
            <Check size={14} /> No mistakes, clean trade
          </button>
          <div>
            <div className="label">Setup tags</div>
            <ChipPicker
              options={tagLibrary}
              value={d.tags}
              onChange={(v) => set({ tags: v })}
              onAdd={addTag}
              placeholder="+ tag"
            />
          </div>
        </Q>
      )}

      {step === 3 && (
        <Q title="Anything to remember?">
          <textarea
            className="textarea"
            placeholder="What happened? Why did you take it, and how did you manage it?"
            value={d.notes}
            onChange={(e) => set({ notes: e.target.value })}
          />
          <input
            className="input"
            placeholder="Lesson in one line"
            value={d.lesson}
            onChange={(e) => set({ lesson: e.target.value })}
          />
          <div className="row wrap">
            <label className="btn sm">
              <Upload size={14} /> Add chart screenshot
              <input
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={async (e) => {
                  if (!e.target.files) return;
                  const urls = await Promise.all([...e.target.files].slice(0, 4).map(compressImage));
                  set({ screenshots: [...d.screenshots, ...urls].slice(0, MAX_SHOTS) });
                }}
              />
            </label>
            {d.screenshots.length > 0 && <span className="tiny muted">{d.screenshots.length} attached</span>}
          </div>
        </Q>
      )}
    </Modal>
  );
}
