import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useAction, usePortfolios, type PortfolioInfo } from "../../lib/api";
import { useStore } from "../../lib/store";
import { practiceAccountId } from "../../lib/practiceSync";
import { Modal } from "../ui";
import { Bone } from "../Skeleton";
import { START_TEXT } from "../../lib/practice";

const MAX = 5;

export function PortfolioSwitcher() {
  const { data, pf, setPf } = usePortfolios();
  const [editing, setEditing] = useState<PortfolioInfo | "new" | null>(null);
  if (!data)
    return (
      <div className="pf-switch">
        <Bone w={260} h={38} />
      </div>
    );
  return (
    <div className="pf-switch">
      <div className="pf-tabs" role="tablist" aria-label="Practice portfolios">
        {data.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={p.id === pf}
            className={p.id === pf ? "on" : ""}
            onClick={() => setPf(p.id)}
          >
            <span className="clip">{p.name}</span>
          </button>
        ))}
      </div>
      <div className="row pf-tools">
        {data.length < MAX && (
          <button className="btn sm" onClick={() => setEditing("new")}>
            <Plus size={14} /> New portfolio
          </button>
        )}
        <button
          className="btn sm ghost icon"
          aria-label="Rename or delete this portfolio"
          title="Rename or delete"
          onClick={() => setEditing(data.find((p) => p.id === pf) ?? data[0])}
        >
          <Pencil size={14} />
        </button>
      </div>
      {editing && <PortfolioEditor target={editing} onClose={() => setEditing(null)} onMade={setPf} />}
    </div>
  );
}

function PortfolioEditor({
  target,
  onClose,
  onMade,
}: {
  target: PortfolioInfo | "new";
  onClose: () => void;
  onMade: (id: string) => void;
}) {
  const { busy, run } = useAction();
  const creating = target === "new";
  const [name, setName] = useState(creating ? "" : target.name);
  const [sure, setSure] = useState(false);
  const save = async () => {
    if (creating) {
      const made = await run<{ id: string }>("portfolios", { name }, "Portfolio created");
      if (made) {
        onMade(made.id);
        onClose();
      }
    } else if (await run(`portfolios/${target.id}/rename`, { name }, "Renamed")) onClose();
  };
  const remove = async () => {
    if (creating || !(await run(`portfolios/${target.id}/delete`, {}, "Portfolio deleted"))) return;

    const acc = practiceAccountId(target.id);
    useStore.setState((s) => ({
      accounts: s.accounts.filter((a) => a.id !== acc),
      trades: s.trades.filter((t) => t.accountId !== acc),
      filters: s.filters.accountId === acc ? { ...s.filters, accountId: "all" } : s.filters,
    }));
    onMade("main");
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={creating ? "New practice portfolio" : "Edit portfolio"} width={420}>
      <label>
        <span className="label">Name</span>
        <input
          className="input"
          maxLength={40}
          autoFocus
          value={name}
          placeholder="e.g. Swing trades"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && name.trim() && void save()}
        />
      </label>
      {creating && (
        <span className="tiny dim">
          Starts with {START_TEXT} of practice money, separate from your other portfolios. It shows up as its own
          account in Journal, Dashboard and Analytics.
        </span>
      )}
      <button className="btn primary" disabled={busy || !name.trim()} onClick={save}>
        {creating ? "Create" : "Save"}
      </button>
      {!creating && !target.main && (
        <div className="pf-danger">
          {sure ? (
            <button className="btn danger" disabled={busy} onClick={remove}>
              Delete {target.name} and its history
            </button>
          ) : (
            <button className="btn ghost danger" onClick={() => setSure(true)}>
              <Trash2 size={14} /> Delete portfolio
            </button>
          )}
        </div>
      )}
      {!creating && target.main && (
        <span className="tiny dim">The main portfolio can't be deleted. Use Reset below to start it over.</span>
      )}
    </Modal>
  );
}
