// package_card/pass_scan/vision.js —— 通行证照片本地识别引擎（纯 JS，不依赖 uni / canvas / DOM）
//
// 思路（为什么这么做）：
//   通行证上的「条码」是装饰性的自定义花纹（不是 Code128/EAN 之类标准码，扫不出东西），
//   所以编号没法从条码解出来；小字代号（ARKNIGHTS-AA02）在照片里只有几像素高，
//   也认不出来。最稳的特征是正面那块**粗体白色英文名**：
//     · 大字、白字、字形独特，且只有 446 个候选（字典型匹配，不会「认错成别的字」）；
//     · 模板提前渲染成 96x16 二值掩码随包带（nameAtlas.js），运行时只做汉明距离比对。
//   识别流程：照片像素(RGBA) → 找白色文字行 → 归一化成 96x16 掩码 → 与图集比对 → 出候选。
//   识别结果只作为「候选」，最终点亮仍由用户确认/修正。
//
// 精一 / 精二（纯色 / 彩窗）：精一下半是大块纯色块，精二是整幅立绘 + 渐变，
//   由 estimateElite() 用下半块的颜色集中度做初判（需实拍再校准阈值）。
//
// 所有函数都只吃普通 JS 数据；在小程序里由页面把 canvas getImageData 的像素传进来。

import { ATLAS_META, NAME_MASKS, NAME_MASKS_ALT, NAME_MAP } from "./nameAtlas.js";

const GW = ATLAS_META.w; // 96
const GH = ATLAS_META.h; // 16
const NBITS = GW * GH;

/** 兼容各端的 base64 解码（小程序没有 atob） */
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function b64decode(s) {
	const out = new Uint8Array((s.length * 3) >> 2);
	let o = 0;
	let buf = 0;
	let bits = 0;
	for (let i = 0; i < s.length; i++) {
		const c = s.charCodeAt(i);
		const v = c === 61 ? 0 : B64.indexOf(s[i]);
		if (v < 0) continue;
		buf = (buf << 6) | v;
		bits += 6;
		if (bits >= 8) {
			bits -= 8;
			out[o++] = (buf >> bits) & 255;
		}
	}
	return out.subarray(0, o);
}

