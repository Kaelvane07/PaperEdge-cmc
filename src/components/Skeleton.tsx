import type { CSSProperties } from "react";
import { RefreshCw } from "lucide-react";
import { useSession } from "../lib/api";

export const Bone = ({
  w = "100%",
  h = 12,
  round = false,
  style,
}: {
  w?: number | string;
  h?: number;
  round?: boolean;
  style?: CSSProperties;
}) => <span className={`bone ${round ? "round" : ""}`} style={{ width: w, height: h, ...style }} />;

const times = (n: number) => Array.from({ length: n }, (_, i) => i);

function Busy({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`skeleton ${className}`} role="status" aria-busy="true" aria-label="Loading">
      {children}
    </div>
  );
}

export function RowsSkeleton({ rows = 8, size = 32 }: { rows?: number; size?: number }) {
  return (
    <Busy>
      {times(rows).map((i) => (
        <div className="bone-row" key={i}>
          <Bone w={size} h={size} round />
          <span className="bone-lines">
            <Bone w={56 + ((i * 17) % 36)} />
            <Bone w={90 + ((i * 23) % 50)} h={9} />
          </span>
          <Bone w={62} />
          <Bone w={46} />
        </div>
      ))}
    </Busy>
  );
}

export function StatsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <Busy className="stats-strip">
      {times(count).map((i) => (
        <div key={i}>
          <Bone w={74} h={9} />
          <Bone w={110} h={17} style={{ marginTop: 8 }} />
        </div>
      ))}
    </Busy>
  );
}

export function ChartSkeleton({ height = 380 }: { height?: number }) {
  return (
    <Busy>
      <div className="bone-chart" style={{ height }}>
        {times(28).map((i) => (
          <Bone key={i} w="100%" h={Math.round(height * (0.18 + 0.4 * Math.abs(Math.sin(i * 0.55))))} />
        ))}
      </div>
    </Busy>
  );
}

export function TicketSkeleton() {
  return (
    <Busy className="col ticket">
      <div className="dirs">
        <Bone h={62} />
        <Bone h={62} />
      </div>
      <Bone w={110} h={10} />
      <Bone h={52} />
      <Bone h={26} />
      {times(3).map((i) => (
        <div className="row between" key={i}>
          <Bone w={96} h={10} />
          <Bone w={64} h={10} />
        </div>
      ))}
      <Bone h={46} />
    </Busy>
  );
}

export function MarketSkeleton() {
  return (
    <Busy className="col trade-loading">
      <div className="market-head">
        <div className="row">
          <Bone w={42} h={42} round />
          <span className="bone-lines">
            <Bone w={70} h={22} />
            <Bone w={100} h={10} />
          </span>
        </div>
        <Bone w={150} h={26} />
      </div>
      <div className="trade-grid">
        <div className="card flush chart-card">
          <div className="chart-bar">
            <Bone w={230} h={30} />
          </div>
          <ChartSkeleton />
          <div className="market-facts">
            {times(4).map((i) => (
              <div key={i}>
                <Bone w={54} h={9} />
                <Bone w={70} style={{ marginTop: 7 }} />
              </div>
            ))}
          </div>
        </div>
        <div className="card ticket-card">
          <Bone h={50} style={{ marginBottom: 14 }} />
          <TicketSkeleton />
        </div>
      </div>
    </Busy>
  );
}

export function PostSkeleton({ count = 2 }: { count?: number }) {
  return (
    <Busy className="col feed-list">
      {times(count).map((i) => (
        <div className="card post" key={i}>
          <div className="row">
            <Bone w={38} h={38} round />
            <Bone w={110} />
            <span className="grow" />
            <Bone w={64} h={16} />
          </div>
          <Bone style={{ margin: "16px 0 8px" }} />
          <Bone w="68%" style={{ marginBottom: 14 }} />
          <Bone h={236} />
        </div>
      ))}
    </Busy>
  );
}

export function PortfolioSkeleton() {
  return (
    <Busy className="col page">
      <div className="grid g4 portfolio-kpis">
        {times(4).map((i) => (
          <div className="card kpi" key={i}>
            <Bone w={70} h={10} />
            <Bone w="72%" h={24} style={{ marginTop: 14 }} />
          </div>
        ))}
      </div>
      <div className="card">
        <Bone w={220} h={20} />
        <RowsSkeleton rows={5} />
      </div>
    </Busy>
  );
}

export function ProfileSkeleton() {
  return (
    <Busy className="feed col">
      <div className="row">
        <Bone w={60} h={60} round />
        <span className="bone-lines">
          <Bone w={150} h={22} />
          <Bone w={190} h={10} />
        </span>
      </div>
      <StatsSkeleton />
      <PostSkeleton count={1} />
    </Busy>
  );
}

export function ChatSkeleton() {
  return (
    <Busy className="dm-scroll">
      {[170, 120, 230, 90, 190].map((w, i) => (
        <Bone key={i} w={w} h={38} style={{ alignSelf: i % 2 ? "flex-end" : "flex-start" }} />
      ))}
    </Busy>
  );
}

export function PageSkeleton() {
  return (
    <Busy className="col page">
      <div className="topbar">
        <span className="bone-lines">
          <Bone w={170} h={26} />
          <Bone w={250} />
        </span>
      </div>
      <div className="grid g4">
        {times(4).map((i) => (
          <Bone key={i} h={96} />
        ))}
      </div>
      <Bone h={280} />
    </Busy>
  );
}

export function LoadError({ error }: { error: string }) {
  const refresh = useSession((s) => s.refresh);
  return (
    <div className="empty" role="alert">
      <p>{error}</p>
      <button className="btn sm" onClick={refresh}>
        <RefreshCw size={14} /> Try again
      </button>
    </div>
  );
}
