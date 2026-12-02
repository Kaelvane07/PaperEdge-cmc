import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import "./styles/index.css";
import { Layout } from "./components/Layout";
import { PageHead } from "./components/ui";
import { PageSkeleton } from "./components/Skeleton";
import { useSession } from "./lib/api";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Journal = lazy(() => import("./pages/Journal"));
const TradeDetail = lazy(() => import("./pages/TradeDetail"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Strategies = lazy(() => import("./pages/Strategies"));
const Connections = lazy(() => import("./pages/Connections"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const Legal = lazy(() => import("./pages/Legal"));
const Markets = lazy(() => import("./pages/practice/Markets"));
const TradeMarket = lazy(() => import("./pages/practice/TradeMarket"));
const Portfolio = lazy(() => import("./pages/practice/Portfolio"));
const Lab = lazy(() => import("./pages/practice/Lab"));
const Alerts = lazy(() => import("./pages/practice/Alerts"));
const Messages = lazy(() => import("./pages/practice/Messages"));
const Feed = lazy(() => import("./pages/practice/Feed"));
const ThreadPage = lazy(() => import("./pages/practice/Thread"));
const ProfilePage = lazy(() => import("./pages/practice/Profile"));
const ConnectionsPage = lazy(() => import("./pages/practice/People").then((m) => ({ default: m.ConnectionsPage })));
const SharePage = lazy(() => import("./pages/SharePage"));
const EdgeCheck = lazy(() => import("./pages/EdgeCheck"));
const CmcData = lazy(() => import("./pages/CmcData"));
const StartHere = lazy(() => import("./pages/StartHere"));

window.addEventListener("vite:preloadError", (event) => {
  try {
    const last = Number(sessionStorage.getItem("paperedge-reloaded") ?? 0);
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem("paperedge-reloaded", String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  location.reload();
});

const share = /^\/s\/([A-Za-z0-9-]{8,64})\/?$/.exec(location.pathname);

function Home() {
  const config = useSession((s) => s.config);
  const ready = useSession((s) => s.ready);
  if (!config && !ready) return <PageSkeleton />;
  return config?.demo ? <StartHere /> : <Dashboard />;
}

function NotFound() {
  return <PageHead title="Page not found" sub="That link doesn't go anywhere." />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {share ? (
      <HashRouter>
        <Suspense fallback={null}>
          <SharePage id={share[1]} />
        </Suspense>
      </HashRouter>
    ) : (
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="journal" element={<Journal />} />
            <Route path="trade/:id" element={<TradeDetail />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="edge-check" element={<EdgeCheck />} />
            <Route path="cmc" element={<CmcData />} />
            <Route path="strategies" element={<Strategies />} />
            <Route path="playbook" element={<Navigate to="/strategies" replace />} />
            <Route path="connections" element={<Connections />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="markets" element={<Markets />} />
            <Route path="trade-market/:id" element={<TradeMarket />} />
            <Route path="backtest" element={<Lab />} />
            <Route path="alerts" element={<Alerts />} />
            <Route path="portfolio" element={<Portfolio />} />
            <Route path="feed" element={<Feed />} />
            <Route path="post/:id" element={<ThreadPage />} />
            <Route path="u/:handle" element={<ProfilePage />} />
            <Route path="u/:handle/:kind" element={<ConnectionsPage />} />
            <Route path="messages" element={<Messages />} />
            <Route path="messages/:handle" element={<Messages />} />
            <Route path="legal/:doc" element={<Legal />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </HashRouter>
    )}
  </StrictMode>,
);
