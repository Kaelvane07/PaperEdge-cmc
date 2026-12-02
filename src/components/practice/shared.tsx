import { useEffect, useRef, useState } from "react";
import { popNew } from "../../lib/alerts";
import { Link, useLocation } from "react-router-dom";
import { Search } from "lucide-react";
import { money } from "../../lib/format";
import { api, useLive, useSession, type Found } from "../../lib/api";
import { Modal, SymbolDot } from "../ui";
import { Bone, RowsSkeleton } from "../Skeleton";
import { START_TEXT } from "../../lib/practice";
import { startDemoAccount } from "../../lib/demoJournal";
import { GoogleButton, GoogleReturn } from "./GoogleSignIn";

export function SessionHost() {
  const { joinOpen, askJoin, load, message, handle, consent, notices, alerts } = useSession();

  const onLegal = useLocation().pathname.startsWith("/legal/");

  const lastAlerts = useRef(alerts);
  useEffect(() => {
    if (alerts > lastAlerts.current) void popNew();
    lastAlerts.current = alerts;
  }, [alerts]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 15000);
    return () => clearInterval(timer);
  }, [load]);
  const [shown, setShown] = useState(message);
  useEffect(() => {
    setShown(message);
    if (!message) return;
    const timer = setTimeout(() => setShown(null), 4000);
    return () => clearTimeout(timer);
  }, [message]);
  return (
    <>
      {joinOpen && <JoinModal onClose={() => askJoin(false)} />}
      <GoogleReturn />
      {handle && !consent && !onLegal && <ConsentGate />}
      {handle && consent && notices > 0 && <Notices />}
      {shown && (
        <div className={`toast practice-toast ${shown.bad ? "bad" : ""}`} role="status">
          {shown.text}
        </div>
      )}
    </>
  );
}

const KIND_LABEL: Record<string, string> = { post: "post", reply: "reply", share: "share link" };

