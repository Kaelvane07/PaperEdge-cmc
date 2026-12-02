import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Upload } from "lucide-react";
import { useStore } from "../lib/store";
import { MAX_BACKUP_BYTES, cleanBackup } from "../lib/safety";
import { api, useAction, useLive, useSession } from "../lib/api";
import { Modal, PageHead } from "../components/ui";
import { RowsSkeleton } from "../components/Skeleton";
import { GoogleButton } from "../components/practice/GoogleSignIn";
import { Select } from "../components/pickers/Select";

const CURRENCY_OPTIONS = [
  ["USD", "US dollar"],
  ["EUR", "Euro"],
  ["GBP", "British pound"],
  ["JPY", "Japanese yen"],
  ["AUD", "Australian dollar"],
  ["SGD", "Singapore dollar"],
  ["MYR", "Malaysian ringgit"],
  ["IDR", "Indonesian rupiah"],
  ["USDT", "Tether"],
].map(([value, hint]) => ({ value, label: value, hint }));
const RULES = [
  ["maxRiskPct", "Max risk per trade", "% of balance", 0.1],
  ["dailyLossLimit", "Daily loss limit", "", 1],
  ["maxTradesPerDay", "Max trades per day", "trades", 1],
  ["revengeWindowMin", "Cool-off after a loss", "minutes", 1],
] as const;
const TABS = { account: "Account", data: "Data and privacy" };
type Tab = keyof typeof TABS;

function download(name: string, value: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>("account");
  return (
    <div className="settings col page">
      <PageHead title="Settings" />
      <div className="tabs">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <button key={t} className={`tab ${tab === t ? "on" : ""}`} onClick={() => setTab(t)}>
            {TABS[t]}
          </button>
        ))}
      </div>
      {tab === "account" && (
        <>
          <AccountSettings />
          <JournalPrefs />
        </>
      )}
      {tab === "data" && <DataSettings />}
    </div>
  );
}

function JournalPrefs() {
  const st = useStore();
  const s = st.settings;
  return (
    <>
      <section className="card">
        <div className="card-title">Journal</div>
        <div className="setting">
          <label htmlFor="set-name">
            Your name<small>Used in the greeting</small>
          </label>
          <input
            id="set-name"
            className="input"
            maxLength={40}
            value={s.traderName}
            onChange={(e) => st.setSettings({ traderName: e.target.value })}
          />
        </div>
        <div className="setting">
          <label htmlFor="set-currency">Journal currency</label>
          <Select
            id="set-currency"
            label="Journal currency"
            value={s.currency}
            onChange={(currency) => st.setSettings({ currency })}
            options={CURRENCY_OPTIONS}
          />
        </div>
      </section>
      <section className="card">
        <div className="card-title">Your rules</div>
        <p className="small muted rules-note">
          Your journal flags trades that break these, like trading again too soon after a loss.
        </p>
        {RULES.map(([key, label, unit, step]) => (
          <div className="setting" key={key}>
            <label htmlFor={`set-${key}`}>
              {label}
              <small>{unit || s.currency}</small>
            </label>
            <input
              id={`set-${key}`}
              className="input mono"
              type="number"
              min={0}
              step={step}
              value={s[key]}
              onChange={(e) => st.setSettings({ [key]: Math.max(0, Number(e.target.value) || 0) })}
            />
          </div>
        ))}
      </section>
    </>
  );
}

function AccountSettings() {
  const { handle, ready, askJoin, load, config } = useSession();
  const { busy, run } = useAction();
  const { data: blocked } = useLive<{ handle: string }[]>(handle && config?.social ? "blocked" : null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const methods = useLive<{ enabled: boolean; google: { email: string | null } | null; password: boolean }>(
    handle ? "account/sign-in" : null,
  ).data;
  const hasPassword = methods?.password ?? true;

  if (!ready) return <RowsSkeleton rows={4} />;
  if (!handle)
    return (
      <div className="card empty">
        <p>You're not logged in.</p>
        <button className="btn primary" onClick={() => askJoin()}>
          Log in or sign up
        </button>
      </div>
    );
  const leave = async (path: string, body: object = {}) => {
    if (await run(path, body)) {
      setDeleting(false);
      await load();
    }
  };
  return (
    <>
      <section className="card">
        <div className="card-title">@{handle}</div>
        <div className="setting">
          <div className="setting-label">
            Sign-in<small>Use "everywhere" if you lost a device</small>
          </div>
          <div className="row wrap setting-actions">
            <button className="btn sm" disabled={busy} onClick={() => leave("logout")}>
              Log out
            </button>
            <button className="btn sm ghost" disabled={busy} onClick={() => leave("account/logout-all")}>
              Log out everywhere
            </button>
          </div>
        </div>
        {methods?.enabled && (
          <div className="setting">
            <div className="setting-label">
              Google
              <small>
                {methods.google
                  ? `Linked${methods.google.email ? ` to ${methods.google.email}` : ""}. Your email is never shown to anyone.`
                  : "Log in with Google instead of a password"}
              </small>
            </div>
            <div className="row wrap setting-actions">
              {methods.google ? (
                <button
                  className="btn sm ghost"
                  disabled={busy || !hasPassword}
                  title={hasPassword ? undefined : "Set a password first, or you'd have no way to log in"}
                  onClick={() => run("account/google/unlink", {}, "Google unlinked")}
                >
                  Unlink
                </button>
              ) : (
                <GoogleButton link label="Link Google" />
              )}
            </div>
          </div>
        )}
      </section>
      <form
        className="card col"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run("account/password", { current, next }, hasPassword ? "Password changed" : "Password set")) {
            setCurrent("");
            setNext("");
          }
        }}
      >
        <div className="card-title">{hasPassword ? "Change password" : "Set a password"}</div>
        {!hasPassword && (
          <div className="small muted">You log in with Google. A password lets you log in without it too.</div>
        )}
        <input type="text" name="username" autoComplete="username" value={handle} readOnly hidden />
        {hasPassword && (
          <label>
            <span className="label">Current password</span>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>
        )}
        <label>
          <span className="label">New password (10+ characters)</span>
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </label>
        <button className="btn self-start" disabled={busy || (hasPassword && !current) || next.length < 10}>
          {hasPassword ? "Change password" : "Set password"}
        </button>
      </form>
      {config?.social && (
        <section className="card">
          <div className="card-title">Blocked people</div>
          {blocked?.map((b) => (
            <div className="setting" key={b.handle}>
              <div className="setting-label">@{b.handle}</div>
              <button className="btn sm setting-actions" disabled={busy} onClick={() => run(`users/${b.handle}/block`)}>
                Unblock
              </button>
            </div>
          ))}
          {!blocked && <RowsSkeleton rows={2} />}
          {blocked?.length === 0 && <div className="small muted">You haven't blocked anyone.</div>}
        </section>
      )}
      <section className="card">
        <div className="setting">
          <div className="setting-label">
            Delete account<small>Removes your practice data, posts and messages</small>
          </div>
          <button className="btn sm danger setting-actions" onClick={() => setDeleting(true)}>
            Delete account
          </button>
        </div>
      </section>
      <Modal open={deleting} onClose={() => setDeleting(false)} title="Delete your account?" width={420}>
        <div className="small muted">
          This can't be undone. Your messages disappear for both people. The journal in this browser stays.
        </div>
        <label>
          <span className="label">{hasPassword ? "Your password" : `Type your username (${handle}) to confirm`}</span>
          <input
            className="input"
            type={hasPassword ? "password" : "text"}
            autoComplete={hasPassword ? "current-password" : "off"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button
          className="btn danger"
          disabled={busy || (hasPassword ? !password : password !== handle)}
          onClick={() => leave("account/delete", hasPassword ? { password } : { confirm: password })}
        >
          Delete forever
        </button>
      </Modal>
    </>
  );
}

