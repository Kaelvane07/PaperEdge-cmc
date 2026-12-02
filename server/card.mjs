import { crc32, deflateSync } from "node:zlib";

const W = 1200;
const H = 630;
const COLORS = {
  bg: [0, 0, 0],
  text: [244, 244, 245],
  dim: [113, 113, 122],
  line: [31, 31, 36],
  pos: [93, 212, 168],
  neg: [255, 107, 107],
};

const GLYPHS = {
  0: [" ### ", "#   #", "#  ##", "# # #", "##  #", "#   #", " ### "],
  1: ["  #  ", " ##  ", "  #  ", "  #  ", "  #  ", "  #  ", " ### "],
  2: [" ### ", "#   #", "    #", "   # ", "  #  ", " #   ", "#####"],
  3: ["#### ", "    #", "    #", " ### ", "    #", "    #", "#### "],
  4: ["   # ", "  ## ", " # # ", "#  # ", "#####", "   # ", "   # "],
  5: ["#####", "#    ", "#### ", "    #", "    #", "#   #", " ### "],
  6: [" ### ", "#    ", "#    ", "#### ", "#   #", "#   #", " ### "],
  7: ["#####", "    #", "   # ", "  #  ", " #   ", " #   ", " #   "],
  8: [" ### ", "#   #", "#   #", " ### ", "#   #", "#   #", " ### "],
  9: [" ### ", "#   #", "#   #", " ####", "    #", "    #", " ### "],
  "+": ["     ", "  #  ", "  #  ", "#####", "  #  ", "  #  ", "     "],
  "-": ["     ", "     ", "     ", "#####", "     ", "     ", "     "],
  ".": ["     ", "     ", "     ", "     ", "     ", " ##  ", " ##  "],
  ",": ["     ", "     ", "     ", "     ", " ##  ", "  #  ", " #   "],
  "%": ["##  #", "##  #", "   # ", "  #  ", " #   ", "#  ##", "#  ##"],
  " ": ["     ", "     ", "     ", "     ", "     ", "     ", "     "],
  A: [" ### ", "#   #", "#   #", "#####", "#   #", "#   #", "#   #"],
  B: ["#### ", "#   #", "#   #", "#### ", "#   #", "#   #", "#### "],
  C: [" ### ", "#   #", "#    ", "#    ", "#    ", "#   #", " ### "],
  D: ["#### ", "#   #", "#   #", "#   #", "#   #", "#   #", "#### "],
  G: [" ### ", "#   #", "#    ", "# ###", "#   #", "#   #", " ####"],
  E: ["#####", "#    ", "#    ", "#### ", "#    ", "#    ", "#####"],
  F: ["#####", "#    ", "#    ", "#### ", "#    ", "#    ", "#    "],
  I: [" ### ", "  #  ", "  #  ", "  #  ", "  #  ", "  #  ", " ### "],
  J: ["  ###", "   # ", "   # ", "   # ", "   # ", "#  # ", " ##  "],
  K: ["#   #", "#  # ", "# #  ", "##   ", "# #  ", "#  # ", "#   #"],
  L: ["#    ", "#    ", "#    ", "#    ", "#    ", "#    ", "#####"],
  N: ["#   #", "##  #", "# # #", "#  ##", "#   #", "#   #", "#   #"],
  O: [" ### ", "#   #", "#   #", "#   #", "#   #", "#   #", " ### "],
  P: ["#### ", "#   #", "#   #", "#### ", "#    ", "#    ", "#    "],
  R: ["#### ", "#   #", "#   #", "#### ", "# #  ", "#  # ", "#   #"],
  S: [" ####", "#    ", "#    ", " ### ", "    #", "    #", "#### "],
  T: ["#####", "  #  ", "  #  ", "  #  ", "  #  ", "  #  ", "  #  "],
  U: ["#   #", "#   #", "#   #", "#   #", "#   #", "#   #", " ### "],
  X: ["#   #", "#   #", " # # ", "  #  ", " # # ", "#   #", "#   #"],
  H: ["#   #", "#   #", "#   #", "#####", "#   #", "#   #", "#   #"],
  M: ["#   #", "## ##", "# # #", "# # #", "#   #", "#   #", "#   #"],
  V: ["#   #", "#   #", "#   #", "#   #", "#   #", " # # ", "  #  "],
  W: ["#   #", "#   #", "#   #", "# # #", "# # #", "## ##", "#   #"],
  Y: ["#   #", "#   #", " # # ", "  #  ", "  #  ", "  #  ", "  #  "],
  Z: ["#####", "    #", "   # ", "  #  ", " #   ", "#    ", "#####"],
  Q: [" ### ", "#   #", "#   #", "#   #", "# # #", "#  # ", " ## #"],
  "/": ["    #", "    #", "   # ", "  #  ", " #   ", "#    ", "#    "],
  ":": ["     ", " ##  ", " ##  ", "     ", " ##  ", " ##  ", "     "],
  $: [" ####", "# #  ", "# #  ", " ### ", "  # #", "  # #", "#### "],
};

function canvas() {
  const px = Buffer.alloc(W * H * 3);
  const set = (x, y, [r, g, b]) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (Math.round(y) * W + Math.round(x)) * 3;
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = b;
  };
  const rect = (x, y, w, h, c) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, c);
  };
  return { px, set, rect };
}

function textWidth(str, scale) {
  return str.length * 6 * scale - scale;
}
function drawText({ rect }, str, x, y, scale, color) {
  let cx = x;
  for (const ch of str.toUpperCase()) {
    const g = GLYPHS[ch] ?? GLYPHS[" "];
    g.forEach((row, ry) =>
      [...row].forEach((p, rx) => p === "#" && rect(cx + rx * scale, y + ry * scale, scale, scale, color)),
    );
    cx += 6 * scale;
  }
}

function encodePng(rgb) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) rgb.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export function shareCard({ kind, returnPct, curve }) {
  const c = canvas();
  c.rect(0, 0, W, H, COLORS.bg);
  const tone = returnPct >= 0 ? COLORS.pos : COLORS.neg;
  drawText(c, "PAPEREDGE", 80, 70, 5, COLORS.text);
  const label = kind === "portfolio" ? "PORTFOLIO" : "BACKTEST";
  drawText(c, label, W - 80 - textWidth(label, 4), 74, 4, COLORS.dim);
  const big = `${returnPct > 0 ? "+" : ""}${returnPct.toLocaleString("en-US", { maximumFractionDigits: Math.abs(returnPct) >= 1000 ? 0 : 1 })}%`;
  const scale = Math.min(16, Math.floor((W - 160) / (big.length * 6)));
  drawText(c, big, 80, 140, scale, tone);

  const values = (curve ?? []).filter(Number.isFinite);
  const top = 300,
    bottom = 560,
    left = 80,
    right = W - 80;
  c.rect(left, bottom, right - left, 2, COLORS.line);
  if (values.length > 1) {
    const lo = Math.min(...values),
      hi = Math.max(...values),
      span = hi - lo || 1;
    const pt = (v, i) => [
      left + (i / (values.length - 1)) * (right - left),
      bottom - 8 - ((v - lo) / span) * (bottom - top - 8),
    ];
    for (let i = 1; i < values.length; i++) {
      const [x0, y0] = pt(values[i - 1], i - 1),
        [x1, y1] = pt(values[i], i);
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let s = 0; s <= steps; s++)
        c.rect(Math.round(x0 + ((x1 - x0) * s) / steps) - 2, Math.round(y0 + ((y1 - y0) * s) / steps) - 2, 5, 5, tone);
    }
  }
  return encodePng(c.px);
}
