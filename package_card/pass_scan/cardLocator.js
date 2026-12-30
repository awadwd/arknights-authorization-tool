// 自动框出卡牌：用 deco_e1_word.png（卡面左侧竖排 RHODES ISLAND 大字）做多尺度 NCC 模板匹配，
// 由字标位置反推整张卡面框，去重后得到「有几张卡 + 每张卡在哪」。
// 纯 JS（H5 / 微信小程序 / App 通用），无 DOM / Node 依赖。
//
// 流程：整图缩到 maxSide 的白度特征图 → FFT 加速 NCC 粗扫（多尺度，角度 0）→ 候选局部精修（角度/尺度/位移）
//       → 按 deco_e1.png 版式反推卡面框（deco_e1_word.png 是 deco_e1.png 左侧 (17,22)-(109,612) 旋转 180°）
//       → 重叠去重 → 过滤低分/不可见/比例不合理 → 按从左到右、从上到下排序返回。
import { WORD_TPL } from './cardWordTpl.js';

// ---------- 模板 ----------
// 存储图是 deco_e1.png 左侧大字块旋转 180° 的产物；正面（卡面）方向 = 存储图再转 180°。
const TW0 = WORD_TPL.w;
const TH0 = WORD_TPL.h;
const B64CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64MAP = new Int16Array(128).fill(-1);
for (let i = 0; i < B64CH.length; i++) B64MAP[B64CH.charCodeAt(i)] = i;
let _frontMask = null;
function frontMask() {
  if (_frontMask) return _frontMask;
  const s = WORD_TPL.b64;
  const bytes = new Uint8Array((TW0 * TH0 + 7) >> 3);
  let acc = 0;
  let bits = 0;
  let bi = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 61) break; // '='
    const v = c < 128 ? B64MAP[c] : -1;
    if (v < 0) continue;
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[bi++] = (acc >> bits) & 255;
    }
  }
  const fm = new Float32Array(TW0 * TH0);
  for (let y = 0; y < TH0; y++) {
    for (let x = 0; x < TW0; x++) {
      // front = 存储图旋转 180°
      const sx = TW0 - 1 - x;
      const sy = TH0 - 1 - y;
      const si = sy * TW0 + sx;
      const bit = (bytes[si >> 3] >> (si & 7)) & 1;
      fm[y * TW0 + x] = bit;
    }
  }
  _frontMask = fm;
  return fm;
}

// deco_e1.png(600x1156) 里字标裁片位置 (17,22)-(109,612)
const CROP = { x0: 17, y0: 22, w: 92, h: 590, cardW: 600, cardH: 1156 };
export const CARD_ASPECT = CROP.cardW / CROP.cardH;

// ---------- FFT ----------
const tabCache = {};
function tables(n) {
  if (tabCache[n]) return tabCache[n];
  const bits = Math.round(Math.log2(n));
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    let x = i;
    for (let b = 0; b < bits; b++) {
      r = (r << 1) | (x & 1);
      x >>= 1;
    }
    rev[i] = r;
  }
  const cosT = new Float64Array(n / 2);
  const sinT = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    const a = (2 * Math.PI * i) / n;
    cosT[i] = Math.cos(a);
    sinT[i] = Math.sin(a);
  }
  return (tabCache[n] = { rev, cosT, sinT });
}
function fft1(re, im, off, stride, n, tb) {
  const rev = tb.rev;
  const cosT = tb.cosT;
  const sinT = tb.sinT;
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) {
      const a = off + i * stride;
      const b = off + j * stride;
      let t = re[a];
      re[a] = re[b];
      re[b] = t;
      t = im[a];
      im[a] = im[b];
      im[b] = t;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < half; k++) {
        const wr = cosT[k * step];
        const wi = -sinT[k * step];
        const a = off + (i + k) * stride;
        const b = off + (i + k + half) * stride;
        const br = re[b];
        const bi = im[b];
        const tr = wr * br - wi * bi;
        const ti = wr * bi + wi * br;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}
