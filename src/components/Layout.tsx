import { Fragment, Suspense, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import {
  BarChart3,
  Bookmark,
  Bell,
  BookOpen,
  CandlestickChart,
  FlaskConical,
  Home,
  Mail,
  Menu,
  MessagesSquare,
  Plug,
  Settings,
  Wallet,
  type LucideIcon,
  Scale,
  Database,
  Compass,
} from "lucide-react";
import { useStore } from "../lib/store";
import { useSession } from "../lib/api";
import { usePracticeSync } from "../lib/practiceSync";
import { PipIcon } from "./Pip";
import { TradeForm } from "./TradeForm";
import { Flows } from "./Flows";
import { Modal } from "./ui";
import { ErrorBoundary } from "./ErrorBoundary";
import { PageSkeleton } from "./Skeleton";
import { SessionHost } from "./practice/shared";
import { TourBar } from "./TourBar";
import { Guide } from "./Guide";
import { sampleInfo } from "../lib/sample";
import { resetLocal } from "../lib/sampleLocal";

function SampleBanner() {
  const sampled = useSession((s) => s.sampled);
  const [recorded, setRecorded] = useState<number | null>(null);
  useEffect(() => {
    if (sampled) void sampleInfo().then((i) => setRecorded(i?.recorded ?? null));
  }, [sampled]);
  if (!sampled) return null;
  const when = recorded
    ? new Date(recorded).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
    : null;
  const reset = () => {
    resetLocal();
    useSession.getState().refresh();
    useSession.getState().say("Demo reset to the recorded start");
  };
  return (
    <div className="sample-banner" role="status">
      <span>
        {sampled === "site" ? (
          <>
            <b>Demo on real CoinMarketCap data</b> recorded{when ? ` on ${when}` : ""}. Trade, add holdings and start
            bots: it all works and is saved in this browser. Real accounts are coming soon.
          </>
        ) : sampled === "nokey" ? (
          <>
            <b>No CoinMarketCap key on this server.</b> This is real CMC data recorded{when ? ` on ${when}` : ""}, and
            everything still works in this browser. Add <code>CMC_API_KEY</code> to <code>.env</code> and restart for
            live data.
          </>
        ) : (
          <>
            <b>Some sections show sample data.</b> CoinMarketCap's plan on this server doesn't include them right now,
            so they show real data recorded{when ? ` on ${when}` : " earlier"}.
          </>
        )}
      </span>
      {sampled !== "plan" && (
        <button type="button" className="btn sm ghost" onClick={reset}>
          Reset demo
        </button>
      )}
    </div>
  );
}

interface NavItem {
  to: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  group?: string;
  social?: boolean;
}
const NAV: NavItem[] = [
  { to: "/markets", label: "Markets", short: "Trade", icon: CandlestickChart, group: "Practice" },
  { to: "/portfolio", label: "Portfolio", icon: Wallet },
  { to: "/backtest", label: "Test", short: "Test", icon: FlaskConical },
  { to: "/strategies", label: "Strategies", icon: Bookmark },
  { to: "/alerts", label: "Alerts", icon: Bell },
  { to: "/feed", label: "Thesis", icon: MessagesSquare, group: "Social", social: true },
  { to: "/messages", label: "Messages", short: "Chat", icon: Mail, social: true },
  { to: "/", label: "Dashboard", short: "Home", icon: Home, group: "Journal" },
  { to: "/journal", label: "Journal", icon: BookOpen },
  { to: "/edge-check", label: "Edge Check", icon: Scale },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/connections", label: "Import", icon: Plug },
  { to: "/settings", label: "Settings", icon: Settings, group: "Account" },
  { to: "/cmc", label: "CMC data", icon: Database },
];
const DEMO_NAV: NavItem[] = [
  { to: "/", label: "Start here", short: "Start", icon: Compass },
  { to: "/edge-check", label: "Edge Check", short: "Edge", icon: Scale },
  { to: "/markets", label: "Markets", short: "Trade", icon: CandlestickChart, group: "Practice" },
  { to: "/portfolio", label: "Portfolio", icon: Wallet },
  { to: "/backtest", label: "Test", short: "Test", icon: FlaskConical },
  { to: "/strategies", label: "Strategies", icon: Bookmark },
  { to: "/alerts", label: "Alerts", icon: Bell },
  { to: "/dashboard", label: "Dashboard", icon: Home, group: "Journal" },
  { to: "/journal", label: "Journal", icon: BookOpen },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/cmc", label: "CMC data", icon: Database, group: "Data" },
];
const MOBILE = ["/markets", "/backtest", "/portfolio", "/feed", "/messages"];
const DEMO_MOBILE = ["/", "/edge-check", "/markets", "/cmc"];
const JOURNAL = /^\/($|(dashboard|journal|trade|analytics|edge-check|connections|cmc)(\/|$))/;
const DEMO_MORE = /^\/(dashboard|journal|trade|analytics|portfolio|backtest|strategies|alerts)(\/|$)/;

export function Layout() {
  usePracticeSync();
  const openCount = useStore((s) => s.trades.filter((t) => t.status === "open").length);
  const count = useStore((s) => s.trades.length);
  const { unread, alerts, config } = useSession();
  const { pathname } = useLocation();
  const demo = !!config?.demo;
  const journal = (demo ? DEMO_MORE : JOURNAL).test(pathname);
  const items = demo ? DEMO_NAV : NAV.filter((n) => !n.social || (config?.social ?? true));
  const mobile = demo ? DEMO_MOBILE : MOBILE;
  const [more, setMore] = useState(false);
  useEffect(() => {
    setMore(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  const screen = pathname.startsWith("/messages") ? "/messages" : pathname;

  const active = (to: string, isActive: boolean) =>
    isActive || (to === "/markets" && pathname.startsWith("/trade-market/")) ? "active" : "";
  const badge = (to: string) => {
    const n = to === "/messages" ? unread : to === "/alerts" ? alerts : 0;
    return n > 0 && <b className="badge">{n > 99 ? "99+" : n}</b>;
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <PipIcon size={30} />
          <div className="brand-name">PaperEdge</div>
        </div>
        {items.map((n) => (
          <Fragment key={n.to}>
            {n.group && <div className="nav-group">{n.group}</div>}
            <NavLink to={n.to} end={n.to === "/"} className={({ isActive }) => `nav-item ${active(n.to, isActive)}`}>
              <n.icon size={18} strokeWidth={2.2} /> {n.label}
              {badge(n.to)}
              {n.to === "/journal" && (
                <span className="count">
                  {openCount ? (
                    <span className="row" style={{ gap: 6 }}>
                      <span className="live-dot" />
                      {openCount} open
                    </span>
                  ) : (
                    count
                  )}
                </span>
              )}
            </NavLink>
          </Fragment>
        ))}
      </aside>

      <main className={`main ${screen === "/messages" ? "main-chat" : ""}`}>
        <SampleBanner />
        <TourBar />
        <Guide />
        <motion.div key={screen} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.16 }}>
          <ErrorBoundary resetKey={pathname}>
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </motion.div>
        {screen !== "/messages" && (
          <footer className="site-foot">
            <span>For education and practice. Not financial advice. Trading is high risk.</span>
            <nav aria-label="Legal">
              {config?.demo ? (
                <Link to="/legal/demo">Demo notice</Link>
              ) : (
                <>
                  <Link to="/legal/terms">Terms</Link>
                  <Link to="/legal/privacy">Privacy</Link>
                  <Link to="/legal/risk">Risk</Link>
                  <Link to="/legal/community">Rules</Link>
                </>
              )}
            </nav>
          </footer>
        )}
      </main>

      <nav className="mobile-nav">
        {items
          .filter((n) => mobile.includes(n.to))
          .map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === "/"} className={({ isActive }) => active(n.to, isActive)}>
              <n.icon size={20} /> {n.short ?? n.label}
              {badge(n.to)}
            </NavLink>
          ))}
        <button className={journal ? "active" : ""} onClick={() => setMore(true)}>
          <Menu size={20} /> More
        </button>
      </nav>
      <Modal open={more} onClose={() => setMore(false)} title="More" width={420}>
        <div>
          {items
            .filter((n) => !mobile.includes(n.to))
            .map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === "/"} className="nav-item">
                <n.icon size={19} /> {n.label}
              </NavLink>
            ))}
        </div>
      </Modal>
      <SessionHost />
      <TradeForm />
      <Flows />
    </div>
  );
}
