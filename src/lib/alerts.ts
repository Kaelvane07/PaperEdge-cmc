import { api, priceText } from "./api";

const SEEN = "pe:alerts-popped";

export const popupsOn = () => typeof Notification !== "undefined" && Notification.permission === "granted";

export async function turnOnPopups() {
  if (typeof Notification === "undefined") return false;
  return (await Notification.requestPermission()) === "granted";
}

interface Popped {
  id: string;
  created: number;
  symbol: string;
  side: "long" | "short";
  name: string;
  tf: string;
  price: number;
  read?: number;
}

export async function popNew() {
  if (!popupsOn()) return;
  let since = 0;
  try {
    since = Number(localStorage.getItem(SEEN)) || 0;
  } catch {}
  const list = await api<Popped[]>("alerts").catch(() => null);
  if (!list) return;
  const fresh = list.filter((a) => !a.read && a.created > since).slice(0, 3);
  if (!since && fresh.length) fresh.splice(1);
  for (const a of fresh) {
    const n = new Notification(`${a.symbol} ${a.side === "long" ? "long" : "short"} entry`, {
      body: `${a.name} · ${a.tf} close at ${priceText(a.price)}`,
      tag: a.id,
    });
    n.onclick = () => {
      window.focus();
      location.hash = "#/alerts";
    };
  }
  const newest = Math.max(since, ...list.map((a) => a.created));
  try {
    localStorage.setItem(SEEN, String(newest));
  } catch {}
}