function fft2(re, im, N1, N2, tb1, tb2, inverse) {
  if (inverse) for (let i = 0; i < N1 * N2; i++) im[i] = -im[i];
  for (let y = 0; y < N2; y++) fft1(re, im, y * N1, 1, N1, tb1);
  for (let x = 0; x < N1; x++) fft1(re, im, x, N1, N2, tb2);
  if (inverse) {
    const s = 1 / (N1 * N2);
    for (let i = 0; i < N1 * N2; i++) {
      re[i] *= s;
      im[i] = -im[i] * s;
    }
  }
}
function nextPow2(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

// ---------- 模板构建（正面模板旋转 angle 度）----------
// thF: 正面模板高度（检测图像素）; wf: 宽度系数（默认 1）
function buildTpl(thF, angleDeg, wf) {
  wf = wf || 1;
  const fm = frontMask();
  const Wf = Math.max(3, Math.round(((thF * TW0) / TH0) * wf));
  const Hf = Math.round(thF);
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const tw = Math.max(3, Math.ceil(Math.abs(Wf * c) + Math.abs(Hf * s)));
  const thR = Math.max(3, Math.ceil(Math.abs(Wf * s) + Math.abs(Hf * c)));
  const out = new Float32Array(tw * thR);
  const cx = tw / 2;
  const cy = thR / 2;
  const sx = TW0 / Wf;
  const sy = TH0 / Hf;
  for (let y = 0; y < thR; y++) {
    for (let x = 0; x < tw; x++) {
      let acc = 0;
      // 2x2 超采样
      for (let j = 0; j < 2; j++) {
        for (let i = 0; i < 2; i++) {
          const dx = x + (i + 0.5) / 2 - cx;
          const dy = y + (j + 0.5) / 2 - cy;
          const fx = dx * c + dy * s + Wf / 2;
          const fy = -dx * s + dy * c + Hf / 2;
          if (fx < 0 || fx >= Wf || fy < 0 || fy >= Hf) continue;
          const ox = Math.min(TW0 - 1, Math.max(0, Math.floor(fx * sx)));
          const oy = Math.min(TH0 - 1, Math.max(0, Math.floor(fy * sy)));
          acc += fm[oy * TW0 + ox];
        }
      }
      out[y * tw + x] = acc / 4;
    }
  }
  return { tpl: out, tw, thR, wf, thF };
}

// ---------- 特征图：白度 ink = clamp((minRGB - LO)/(HI-LO))，整图按 maxSide 缩小（区域平均）----------
export function inkOf(rgba, W, H, maxSide, LO, HI) {
  const sc = Math.min(1, maxSide / Math.max(W, H));
  const w = Math.max(16, Math.round(W * sc));
  const h = Math.max(16, Math.round(H * sc));
  const out = new Float32Array(w * h);
  const fx = W / w;
  const fy = H / h;
  const inv = 1 / (HI - LO);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * fy);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * fx);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
      let s = 0;
      let c = 0;
      for (let yy = y0; yy < y1 && yy < H; yy++) {
        for (let xx = x0; xx < x1 && xx < W; xx++) {
          const i = (yy * W + xx) * 4;
          const r = rgba[i];
          const g = rgba[i + 1];
          const b = rgba[i + 2];
          const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
          let v = (mn - LO) * inv;
          if (v < 0) v = 0;
          else if (v > 1) v = 1;
          s += v;
          c++;
        }
      }
      out[y * w + x] = s / Math.max(1, c);
    }
  }
  return { gray: out, w, h, sc };
}