let _atlasBits = null; // key -> Uint8Array(NBITS) 0/1
/** 图集位图（懒解码一次） */
export function getAtlasBits() {
	if (_atlasBits) return _atlasBits;
	const map = {};
	for (const k in NAME_MASKS) {
		const bytes = b64decode(NAME_MASKS[k]);
		const bits = new Uint8Array(NBITS);
		for (let i = 0; i < NBITS; i++) bits[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
		map[k] = bits;
	}
	_atlasBits = map;
	return map;
}

export function atlasInfo() {
	return { keys: Object.keys(NAME_MASKS).length, w: GW, h: GH };
}

// ---------------------------------------------------------------------------
// 像素工具
// ---------------------------------------------------------------------------

/** 像素是否接近「白色文字」：足够亮且几乎无彩度（彩色背景/红色底块都会被排除） */
function isWhiteAt(px, i, thr) {
	const r = px[i];
	const g = px[i + 1];
	const b = px[i + 2];
	const mn = r < g ? (r < b ? r : b) : g < b ? g : b;
	const mx = r > g ? (r > b ? r : b) : g > b ? g : b;
	const t = thr == null ? 115 : thr;
	return mn >= t && mx - mn <= 80;
}

/**
 * 在指定矩形里提取「白色文字」并归一化成 96x16 掩码。
 * @param {Uint8ClampedArray|Uint8Array} px RGBA 像素（4 字节/像素）
 * @param {number} width 整图宽
 * @param {number} height 整图高
 * @param {{x:number,y:number,w:number,h:number}} rect 要提取的区域（整图像素坐标，会被裁剪到图内）
 * @returns {{bits:Uint8Array, box:{x:number,y:number,w:number,h:number}, density:number}|null}
 */
export function maskFromRect(px, width, height, rect, thr) {
	const x0 = Math.max(0, Math.round(rect.x));
	const y0 = Math.max(0, Math.round(rect.y));
	const x1 = Math.min(width, Math.round(rect.x + rect.w));
	const y1 = Math.min(height, Math.round(rect.y + rect.h));
	const w = x1 - x0;
	const h = y1 - y0;
	if (w < 8 || h < 4) return null;

	// 1) 白字掩码 + 每行/每列白点计数
	const mask = new Uint8Array(w * h);
	const rowCnt = new Int32Array(h);
	const colCnt = new Int32Array(w);
	let total = 0;
	for (let y = 0; y < h; y++) {
		let i = ((y0 + y) * width + x0) * 4;
		const base = y * w;
		for (let x = 0; x < w; x++, i += 4) {
			if (isWhiteAt(px, i, thr)) {
				mask[base + x] = 1;
				rowCnt[y]++;
				colCnt[x]++;
				total++;
			}
		}
	}
	if (total < 12) return null;

	// 2) 收紧到白点包围盒（列至少 1 个白点，行至少 1 个）
	let ty = 0;
	while (ty < h && rowCnt[ty] === 0) ty++;
	let by = h - 1;
	while (by > ty && rowCnt[by] === 0) by--;
	// 去掉上下各 1 行「描边/阴影」噪声：若边缘行白点数远小于峰值则裁掉
	const peakRow = Math.max.apply(null, Array.from(rowCnt));
	while (ty < by && rowCnt[ty] < peakRow * 0.04) ty++;
	while (by > ty && rowCnt[by] < peakRow * 0.04) by--;
	let lx = 0;
	while (lx < w && colCnt[lx] === 0) lx++;
	let rx = w - 1;
	while (rx > lx && colCnt[rx] === 0) rx--;

	const bw = rx - lx + 1;
	const bh = by - ty + 1;
	if (bw < 6 || bh < 4) return null;

	// 3) 面积平均下采样到 96x16，覆盖度 > 0.5 记 1
	const bits = new Uint8Array(NBITS);
	let ones = 0;
	for (let gy = 0; gy < GH; gy++) {
		const sy0 = ty + (gy * bh) / GH;
		const sy1 = ty + ((gy + 1) * bh) / GH;
		const iy0 = Math.floor(sy0);
		const iy1 = Math.max(iy0 + 1, Math.ceil(sy1));
		for (let gx = 0; gx < GW; gx++) {
			const sx0 = lx + (gx * bw) / GW;
			const sx1 = lx + ((gx + 1) * bw) / GW;
			const ix0 = Math.floor(sx0);
			const ix1 = Math.max(ix0 + 1, Math.ceil(sx1));
			let sum = 0;
			let cnt = 0;
			for (let y = iy0; y < iy1 && y <= by; y++) {
				const base = y * w;
				for (let x = ix0; x < ix1 && x <= rx; x++) {
					sum += mask[base + x];
					cnt++;
				}
			}
			if (cnt && sum / cnt > 0.45) {
				bits[gy * GW + gx] = 1;
				ones++;
			}
		}
	}
	return {
		bits,
		box: { x: x0 + lx, y: y0 + ty, w: bw, h: bh },
		density: ones / NBITS,
	};
}

/** 归一化汉明距离（0 = 完全一致，1 = 完全不同） */
export function hamming(a, b) {
	let d = 0;
	for (let i = 0; i < NBITS; i++) {
		if (a[i] !== b[i]) d++;
	}
	return d / NBITS;
}

/**
 * 掩码比对：返回按相似度排序的候选。
 * @param {Uint8Array} bits maskFromRect 产出的 96x16 掩码
 * @param {number} [topK=5]
 * @returns {{key:string, score:number, matches:{en:string,cn:string}[], ens:string[]}[]}
 */
export function matchMask(bits, topK) {
	const atlas = getAtlasBits();
	const res = [];
	for (const k in atlas) {
		const s = hamming(bits, atlas[k]);
		const matches = NAME_MAP[k] || [];
		res.push({ key: k, score: s, matches, ens: matches.map((m) => m.en) });
	}
	res.sort((a, b) => a.score - b.score);
	return res.slice(0, topK || 5);
}

// ---------------------------------------------------------------------------
// 远拍 / 合照小字的兜底识别（深水区，结果只作「候选」）
//
// 为什么不能复用上面那套：近拍单卡时名字行有 60~100px 高，原流程（固定阈值 115 找
// 白字行 + 整段收紧成包围盒 + 拉伸到 96x16）就够了。但合照里每张卡只有 ~200x400px、
// 名字行只有 15~20px 高时，会同时踩三个坑：
//   ① 字偏灰、和背景对比低，阈值 115 找不到行，要换 140~228 多档阈值；
//   ② 行段包围盒里混进旁边的高光/白边（实测 LEMUEN 的 bbox 从 65px 被撑到 83px），
//      一拉伸整行字就全错位 —— 要按「列墨迹最长连续段」把名字本身切出来；
//   ③ 通行证印的名字是窄体，主图集是 Arial Bold，笔画宽度对不上（正确名字 raw 0.38，
//      和乱猜一样）；换 Bahnschrift 窄体模板后能降到 0.29~0.31 排第 1。
// 即便这样，15px 小字的信号仍然很弱（实测 12 张合照格子只有 3 张能排第 1），
// 所以 recognizePassDeep 永远只产出「候选」，由页面按低置信处理、默认不勾选。
// ---------------------------------------------------------------------------

/** 把掩码按「行墨迹段 → 列墨迹段」收紧后归一化成 96x16（比 maskFromRect 抗杂边） */
export function maskFromRectClean(px, width, height, rect, thr) {
	const x0 = Math.max(0, Math.round(rect.x));
	const y0 = Math.max(0, Math.round(rect.y));
	const x1 = Math.min(width, Math.round(rect.x + rect.w));
	const y1 = Math.min(height, Math.round(rect.y + rect.h));
	const w = x1 - x0;
	const h = y1 - y0;
	if (w < 8 || h < 4) return null;
	const mask = new Uint8Array(w * h);
	const rowCnt = new Int32Array(h);
	let total = 0;
	for (let y = 0; y < h; y++) {
		let i = ((y0 + y) * width + x0) * 4;
		const base = y * w;
		for (let x = 0; x < w; x++, i += 4) {
			if (isWhiteAt(px, i, thr)) {
				mask[base + x] = 1;
				rowCnt[y]++;
				total++;
			}
		}
	}
	if (total < 12) return null;
	// 1) 行段：行白点数 >= 峰值 8%，允许 1 行空隙，取墨迹最多的一段
	let peakRow = 0;
	for (let y = 0; y < h; y++) if (rowCnt[y] > peakRow) peakRow = rowCnt[y];
	const rowMin = Math.max(1, Math.round(peakRow * 0.08));
	let bestRun = null;
	let cur = null;
	let gap = 0;
	for (let y = 0; y < h; y++) {
		if (rowCnt[y] >= rowMin) {
			if (!cur) cur = { s: y, e: y, ink: 0 };
			cur.e = y;
			cur.ink += rowCnt[y];
			gap = 0;
		} else if (cur) {
			gap++;
			if (gap > 1) {
				if (!bestRun || cur.ink > bestRun.ink) bestRun = cur;
				cur = null;
				gap = 0;
			}
		}
	}
	if (cur && (!bestRun || cur.ink > bestRun.ink)) bestRun = cur;
	if (!bestRun) return null;
	const rs = bestRun.s;
	const re = bestRun.e;
	const bh = re - rs + 1;
	// 2) 列段：只统计行段内，按列墨迹连续段（允许字间距 <= 0.5 行高）取墨迹最多的一段
	const cc = new Int32Array(w);
	for (let y = rs; y <= re; y++) {
		const base = y * w;
		for (let x = 0; x < w; x++) if (mask[base + x]) cc[x]++;
	}
	const colMin = Math.max(1, Math.round(bh * 0.05));
	const maxGap = Math.max(2, Math.round(bh * 0.5));
	let bestCol = null;
	cur = null;
	gap = 0;
	for (let x = 0; x < w; x++) {
		if (cc[x] >= colMin) {
			if (!cur) cur = { l: x, r: x, ink: 0 };
			cur.r = x;
			cur.ink += cc[x];
			gap = 0;
		} else if (cur) {
			gap++;
			if (gap > maxGap) {
				if (!bestCol || cur.ink > bestCol.ink) bestCol = cur;
				cur = null;
				gap = 0;
			}
		}
	}
	if (cur && (!bestCol || cur.ink > bestCol.ink)) bestCol = cur;
	if (!bestCol) return null;
	const lx = bestCol.l;
	const rx = bestCol.r;
	const bw = rx - lx + 1;
	// 3) 在列范围内收紧上下边界
	const rowsIn = new Int32Array(h);
	for (let y = rs; y <= re; y++) {
		const base = y * w;
		for (let x = lx; x <= rx; x++) if (mask[base + x]) rowsIn[y]++;
	}
	let ty = rs;
	let by = re;
	while (ty < by && rowsIn[ty] === 0) ty++;
	while (by > ty && rowsIn[by] === 0) by--;
	const fh = by - ty + 1;
	if (bw < 6 || fh < 4) return null;
	// 4) 面积平均下采样到 96x16
	const bits = new Uint8Array(NBITS);
	let ones = 0;
	for (let gy = 0; gy < GH; gy++) {
		const sy0 = ty + (gy * fh) / GH;
		const sy1 = ty + ((gy + 1) * fh) / GH;
		const iy0 = Math.floor(sy0);
		const iy1 = Math.max(iy0 + 1, Math.ceil(sy1));
		for (let gx = 0; gx < GW; gx++) {
			const sx0 = lx + (gx * bw) / GW;
			const sx1 = lx + ((gx + 1) * bw) / GW;
			const ix0 = Math.floor(sx0);
			const ix1 = Math.max(ix0 + 1, Math.ceil(sx1));
			let sum = 0;
			let cnt = 0;
			for (let y = iy0; y < iy1 && y <= by; y++) {
				const base = y * w;
				for (let x = ix0; x < ix1 && x <= rx; x++) {
					sum += mask[base + x];
					cnt++;
				}
			}
			if (cnt && sum / cnt > 0.45) {
				bits[gy * GW + gx] = 1;
				ones++;
			}
		}
	}
	return { bits, box: { x: x0 + lx, y: y0 + ty, w: bw, h: fh }, density: ones / NBITS };
}

let _atlasAltBits = null;
/** 第二套（窄体）图集位图，懒解码 */
export function getAltAtlasBits() {
	if (_atlasAltBits) return _atlasAltBits;
	const map = {};
	for (const k in NAME_MASKS_ALT) {
		const bytes = b64decode(NAME_MASKS_ALT[k]);
		const bits = new Uint8Array(NBITS);
		for (let i = 0; i < NBITS; i++) bits[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
		map[k] = bits;
	}
	_atlasAltBits = map;
	return map;
}

/**
 * 远拍 / 合照小字兜底识别：
 *   多档阈值 × 多档左侧白条让开比例找行段 → 只留名字区（卡片 50%~88% 高）里的行
 *   → maskFromRectClean 切干净 → 主图集 / 窄体图集取较低的原始汉明分 → 按分排序合并。
 *   分数不是概率；ok 只在 raw <= acceptScore（默认 0.3）时为 true（近拍才可能）。
 * @param {{acceptScore?:number, topK?:number, stripSkips?:number[], thresholds?:number[]}} [opts]
 */
export function recognizePassDeep(px, width, height, area, opts) {
	const o = opts || {};
	const accept = o.acceptScore == null ? 0.3 : o.acceptScore;
	const topK = o.topK || 6;
	const rawAr = area || { x: 0, y: 0, w: width, h: height };
	const skips = Array.isArray(o.stripSkips) && o.stripSkips.length ? o.stripSkips : [0, 0.1, 0.2, 0.3];
	const thrs = Array.isArray(o.thresholds) && o.thresholds.length ? o.thresholds : [150, 195, 215, 228];
	const pads = [0, 1];
	const atlas = getAtlasBits();
	const altAtlas = getAltAtlasBits();
	// 1) 收集行段并用 clean 掩码切出候选文本（框完全相同的去重）
	const masks = [];
	const seenKey = {};
	let tried = 0;
	for (let si = 0; si < skips.length; si++) {
		const skip = skips[si];
		const ar = { x: rawAr.x + rawAr.w * skip, y: rawAr.y, w: rawAr.w * (1 - skip), h: rawAr.h };
		for (let ti = 0; ti < thrs.length; ti++) {
			const thr = thrs[ti];
			const bs = findTextBands(px, width, height, ar, thr);
			tried += bs.length;
			for (let bi = 0; bi < bs.length; bi++) {
				const b = bs[bi];
				const cy = (b.y + b.h / 2 - rawAr.y) / rawAr.h;
				if (cy < 0.5 || cy > 0.88) continue;
				if (b.w / b.h < 1.4) continue;
				for (let pi = 0; pi < pads.length; pi++) {
					const pad = pads[pi];
					const m = maskFromRectClean(
						px,
						width,
						height,
						{ x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 },
						thr
					);
					if (!m || m.density < 0.05 || m.density > 0.55) continue;
					if (m.box.w / m.box.h < 1.8) continue;
					const k = m.box.x + "," + m.box.y + "," + m.box.w + "," + m.box.h;
					if (seenKey[k]) continue;
					seenKey[k] = 1;
					masks.push({ m, thr });
				}
			}
		}
	}
	// 2) 逐候选文本比对两套图集，每个键只留最低分
	const agg = {};
	for (let mi = 0; mi < masks.length; mi++) {
		const m = masks[mi].m;
		for (const k in atlas) {
			const s0 = hamming(m.bits, atlas[k]);
			const s1 = altAtlas[k] ? hamming(m.bits, altAtlas[k]) : 1;
			const s = s0 < s1 ? s0 : s1;
			if (!agg[k] || s < agg[k].raw) {
				agg[k] = { key: k, raw: s, matches: NAME_MAP[k] || [], ens: (NAME_MAP[k] || []).map((x) => x.en), box: m.box, thr: masks[mi].thr };
			}
		}
	}
	const all = Object.keys(agg).map((k) => agg[k]);
	all.sort((a, b) => a.raw - b.raw);
	if (!all.length) return { ok: false, deep: true, reason: 'no-text-line', score: 1, key: '', candidates: [], box: null, tried };
	const top = all.slice(0, topK).map((c) => ({
		key: c.key,
		score: c.raw,
		matches: c.matches,
		ens: c.ens,
		box: c.box,
		thr: c.thr,
	}));
	const head = top[0];
	return {
		ok: head.score <= accept,
		deep: true,
		score: head.score,
		key: head.key,
		candidates: top,
		box: head.box,
		thr: head.thr,
		tried,
		all: all.slice(0, 8),
	};
}

// ---------------------------------------------------------------------------
// 整张照片：找「粗体白色文字行」并逐个尝试
// ---------------------------------------------------------------------------

/**
 * 在给定卡片区域内寻找所有疑似文字行（白点行投影的连续段），返回切好的行矩形。
 * @param {ArrayLike<number>} px RGBA
 * @returns {{x:number,y:number,w:number,h:number}[]}
 */
export function findTextBands(px, width, height, area, thr) {
	const x0 = Math.max(0, Math.round(area.x));
	const y0 = Math.max(0, Math.round(area.y));
	const x1 = Math.min(width, Math.round(area.x + area.w));
	const y1 = Math.min(height, Math.round(area.y + area.h));
	const w = x1 - x0;
	const h = y1 - y0;
	if (w < 16 || h < 8) return [];

	const rowCnt = new Int32Array(h);
	const colCnt = new Int32Array(w);
	for (let y = 0; y < h; y++) {
		let i = ((y0 + y) * width + x0) * 4;
		for (let x = 0; x < w; x++, i += 4) {
			if (isWhiteAt(px, i, thr)) {
				rowCnt[y]++;
				colCnt[x]++;
			}
		}
	}

	// 行投影平滑（3 行均值）
	const sm = new Float32Array(h);
	for (let y = 0; y < h; y++) {
		const a = rowCnt[Math.max(0, y - 1)];
		const b = rowCnt[y];
		const c = rowCnt[Math.min(h - 1, y + 1)];
		sm[y] = (a + b + c) / 3;
	}
	// 减去基线（白底背景/左侧白条会在每一行贡献一个恒定的白点数），
	// 剩下的增量才是「这一段比周围多出来的白字」。
	const sorted = Array.from(sm).sort((a, b) => a - b);
	const baseline = sorted[Math.floor(h * 0.15)];
	const res = new Float32Array(h);
	let maxRes = 0;
	for (let y = 0; y < h; y++) {
		const v = sm[y] - baseline;
		res[y] = v > 0 ? v : 0;
		if (res[y] > maxRes) maxRes = res[y];
	}
	const seedMin = Math.max(5, Math.min(w * 0.04, maxRes * 0.12));
	// 以「行投影的局部峰值」为种子上下扩展成行段：
	// 整片的白底/桌面不会成为种子之间的干扰段（它本身太高会被行高上限滤掉）。
	const seeds = [];
	for (let y = 1; y < h - 1; y++) {
		const v = res[y];
		if (v >= seedMin && v >= res[y - 1] && v >= res[y + 1]) {
			// 平台峰只取第一个点
			if (v === res[y - 1] && v === res[y + 1]) continue;
			seeds.push(y);
		}
	}
	seeds.sort((a, b) => res[b] - res[a]);
	const used = new Uint8Array(h);
	const bands = [];
	for (let si = 0; si < seeds.length; si++) {
		const pk = seeds[si];
		if (used[pk]) continue;
		const pv = res[pk];
		let s = pk;
		let e = pk;
		while (s > 0 && res[s - 1] >= pv * 0.3) s--;
		while (e < h - 1 && res[e + 1] >= pv * 0.3) e++;
		for (let k = s; k <= e; k++) used[k] = 1;
		const bh = e - s + 1;
		// 行高约束：太矮是噪点，太高是整片白底/背景
		if (bh < Math.max(6, h * 0.012) || bh > h * 0.14) continue;
		// 列方向：段内白点列的范围
		const cCnt = new Int32Array(w);
		for (let yy = s; yy <= e; yy++) {
			let i = ((y0 + yy) * width + x0) * 4;
			for (let x = 0; x < w; x++, i += 4) if (isWhiteAt(px, i, thr)) cCnt[x]++;
		}
		// 只取「最长的一段连续白点列」（字间空隙允许 <= 1.2 倍行高）：
		// 这样能甩掉同一行远处零散的高光/白底。
		const maxGap = Math.max(3, Math.round(bh * 1.2));
		let bestL = -1;
		let bestR = -1;
		let curL = -1;
		let curR = -1;
		let gap = 0;
		for (let x = 0; x < w; x++) {
			if (cCnt[x] > 0) {
				if (curL < 0) curL = x;
				curR = x;
				gap = 0;
			} else if (curL >= 0) {
				gap++;
				if (gap > maxGap) {
					if (bestL < 0 || curR - curL > bestR - bestL) {
						bestL = curL;
						bestR = curR;
					}
					curL = -1;
					gap = 0;
				}
			}
		}
		if (curL >= 0 && (bestL < 0 || curR - curL > bestR - bestL)) {
			bestL = curL;
			bestR = curR;
		}
		if (bestL < 0) continue;
		const lx = bestL;
		const rx = bestR;
		const bw = rx - lx + 1;
		if (bw < 8) continue;
		// 这个行段里「白点列」要够密集，排除零散高光
		let cols = 0;
		for (let x = lx; x <= rx; x++) if (cCnt[x] >= 1) cols++;
		if (cols / bw < 0.45) continue;
		bands.push({ x: x0 + lx, y: y0 + s, w: bw, h: bh });
	}
	return bands;
}

/**
 * 识别入口：给整张图的像素 + 卡片大致区域（缺省为整图），返回候选。
 * @param {Uint8ClampedArray|Uint8Array} px RGBA
 * @param {number} width
 * @param {number} height
 * @param {{x:number,y:number,w:number,h:number}} [area] 卡片所在区域；不给则整图
 * @param {{acceptScore?:number, topK?:number}} [opts]
 * @returns {{ok:boolean, reason?:string, score:number, key:string, candidates:{key:string,score:number,ens:string[]}[], box:object, tried:number}}
 */
export function recognizePass(px, width, height, area, opts) {
	const o = opts || {};
	const accept = o.acceptScore == null ? 0.3 : o.acceptScore;
	const topK = o.topK || 5;
	const rawAr = area || { x: 0, y: 0, w: width, h: height };
	// 左侧约 1/5 是印着 RHODES ISLAND / 条码的白色边条（含亚克力白边反光），整列都是白的，扫描时让开
	const skipL = o.stripSkip == null ? 0.2 : o.stripSkip;
	const ar = { x: rawAr.x + rawAr.w * skipL, y: rawAr.y, w: rawAr.w * (1 - skipL - 0.01), h: rawAr.h };
	// 白字阈值档位：近拍高对比用默认 115 就够；合照/远拍/反光小字整体偏灰，要抬高阈值才分得开字和底
	const thrs = Array.isArray(o.thresholds) && o.thresholds.length ? o.thresholds : [o.thr == null ? 115 : o.thr];
	let best = null;
	let tried = 0;
	const all = [];
	for (let ti = 0; ti < thrs.length; ti++) {
		const thr = thrs[ti];
		const bands = findTextBands(px, width, height, ar, thr);
		tried += bands.length;
		for (let i = 0; i < bands.length; i++) {
			const m = maskFromRect(px, width, height, bands[i], thr);
			if (!m) continue;
			// 名字行不可能是细长条：宽高比过小/密度过低直接跳过
			if (m.box.w / m.box.h < 1.3) continue;
			if (m.density < 0.05) continue;
			const cands = matchMask(m.bits, topK);
			const cur = { score: cands[0].score, key: cands[0].key, candidates: cands, box: m.box, density: m.density, thr };
			all.push(cur);
			if (!best || cur.score < best.score) best = cur;
		}
	}
	all.sort((a, b) => a.score - b.score);
	if (!best) return { ok: false, reason: "no-text-line", score: 1, key: "", candidates: [], box: null, tried };
	const out = {
		ok: best.score <= accept,
		score: best.score,
		key: best.key,
		candidates: best.candidates,
		box: best.box,
		tried,
		thr: best.thr,
		all: all.slice(0, 6),
	};
	if (!out.ok) out.reason = "below-accept";
	return out;
}

// ---------------------------------------------------------------------------
// 精一（纯色块）/ 精二（彩窗/整幅立绘）初判
// ---------------------------------------------------------------------------

function rgb2hsv(r, g, b) {
	const mx = Math.max(r, g, b);
	const mn = Math.min(r, g, b);
	const d = mx - mn;
	let h = 0;
	if (d > 0) {
		if (mx === r) h = ((g - b) / d) % 6;
		else if (mx === g) h = (b - r) / d + 2;
		else h = (r - g) / d + 4;
		h *= 60;
		if (h < 0) h += 360;
	}
	const s = mx === 0 ? 0 : d / mx;
	return [h, s, mx / 255];
}

/**
 * 精一 / 精二初判（用实拍校准过的特征；阈值样本有限，仍需更多样张复核）：
 *   为什么原来的「色相集中度」不行：精二的彩窗是整片青/蓝发光，色相也很集中（实测 topShare 0.85，
 *   比精一还高），单看色相会把精二误判成精一（凯尔希精二实拍踩过）。
 *   改看两件对分辨率不敏感的事（都在卡片下半区 60%~96% 内统计）：
 *     1) colored: 高饱和像素占该区域的比例 —— 精一下半是大块纯色（幽灵鲨实测 0.62），
 *        精二彩窗整体偏暗/发白，饱和像素只占三成（凯尔希 0.33）；
 *     2) meanS: 高饱和像素的平均饱和度 —— 纯色块更「实」（0.61 vs 0.34）。
 *   实测（600/900/1300 三种高度）这两个指标几乎不随分辨率变；flatShare（局部亮度平坦度）会随
 *   分辨率漂移，只作参考不参与判定。判定：colored >= 0.45 且 meanS >= 0.45 → 精一，否则精二。
 *   目前只校准了 1 张精一 + 1 张精二，阈值可能还要用更多样张收紧；结果只作初判，界面始终可改选。
 * @param {Uint8ClampedArray|Uint8Array} px RGBA
 * @param {number} width
 * @param {number} height
 * @param {{x:number,y:number,w:number,h:number}} card 卡片包围盒（整图像素坐标）
 * @returns {{elite:1|2, colored:number, flatShare:number, meanS:number, meanGrad:number, topHueShare:number, spread:number, metrics:object}}
 */
export const ELITE_THRESHOLDS = { colored: 0.45, meanS: 0.45 };

export function estimateElite(px, width, height, card) {
	// 取下半块（卡片高度 60% ~ 96%，左右各让开 12% / 4%）
	const rx0 = card.x + card.w * 0.12;
	const rx1 = card.x + card.w * 0.96;
	const ry0 = card.y + card.h * 0.6;
	const ry1 = card.y + card.h * 0.96;
	const x0 = Math.max(0, Math.round(rx0));
	const x1 = Math.min(width, Math.round(rx1));
	const y0 = Math.max(0, Math.round(ry0));
	const y1 = Math.min(height, Math.round(ry1));
	const bins = new Float64Array(12);
	let colored = 0;
	let total = 0;
	let sumS = 0;
	let flat = 0;
	let gradSum = 0;
	const step = Math.max(1, Math.round((x1 - x0) / 80));
	const lumAt = (i) => (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114);
	for (let y = y0; y < y1; y += step) {
		for (let x = x0; x < x1; x += step) {
			total++;
			const i = (y * width + x) * 4;
			const hsv = rgb2hsv(px[i], px[i + 1], px[i + 2]);
			// 只统计有彩度、不太暗也不太白（文字/描边/高光不参与）
			if (hsv[1] < 0.18 || hsv[2] < 0.12 || hsv[2] > 0.96) continue;
			colored++;
			sumS += hsv[1];
			bins[Math.floor(hsv[0] / 30) % 12] += hsv[1];
			// 局部平坦度：和右/下相邻像素的亮度差（固定 1px 距离，避免随分辨率漂移）
			const nx = Math.min(x1 - 1, x + 1);
			const ny = Math.min(y1 - 1, y + 1);
			const l0 = lumAt(i);
			const lx = lumAt((y * width + nx) * 4);
			const ly = lumAt((ny * width + x) * 4);
			const gm = (Math.abs(lx - l0) + Math.abs(ly - l0)) / 255;
			gradSum += gm;
			if (gm < 0.04) flat++;
		}
	}
	let sum = 0;
	let maxBin = 0;
	for (let k = 0; k < 12; k++) {
		sum += bins[k];
		if (bins[k] > maxBin) maxBin = bins[k];
	}
	const topShare = sum ? maxBin / sum : 1;
	let eff = 0;
	for (let k = 0; k < 12; k++) if (bins[k] >= sum * 0.08) eff++;
	const spread = (1 - topShare) * (0.5 + 0.1 * Math.min(4, Math.max(0, eff - 1)));
	if (!colored || !total) {
		return { elite: 1, colored: 0, flatShare: 0, meanS: 0, meanGrad: 0, topHueShare: 1, spread: 0, metrics: { total, colored: 0 } };
	}
	const colFrac = colored / total;
	const meanS = sumS / colored;
	const flatShare = flat / colored;
	const meanGrad = gradSum / colored;
	const T = ELITE_THRESHOLDS;
	const isElite1 = colFrac >= T.colored && meanS >= T.meanS;
	return {
		elite: isElite1 ? 1 : 2,
		colored: colFrac,
		flatShare,
		meanS,
		meanGrad,
		topHueShare: topShare,
		spread,
		metrics: { eff, colored, total, flat, bins: Array.from(bins) },
	};
}
