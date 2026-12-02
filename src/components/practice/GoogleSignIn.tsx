import { useEffect, useState } from "react";
import { api, useSession } from "../../lib/api";
import { Modal } from "../ui";

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

const here = () => location.hash.slice(1).split("?")[0] || "/";

export function GoogleButton({ link = false, label = "Continue with Google" }: { link?: boolean; label?: string }) {
  const href = `/api/auth/google?back=${encodeURIComponent(link ? "/settings" : here())}${link ? "&link=1" : ""}`;
  return (
    <a className="btn google-btn" href={href}>
      <GoogleMark /> {label}
    </a>
  );
}

const LOGIN_ERRORS: Record<string, string> = {
  expired: "That Google sign-in took too long. Try again.",
  cancelled: "Google sign-in was cancelled.",
  failed: "Google sign-in didn't work. Try again.",
  suspended: "This account is suspended. Contact support.",
};

export function GoogleReturn() {
  const { handle, ready, config, say, load } = useSession();
  const [pending, setPending] = useState<{ email: string | null; suggestion: string } | null>(null);

  useEffect(() => {
    const m = /[?&](login|google)=(\w+)/.exec(location.hash);
    if (!m) return;
    if (m[1] === "login") say(LOGIN_ERRORS[m[2]] ?? LOGIN_ERRORS.failed, true);
    else if (m[2] === "linked") say("Google linked. You can log in with it now.");
    else say("That Google account is already linked to another PaperEdge account.", true);
    history.replaceState(null, "", location.pathname + location.hash.replace(/[?&](login|google)=\w+/, ""));
  }, [say]);

  useEffect(() => {
    if (!ready || handle || !config?.google) return;
    api<{ pending: boolean; email?: string | null; suggestion?: string }>("auth/google/pending")
      .then((p) => p.pending && setPending({ email: p.email ?? null, suggestion: p.suggestion ?? "" }))
      .catch(() => null);
  }, [ready, handle, config?.google]);

  if (!pending || handle) return null;
  return <PickUsername {...pending} onDone={load} onClose={() => setPending(null)} />;
}

function PickUsername({
  email,
  suggestion,
  onDone,
  onClose,
}: {
  email: string | null;
  suggestion: string;
  onDone: () => Promise<void>;
  onClose: () => void;
}) {
  const version = useSession((s) => s.config?.legalVersion);
  const [name, setName] = useState(suggestion);
  const [adult, setAdult] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const legal = (doc: string, label: string) => (
    <a href={`#/legal/${doc}`} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );
  const create = async () => {
    setBusy(true);
    setError("");
    try {
      await api("auth/google/finish", { handle: name, adult, accept: agreed ? version : "" });
      await onDone();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Pick your username" width={420}>
      <form
        className="col join"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <div className="small muted">
          Signed in with Google{email ? ` as ${email}` : ""}. Your username is public; your email isn't.
        </div>
        <label>
          <span className="label">Username</span>
          <input
            className="input"
            autoFocus
            autoCapitalize="none"
            value={name}
            maxLength={20}
            onChange={(e) => setName(e.target.value)}
          />
          <span className="tiny dim">3-20 letters, numbers or underscores.</span>
        </label>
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
        {error && (
          <div className="small neg" role="alert">
            {error}
          </div>
        )}
        <button className="btn primary" disabled={busy || !name || !adult || !agreed}>
          {busy ? "Creating..." : "Start practicing"}
        </button>
      </form>
    </Modal>
  );
}