// ---------- 单模板 NCC 图（FFT 循环相关）+ 峰提取 ----------
function nccPeaks(gray, w, h, ii, ii2, Wp, imgRe, imgIm, N1, N2, tb1, tb2, tp, thr, maxPeaks, out, minVar) {
  const tw = tp.tw;
  const thR = tp.thR;
  const tpl = tp.tpl;
  if (tw > w || thR > h) return;
  const N = tw * thR;
  let mt = 0;
  for (let i = 0; i < N; i++) mt += tpl[i];
  mt /= N;
  let normT = 0;
  for (let i = 0; i < N; i++) {
    const d = tpl[i] - mt;
    normT += d * d;
  }
  if (normT < 1e-3) return;
  const tre = new Float32Array(N1 * N2);
  const tim = new Float32Array(N1 * N2);
  for (let y = 0; y < thR; y++) {
    const ro = y * tw;
    const io = y * N1;
    for (let x = 0; x < tw; x++) tre[io + x] = tpl[ro + x] - mt;
  }
  fft2(tre, tim, N1, N2, tb1, tb2, false);
  const cre = new Float32Array(N1 * N2);
  const cim = new Float32Array(N1 * N2);
  const tot = N1 * N2;
  for (let i = 0; i < tot; i++) {
    const ar = imgRe[i];
    const ai = imgIm[i];
    const br = tre[i];
    const bi = -tim[i];
    cre[i] = ar * br - ai * bi;
    cim[i] = ar * bi + ai * br;
  }
  fft2(cre, cim, N1, N2, tb1, tb2, true);
  const inv = 1 / Math.sqrt(normT);
  const cand = [];
  for (let y = 0; y + thR <= h; y++) {
    for (let x = 0; x + tw <= w; x++) {
      const a = y * Wp + x;
      const b = a + tw;
      const c = a + thR * Wp;
      const d = c + tw;
      const s = ii[d] - ii[b] - ii[c] + ii[a];
      const s2 = ii2[d] - ii2[b] - ii2[c] + ii2[a];
      const varI = s2 - (s * s) / N;
      if (varI <= N * minVar) continue;
      const v = (cre[y * N1 + x] * inv) / Math.sqrt(varI);
      if (v > thr) cand.push({ v, x, y });
    }
  }
  if (!cand.length) return;
  cand.sort((p, q) => q.v - p.v);
  const rx = Math.max(2, Math.round(tw * 0.55));
  const ry = Math.max(2, Math.round(thR * 0.28));
  const kept = [];
  for (let ci = 0; ci < cand.length; ci++) {
    const c = cand[ci];
    let bad = false;
    for (let ki = 0; ki < kept.length; ki++) {
      const k = kept[ki];
      if (Math.abs(c.x - k.x) <= rx && Math.abs(c.y - k.y) <= ry) {
        bad = true;
        break;
      }
    }
    if (!bad) {
      kept.push(c);
      if (kept.length >= maxPeaks) break;
    }
  }
  for (let ki = 0; ki < kept.length; ki++) {
    const k = kept[ki];
    out.push({ score: k.v, x: k.x, y: k.y, thF: tp.thF, angle: tp.angle || 0, tw: tw, thR: thR });
  }
}

// ---------- 局部精修：在检测图上直接算 NCC（角度/尺度/位移）----------
function nccAt(gray, w, h, tpl, tw, thR, x0, y0, minVar) {
  let sum = 0;
  let sum2 = 0;
  let st = 0;
  let stt = 0;
  let stv = 0;
  const N = tw * thR;
  for (let y = 0; y < thR; y++) {
    const ro = (y0 + y) * w + x0;
    const to = y * tw;
    for (let x = 0; x < tw; x++) {
      const v = gray[ro + x];
      const t = tpl[to + x];
      sum += v;
      sum2 += v * v;
      st += t;
      stt += t * t;
      stv += t * v;
    }
  }
  const varI = sum2 - (sum * sum) / N;
  const varT = stt - (st * st) / N;
  // 低方差（纯白桌面 / 平滑渐变）区域直接判无效：否则微小噪声也会凑出虚高相关
  if (varI <= N * minVar || varT <= 1e-5) return -1;
  return (stv - (st * sum) / N) / Math.sqrt(varI * varT);
}