function ConsentGate() {
  const { config, load } = useSession();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const doc = (slug: string, label: string) => (
    <a href={`/#/legal/${slug}`} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );
  const accept = async () => {
    setBusy(true);
    try {
      await api("account/consent", { accept: config?.legalVersion });
      await load();

      useSession.getState().refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open required onClose={() => undefined} title="We've updated our Terms" width={460}>
      <div className="col">
        <p className="small muted">
          Please read the changes before you continue. They cover the AI research assistant, share links, where
          PaperEdge is available, and how we moderate content.
        </p>
        <label className="check">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>
            I agree to the updated {doc("terms", "Terms")} and {doc("community", "Community rules")}, and I have read
            the {doc("privacy", "Privacy notice")}, {doc("risk", "Risk disclosure")} and {doc("ai", "AI notice")}.
          </span>
        </label>
        {error && (
          <div className="small neg" role="alert">
            {error}
          </div>
        )}
        <button className="btn primary" disabled={!agreed || busy} onClick={accept}>
          {busy ? "Saving..." : "Accept and continue"}
        </button>
        <span className="tiny dim">
          Don't agree? You can still export your data or delete your account in <a href="/#/settings">Settings</a>, or{" "}
          <button
            className="link"
            onClick={async () => {
              await api("logout", {}).catch(() => null);
              await load();
            }}
          >
            log out
          </button>
          .
        </span>
      </div>
    </Modal>
  );
}

function Notices() {
  const { config, load } = useSession();
  const { data } = useLive<{ id: string; kind: string; reason: string; created: number }[]>("notices");
  const notice = data?.[0];
  if (!notice) return null;
  return (
    <Modal
      open
      required
      onClose={() => undefined}
      title={`A moderator removed your ${KIND_LABEL[notice.kind] ?? "content"}`}
      width={460}
    >
      <div className="col">
        <div>
          <span className="label">Reason</span>
          <p className="small">{notice.reason}</p>
        </div>
        <p className="tiny dim">
          Removed on {new Date(notice.created).toLocaleDateString()}. If you think this was a mistake, reply to{" "}
          {config?.operator.email || "the contact address in the Terms"} within 6 months with the link and why. A person
          will review it, and you may also have the right to use an out-of-court dispute body or the courts.
        </p>
        <button
          className="btn primary"
          onClick={async () => {
            await api(`notices/${notice.id}/read`, {}).catch(() => null);
            await load();
          }}
        >
          OK
        </button>
      </div>
    </Modal>
  );
}

export function DemoTerms() {
  return (
    <p className="tiny dim demo-terms">
      By starting the demo you confirm you're 18 or older and have read the{" "}
      <a href="#/legal/demo" target="_blank" rel="noopener noreferrer">
        Demo notice
      </a>
      . Practice money only, not financial advice.
    </p>
  );
}

function DemoJoin({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = async () => {
    setBusy(true);
    setError("");
    try {
      await startDemoAccount();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Try PaperEdge" width={420}>
      <div className="col join">
        <div className="small muted">
          Start a throwaway demo account with {START_TEXT} in practice money. No sign-up, no email, no password. Real
          accounts are coming soon.
        </div>
        {error && (
          <div className="small neg" role="alert">
            {error}
          </div>
        )}
        <button className="btn primary" disabled={busy} onClick={() => void start()}>
          {busy ? "Starting the demo" : "Start the demo"}
        </button>
        <DemoTerms />
      </div>
    </Modal>
  );
}

function JoinModal({ onClose }: { onClose: () => void }) {
  const load = useSession((s) => s.load);
  const version = useSession((s) => s.config?.legalVersion);
  const google = useSession((s) => s.config?.google);

  const passwordSignup = useSession((s) => s.config?.passwordSignup ?? true);
  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [handle, setHandle] = useState("");
  const [password, setPassword] = useState("");
  const [adult, setAdult] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";
  const googleOnly = signup && google && !passwordSignup;
  const demo = useSession((s) => s.config?.demo);
  const tryDemo = async () => {
    setBusy(true);
    setError("");
    try {
      await api("demo/start", { adult, accept: agreed ? version : "" });
      await load();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  if (demo) return <DemoJoin onClose={onClose} />;
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await api(mode, signup ? { handle, password, adult, accept: agreed ? version : "" } : { handle, password });
      await load();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const legal = (doc: string, label: string) => (
    <a href={`#/legal/${doc}`} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );
  const checks = (
    <>
      <label className="check">
        <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
        <span>I am 18 or older.</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>
          I agree to the {legal("terms", "Terms")} and {legal("community", "Community rules")}, I have read the{" "}
          {legal("privacy", "Privacy notice")} and {legal("risk", "Risk disclosure")}, and I'm not in a restricted
          country or on a sanctions list.
        </span>
      </label>
    </>
  );
  return (
    <Modal
      open
      onClose={onClose}
      title={signup ? `Start with ${START_TEXT} in practice money` : "Welcome back"}
      width={420}
    >
      <form
        className="col join"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {googleOnly ? (
          <>
            <div className="small muted">
              Sign up with Google. It confirms you're a real person, which keeps fake accounts out. You pick a public
              username next; your email is never shown. Practice money has no real value.
            </div>
            <GoogleButton />
          </>
        ) : (
          google && (
            <>
              <GoogleButton />
              <div className="join-or">
                <span>or with your username</span>
              </div>
            </>
          )
        )}
        {signup && !googleOnly && (
          <div className="small muted">
            Pick a username. Other people will see it. Practice money has no real value.
          </div>
        )}
        {!googleOnly && (
          <>
            <label>
              <span className="label">Username</span>
              <input
                className="input"
                name="username"
                autoFocus
                autoCapitalize="none"
                autoComplete="username"
                value={handle}
                maxLength={20}
                onChange={(e) => setHandle(e.target.value)}
              />
            </label>
            <label>
              <span className="label">Password{signup && " (10+ characters)"}</span>
              <input
                className="input"
                name="password"
                type="password"
                maxLength={200}
                autoComplete={signup ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {signup && (
              <>
                {checks}
                <div className="tiny warn-text">No password reset yet, so save your password.</div>
              </>
            )}
            {error && (
              <div className="small neg" role="alert">
                {error}
              </div>
            )}
            <button className="btn primary" disabled={busy || !handle || !password || (signup && (!adult || !agreed))}>
              {signup ? "Start practicing" : "Log in"}
            </button>
            {signup && demo && (
              <button
                type="button"
                className="btn"
                disabled={busy || !adult || !agreed}
                onClick={() => void tryDemo()}
                title="A throwaway account with $100,000 in practice money. No username or password."
              >
                Try the demo, no sign-up
              </button>
            )}
          </>
        )}
        {googleOnly && demo && (
          <>
            <div className="join-or">
              <span>or look around first</span>
            </div>
            {checks}
            {error && (
              <div className="small neg" role="alert">
                {error}
              </div>
            )}
            <button type="button" className="btn" disabled={busy || !adult || !agreed} onClick={() => void tryDemo()}>
              Try the demo, no sign-up
            </button>
          </>
        )}
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => {
            setMode(signup ? "login" : "signup");
            setError("");
          }}
        >
          {signup
            ? "I already have an account"
            : google && !passwordSignup
              ? "New here? Sign up"
              : "Create a new username"}
        </button>
      </form>
    </Modal>
  );
}

export function AccountButton({ equity }: { equity?: number }) {
  const { handle, ready, askJoin, config } = useSession();
  const demo = !!config?.demo;
  if (!ready) return <Bone w={180} h={38} />;
  if (!handle)
    return (
      <button className="btn primary" onClick={() => askJoin()}>
        {demo ? "Start the demo" : `Get ${START_TEXT} practice money`}
      </button>
    );
  return (
    <>
      {equity !== undefined && (
        <Link className="btn mono" to="/portfolio">
          {money(equity)}
        </Link>
      )}
      {demo ? (
        <span className="chip account-name" title={`@${handle}`}>
          Demo account
        </span>
      ) : (
        <Link className="btn ghost account-name" to={`/u/${handle}`}>
          @{handle}
        </Link>
      )}
    </>
  );
}

export function SearchBox({
  onPick,
  placeholder = "Search any coin, stock or pair",
}: {
  onPick: (f: Found) => void;
  placeholder?: string;
}) {
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  const { data, error } = useLive<Found[]>(term ? `search?q=${encodeURIComponent(term)}` : null);
  const pick = (f: Found) => {
    setText("");
    setTerm("");
    onPick(f);
  };
  return (
    <div className="search-box">
      <Search size={16} />
      <input
        className="input"
        aria-label={placeholder}
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setText("");
            setTerm("");
          }
          if (e.key === "Enter" && term === text.trim() && data?.[0]) pick(data[0]);
        }}
      />
      {text && term && (
        <div className="search-results">
          {data?.map((f) => (
            <button key={f.id} type="button" onClick={() => pick(f)}>
              <SymbolDot asset={f.id} symbol={f.symbol} size={28} />
              <span className="grow clip">
                <b>{f.symbol}</b> <span className="muted">{f.name}</span>
              </span>
              <span className="tiny dim">{f.exchange ?? f.kind}</span>
            </button>
          ))}
          {!data && !error && <RowsSkeleton rows={4} size={28} />}
          {(error || data?.length === 0) && <div className="small muted search-empty">{error || "Nothing found"}</div>}
        </div>
      )}
    </div>
  );
}
