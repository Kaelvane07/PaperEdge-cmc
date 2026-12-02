import { useState } from "react";
import { useAction } from "../lib/api";
import { Modal } from "./ui";
import { Select } from "./pickers/Select";

export interface ReportTarget {
  kind: "user" | "post" | "reply" | "message" | "share";
  id: string;
}

const REASONS = [
  ["scam", "Scam or manipulation"],
  ["advice", "Misleading or unlicensed advice"],
  ["harassment", "Harassment or hate"],
  ["impersonation", "Impersonation"],
  ["copyright", "Copyright"],
  ["illegal", "Illegal content"],
  ["other", "Something else"],
];

export function ReportModal({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const { busy, run } = useAction();
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const send = async () => {
    if (await run("report", { ...target, reason, details }, "Report sent. A moderator will review it.")) onClose();
  };
  return (
    <Modal open onClose={onClose} title={`Report ${target.kind}`} width={420}>
      <label>
        <span className="label">What's wrong?</span>
        <Select
          label="What's wrong?"
          placeholder="Pick a reason"
          value={reason}
          onChange={setReason}
          options={REASONS.map(([value, label]) => ({ value, label }))}
        />
      </label>
      <label>
        <span className="label">Details (optional)</span>
        <textarea className="textarea" maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
      </label>
      {target.kind === "message" && (
        <div className="tiny muted">The reported message will be shown to a moderator.</div>
      )}
      <button className="btn primary" disabled={busy || !reason} onClick={send}>
        Send report
      </button>
    </Modal>
  );
}