function refine(gray, w, h, c, baseAngle, heights, maxAng, minVar, tplCache) {
  const cx0 = c.x + c.tw / 2;
  const cy0 = c.y + c.thR / 2;
  let best = null;
  const getTpl = (thF, ang) => {
    const k = thF + '|' + Math.round(ang * 2) / 2;
    let tp = tplCache.get(k);
    if (!tp) {
      tp = buildTpl(thF, Math.round(ang * 2) / 2, 1);
      tplCache.set(k, tp);
    }
    return tp;
  };
  // 精修只在粗候选附近调整：限制总位移，避免沿字标纹理“滑”到相邻位置，造出同一张卡的错位框
  const maxDrift = Math.max(4, c.thF * 0.3);
  const evalAt = (ang, thF, wx, wy) => {
    if (Math.abs(wx - cx0) > maxDrift || Math.abs(wy - cy0) > maxDrift) return null;
    const tp = getTpl(thF, ang);
    const x = Math.round(wx - tp.tw / 2);
    const y = Math.round(wy - tp.thR / 2);
    if (x < 0 || y < 0 || x + tp.tw > w || y + tp.thR > h) return null;
    const v = nccAt(gray, w, h, tp.tpl, tp.tw, tp.thR, x, y, minVar);
    return { score: v, angle: ang, thF, x, y, tw: tp.tw, thR: tp.thR, wf: 1 };
  };
  const clampAng = (a) => Math.max(-maxAng, Math.min(maxAng, a));
  const ANG = [-15, -10, -5, 0, 5, 10, 15];
  // 粗扫：中心附近的 3x3 小偏移
  const off = Math.max(3, Math.round(c.thF * 0.12));
  for (let hi = 0; hi < heights.length; hi++) {
    const th = heights[hi];
    for (let ai = 0; ai < ANG.length; ai++) {
      const ang = clampAng(baseAngle + ANG[ai]);
      for (let yy = -1; yy <= 1; yy++) {
        for (let xx = -1; xx <= 1; xx++) {
          const r = evalAt(ang, th, cx0 + xx * off, cy0 + yy * off);
          if (r && (!best || r.score > best.score)) best = r;
        }
      }
    }
  }
  if (!best) return { score: -1, angle: baseAngle, thF: c.thF, x: c.x, y: c.y, tw: c.tw, thR: c.thR, wf: 1 };
  // 细调：坐标式（角度 → 尺度 → 位置 → 再角度）
  let curTh = best.thF;
  let curCx = best.x + best.tw / 2;
  let curCy = best.y + best.thR / 2;
  let improved = true;
  let guard = 0;
  const DA = [-3, -1.5, 0, 1.5, 3];
  const DF = [0.94, 0.97, 1.0, 1.03, 1.06];
  while (improved && guard++ < 3) {
    improved = false;
    // 角度
    for (let i = 0; i < DA.length; i++) {
      const ang = clampAng(best.angle + DA[i]);
      const r = evalAt(ang, curTh, curCx, curCy);
      if (r && r.score > best.score + 1e-5) {
        best = r;
        improved = true;
      }
    }
    // 尺度
    const baseTh = best.thF;
    for (let i = 0; i < DF.length; i++) {
      const th = Math.max(10, Math.round(baseTh * DF[i]));
      if (th === baseTh) continue;
      const r = evalAt(best.angle, th, curCx, curCy);
      if (r && r.score > best.score + 1e-5) {
        best = r;
        improved = true;
      }
    }
    // 位置
    curCx = best.x + best.tw / 2;
    curCy = best.y + best.thR / 2;
    curTh = best.thF;
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        if (!dx && !dy) continue;
        const r = evalAt(best.angle, curTh, curCx + dx, curCy + dy);
        if (r && r.score > best.score + 1e-5) {
          best = r;
          curCx = best.x + best.tw / 2;
          curCy = best.y + best.thR / 2;
          improved = true;
        }
      }
    }
    curTh = best.thF;
  }
  return best;
}