function DataSettings() {
  const st = useStore();
  const { handle, say } = useSession();
  const file = useRef<HTMLInputElement>(null);

  const legacy = st.settings as typeof st.settings & { apiKey?: string };

  const backup = () => {
    const { trades, accounts, strategies, notes, tagLibrary, mistakeLibrary, settings } = useStore.getState();
    const { apiKey: _secret, ...safe } = settings as typeof legacy;
    download(`paperedge-backup-${new Date().toISOString().slice(0, 10)}.json`, {
      app: "PaperEdge",
      version: 2,
      exportedAt: new Date().toISOString(),
      trades,
      accounts,
      strategies,
      notes,
      tagLibrary,
      mistakeLibrary,
      settings: safe,
    });
  };
  const restore = async (f?: File) => {
    if (!f) return;
    if (f.size > MAX_BACKUP_BYTES) return say("That file is too large. The limit is 25 MB.", true);
    try {
      const data = cleanBackup(JSON.parse(await f.text()));
      if (!confirm(`Replace your journal with ${data.trades.length} trades from this backup?`)) return;
      st.importBackup(data);
      say(`Restored ${data.trades.length} trades`);
    } catch {
      say("That isn't a valid PaperEdge backup.", true);
    }
  };
  const exportAccount = async () => {
    try {
      download("paperedge-account.json", await api("account/export"));
    } catch (e) {
      say((e as Error).message, true);
    }
  };
  return (
    <>
      <section className="card">
        <div className="card-title">Journal</div>
        <div className="setting">
          <div className="setting-label">
            Backup<small>Your journal lives only in this browser</small>
          </div>
          <div className="row wrap setting-actions">
            <button className="btn sm" onClick={backup}>
              <Download size={14} /> Download
            </button>
            <button className="btn sm ghost" onClick={() => file.current?.click()}>
              <Upload size={14} /> Restore
            </button>
            <input
              ref={file}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                void restore(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        </div>
        <div className="setting">
          <div className="setting-label">
            {st.isDemo ? "Remove sample trades" : "Erase journal"}
            <small>{st.isDemo ? "Start your own journal from empty" : "Deletes trades, strategies and notes"}</small>
          </div>
          <button
            className="btn sm danger setting-actions"
            onClick={() =>
              confirm(
                "Delete all trades, strategies and notes in this browser? Download a backup first if you want to keep them.",
              ) && st.clearAll()
            }
          >
            {st.isDemo ? "Start fresh" : "Erase"}
          </button>
        </div>
        {legacy.apiKey && (
          <div className="setting">
            <div className="setting-label">
              Old API key<small>No longer used, still saved in this browser</small>
            </div>
            <button
              className="btn sm danger setting-actions"
              onClick={() =>
                confirm("Erase the saved API key from this browser? You can't recover it from here.") &&
                st.setSettings({ apiKey: undefined } as Partial<typeof legacy>)
              }
            >
              Erase key
            </button>
          </div>
        )}
      </section>
      {handle && (
        <section className="card">
          <div className="setting">
            <div className="setting-label">
              Account data<small>Practice trades, posts and messages</small>
            </div>
            <button className="btn sm setting-actions" onClick={exportAccount}>
              <Download size={14} /> Export
            </button>
          </div>
        </section>
      )}
      <section className="card">
        <div className="card-title">Legal</div>
        <div className="legal-links">
          <Link to="/legal/terms">Terms of Service</Link>
          <Link to="/legal/privacy">Privacy Notice</Link>
          <Link to="/legal/risk">Risk Disclosure</Link>
          <Link to="/legal/community">Community Rules</Link>
        </div>
      </section>
    </>
  );
}