// ---------- 由字标匹配结果反推卡面框（原图像素坐标）----------
export function cardBoxOf(b, sc) {
  const thF = b.thF;
  const wf = b.wf || 1;
  const Wf = ((thF * TW0) / TH0) * wf;
  const Hf = thF;
  const rad = (b.angle * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const Cx = b.x + b.tw / 2;
  const Cy = b.y + b.thR / 2;
  const kx = Wf / CROP.w;
  const ky = Hf / CROP.h;
  const ux0 = -CROP.x0 * kx;
  const ux1 = (CROP.cardW - CROP.x0) * kx;
  const uy0 = -CROP.y0 * ky;
  const uy1 = (CROP.cardH - CROP.y0) * ky;
  const corners = [
    [ux0, uy0],
    [ux1, uy0],
    [ux0, uy1],
    [ux1, uy1]
  ];
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  for (let i = 0; i < 4; i++) {
    const u = corners[i][0];
    const v = corners[i][1];
    const px = u - Wf / 2;
    const py = v - Hf / 2;
    const x = Cx + px * c - py * s;
    const y = Cy + px * s + py * c;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x: x0 / sc, y: y0 / sc, w: (x1 - x0) / sc, h: (y1 - y0) / sc };
}

// 旋转后的卡框外接矩形宽高比（与 CARD_ASPECT 对应，用来剔除畸变过大的框）
function expectedAspect(angle) {
  const r = (angle * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  const w = CARD_ASPECT * c + s;
  const h = CARD_ASPECT * s + c;
  return w / h;
}

// 字标形状校验：只看相关系数在低对比/褶皱织物上会被“凑”出 0.5+ 的假命中，
// 这里再检查「笔画区确实比字缝亮、笔画内亮度有一致性、二值形状和模板的重合度（IoU）够高」。
// 返回各度量值（gray 为白度特征图，gx/gy/tw/thR 为检测图坐标）。
function wmQuality(gray, w, h, gx, gy, tpl, tw, thR) {
  let m1 = 0, c1 = 0, m0 = 0, c0 = 0;
  for (let y = 0; y < thR; y++) {
    const ro = (gy + y) * w + gx, to = y * tw;
    for (let x = 0; x < tw; x++) {
      const t = tpl[to + x];
      if (t > 0.5) { m1 += gray[ro + x]; c1++; } else if (t < 0.2) { m0 += gray[ro + x]; c0++; }
    }
  }
  m1 = c1 ? m1 / c1 : 0;
  m0 = c0 ? m0 / c0 : 0;
  let v1 = 0;
  for (let y = 0; y < thR; y++) {
    const ro = (gy + y) * w + gx, to = y * tw;
    for (let x = 0; x < tw; x++) {
      if (tpl[to + x] > 0.5) { const d = gray[ro + x] - m1; v1 += d * d; }
    }
  }
  const sd1 = Math.sqrt(v1 / Math.max(1, c1));
  const mid = (m0 + m1) / 2;
  let inter = 0, uni = 0;
  for (let y = 0; y < thR; y++) {
    const ro = (gy + y) * w + gx, to = y * tw;
    for (let x = 0; x < tw; x++) {
      const on = tpl[to + x] > 0.5;
      const b = gray[ro + x] > mid;
      if (on && b) inter++;
      if (on || b) uni++;
    }
  }
  const iou = inter / Math.max(1, uni);
  return { m1, m0, sep: m1 - m0, sd1, iou };
}

function overlapInfo(a, b) {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const inter = Math.max(0, ox) * Math.max(0, oy);
  const areaA = a.w * a.h;
  const areaB = b.w * b.h;
  return {
    inter,
    iou: inter / Math.max(1e-6, areaA + areaB - inter),
    contain: inter / Math.max(1e-6, Math.min(areaA, areaB))
  };
}

// ---------- 主入口 ----------
// rgba: Uint8ClampedArray / Uint8Array，长度 W*H*4；W,H 原图尺寸
// 返回：[{ score, x, y, w, h, angle, wm:{x,y,w,h,angle} }]（均为原图像素坐标，已按阅读顺序排序）
export function locateCards(rgba, W, H, opts) {
  opts = opts || {};
  const maxSide = opts.maxSide || 520;
  const LO = opts.lo == null ? 155 : opts.lo;
  const HI = opts.hi == null ? 210 : opts.hi;
  const { gray, w, h, sc } = inkOf(rgba, W, H, maxSide, LO, HI);
  if (w < 32 || h < 32) return [];
  const N1 = nextPow2(w);
  const N2 = nextPow2(h);
  const tb1 = tables(N1);
  const tb2 = tables(N2);
  const imgRe = new Float32Array(N1 * N2);
  const imgIm = new Float32Array(N1 * N2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) imgRe[y * N1 + x] = gray[y * w + x];
  }
  fft2(imgRe, imgIm, N1, N2, tb1, tb2, false);
  const Wp = w + 1;
  const ii = new Float64Array(Wp * (h + 1));
  const ii2 = new Float64Array(Wp * (h + 1));
  for (let y = 0; y < h; y++) {
    let rs = 0;
    let rs2 = 0;
    for (let x = 0; x < w; x++) {
      const v = gray[y * w + x];
      rs += v;
      rs2 += v * v;
      ii[(y + 1) * Wp + x + 1] = ii[y * Wp + x + 1] + rs;
      ii2[(y + 1) * Wp + x + 1] = ii2[y * Wp + x + 1] + rs2;
    }
  }
  const coarseThr = opts.coarseThr == null ? 0.22 : opts.coarseThr;
  const maxPeaks = opts.maxPeaks || 8;
  const minStd = opts.minStd == null ? 0.07 : opts.minStd;
  const minVar = minStd * minStd;
  const baseAngles = opts.angles || [0];
  // 尺度阶梯：thF 从 thMax 往下 /1.16 到 thMin
  const thMax = opts.thMax || Math.max(40, Math.round(Math.min(h * 0.56, w * 1.02)));
  const thMin = opts.thMin || Math.max(32, Math.round(Math.min(h, w) * 0.07));
  const heights = [];
  for (let cur = thMax; cur >= thMin; cur /= 1.16) {
    const v = Math.round(cur);
    if (!heights.length || v < heights[heights.length - 1]) heights.push(v);
  }
  if (opts.onlyHeights) heights.length = 0;
  const cands = [];
  const dbg = opts.dbg || null;
  for (let ai = 0; ai < baseAngles.length; ai++) {
    const base = baseAngles[ai];
    for (let hi2 = 0; hi2 < heights.length; hi2++) {
      const tp = buildTpl(heights[hi2], base, 1);
      tp.angle = base;
      nccPeaks(gray, w, h, ii, ii2, Wp, imgRe, imgIm, N1, N2, tb1, tb2, tp, coarseThr, maxPeaks, cands, minVar);
    }
  }
  cands.sort((a, b) => b.score - a.score);
  // 粗候选去重（同一字标的多个尺度峰合并，取大尺度）
  const uniq = [];
  const maxCand = opts.maxCand || 36;
  for (let ci = 0; ci < cands.length; ci++) {
    const c = cands[ci];
    const ccx = c.x + c.tw / 2;
    const ccy = c.y + c.thR / 2;
    let dup = false;
    for (let ki = 0; ki < uniq.length; ki++) {
      const k = uniq[ki];
      const kcx = k.x + k.tw / 2;
      const kcy = k.y + k.thR / 2;
      const rad = Math.max(c.thR, k.thR) * 0.5;
      if (Math.abs(ccx - kcx) < rad * 0.8 && Math.abs(ccy - kcy) < rad * 0.6) {
        dup = true;
        if (c.thF > k.thF) {
          k.x = c.x;
          k.y = c.y;
          k.thF = c.thF;
          k.tw = c.tw;
          k.thR = c.thR;
          k.score = Math.max(k.score, c.score);
        }
        break;
      }
    }
    if (!dup) uniq.push({ score: c.score, x: c.x, y: c.y, thF: c.thF, angle: c.angle, tw: c.tw, thR: c.thR });
    if (uniq.length >= maxCand) break;
  }
  if (dbg) {
    dbg.sc = sc;
    dbg.w = w;
    dbg.h = h;
    dbg.coarse = uniq.map((c) => ({ score: +c.score.toFixed(3), x: Math.round(c.x / sc), y: Math.round(c.y / sc), thF: c.thF }));
  }
  // 精修
  const maxAng = opts.maxAngle == null ? 18 : opts.maxAngle;
  const refined = [];
  const tplCache = new Map();
  for (let ci = 0; ci < uniq.length; ci++) {
    const c = uniq[ci];
    refined.push(refine(gray, w, h, c, c.angle, heights, maxAng, minVar, tplCache));
  }
  if (dbg) {
    dbg.refined = refined.map((b) => ({
      score: +b.score.toFixed(3),
      angle: b.angle,
      thF: b.thF,
      x: Math.round(b.x / sc),
      y: Math.round(b.y / sc),
      tw: Math.round(b.tw / sc),
      thR: Math.round(b.thR / sc)
    }));
  }
  refined.sort((a, b) => b.score - a.score);
  // 反推卡面框 + 过滤 + 去重
  const minScore = opts.minScore == null ? 0.5 : opts.minScore;
  const maxIou = opts.maxIou == null ? 0.22 : opts.maxIou;
  const maxContain = opts.maxContain == null ? 0.35 : opts.maxContain;
  const minVis = opts.minVis == null ? 0.6 : opts.minVis;
  const maxAspectErr = opts.maxAspectErr == null ? 0.16 : opts.maxAspectErr;
  // 卡面高度至少占长边的 16%：太小的命中都是缩略图/小字/挂件上的印字，不可靠
  const minCardH = opts.minCardH == null ? 0.16 : opts.minCardH;
  // 字标形状校验阈值（实拍/合照/渲染图实测：真卡 sep≥0.16 sd1≥0.12 iou≥0.45 m0≤0.26）
  const minSep = opts.minSep == null ? 0.15 : opts.minSep;
  const minSd1 = opts.minSd1 == null ? 0.09 : opts.minSd1;
  const minIou = opts.minIou == null ? 0.42 : opts.minIou;
  const maxM0 = opts.maxM0 == null ? 0.27 : opts.maxM0;
  const cards = [];
  const rejects = [];
  for (let bi = 0; bi < refined.length; bi++) {
    const b = refined[bi];
    const tag = { score: +b.score.toFixed(3), angle: +b.angle.toFixed(1), thF: b.thF, x: Math.round(b.x / sc), y: Math.round(b.y / sc), tw: Math.round(b.tw / sc), thR: Math.round(b.thR / sc) };
    if (b.score < minScore) {
      tag.why = 'score';
      rejects.push(tag);
      continue;
    }
    const box = cardBoxOf(b, sc);
    if (box.w < 8 || box.h < 8) {
      tag.why = 'small';
      rejects.push(tag);
      continue;
    }
    // 卡太小（低分辨率缩略图 / 小挂件印字）→ 不要
    if (box.h * sc < Math.max(w, h) * minCardH) {
      tag.why = 'tiny';
      rejects.push(tag);
      continue;
    }
    // 框宽高比应接近「旋转 angle 后的卡面外接矩形」
    const ea = expectedAspect(b.angle);
    const ra = box.w / box.h;
    if (Math.abs(ra - ea) / ea > maxAspectErr) {
      tag.why = 'aspect';
      tag.ra = +ra.toFixed(3);
      tag.ea = +ea.toFixed(3);
      rejects.push(tag);
      continue;
    }
    // 字标形状校验
    const tpQ = buildTpl(b.thF, b.angle, 1);
    const bx = Math.round(b.x), by = Math.round(b.y);
    if (bx < 0 || by < 0 || bx + tpQ.tw > w || by + tpQ.thR > h) {
      tag.why = 'oob';
      rejects.push(tag);
      continue;
    }
    const q = wmQuality(gray, w, h, bx, by, tpQ.tpl, tpQ.tw, tpQ.thR);
    tag.q = { sep: +q.sep.toFixed(2), sd1: +q.sd1.toFixed(2), iou: +q.iou.toFixed(2), m0: +q.m0.toFixed(2) };
    if (q.sep < minSep || q.sd1 < minSd1 || q.iou < minIou || q.m0 > maxM0) {
      tag.why = 'shape';
      rejects.push(tag);
      continue;
    }
    // 与已接受框重叠 → 重复；候选框「包住」已接受卡片的字标中心 → 也是错的（一张卡只放得下一个字标）
    let dup = false;
    const wCx = b.x + b.tw / 2;
    const wCy = b.y + b.thR / 2;
    for (let ki = 0; ki < cards.length; ki++) {
      const k = cards[ki];
      const o = overlapInfo(box, k);
      if (o.iou > maxIou || o.contain > maxContain) {
        dup = true;
        break;
      }
      const kx = (k.wm.x + k.wm.w / 2) * sc;
      const ky = (k.wm.y + k.wm.h / 2) * sc;
      if (wCx > box.x && wCx < box.x + box.w && wCy > box.y && wCy < box.y + box.h) {
        // 候选框自己也包含另一个字的中心（k 在候选框内部也算）
      }
      if (kx > box.x && kx < box.x + box.w && ky > box.y && ky < box.y + box.h) {
        dup = true;
        break;
      }
    }
    if (dup) {
      tag.why = 'dup';
      rejects.push(tag);
      continue;
    }
    // 图内可见比例（太靠边、大半截不在图里的不要）
    const vx0 = Math.max(0, box.x);
    const vy0 = Math.max(0, box.y);
    const vx1 = Math.min(W, box.x + box.w);
    const vy1 = Math.min(H, box.y + box.h);
    const vis = (Math.max(0, vx1 - vx0) * Math.max(0, vy1 - vy0)) / (box.w * box.h);
    if (vis < minVis) {
      tag.why = 'vis';
      tag.vis = +vis.toFixed(2);
      rejects.push(tag);
      continue;
    }
    // 裁剪到图内
    const x = Math.max(0, Math.round(box.x));
    const y = Math.max(0, Math.round(box.y));
    const x1 = Math.min(W, Math.round(box.x + box.w));
    const y1 = Math.min(H, Math.round(box.y + box.h));
    cards.push({
      score: +b.score.toFixed(3),
      sep: +q.sep.toFixed(2),
      iou: +q.iou.toFixed(2),
      angle: Math.round(b.angle),
      x,
      y,
      w: x1 - x,
      h: y1 - y,
      x_float: box.x,
      y_float: box.y,
      w_float: box.w,
      h_float: box.h,
      wm: {
        x: Math.round(b.x / sc),
        y: Math.round(b.y / sc),
        w: Math.round(b.tw / sc),
        h: Math.round(b.thR / sc),
        angle: Math.round(b.angle)
      }
    });
  }
  if (dbg) dbg.rejects = rejects;
  // 阅读顺序：先按行（框中心 y 差小于半张卡高视为同一行），行内按 x
  cards.sort((a, b) => {
    const rowH = Math.min(a.h, b.h) * 0.5;
    if (Math.abs(a.y + a.h / 2 - (b.y + b.h / 2)) <= rowH) return a.x - b.x;
    return a.y - b.y;
  });
  return cards.slice(0, opts.limit || 24);
}

export const __int = { buildTpl, inkOf, cardBoxOf, nccAt };
