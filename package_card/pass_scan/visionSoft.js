// package_card/pass_scan/visionSoft.js —— 通行证英文名「灰度模板相关」识别引擎（纯 JS，不依赖 DOM/uni）
//
// 为什么另起一套（旧 vision.js 的 96x16 二值汉明在合照小字上基本全错）：
//   · 二值化会把反光/模糊/细笔画直接抹掉，合照里名字只有 15~22px 高，汉明距离对 1px 错位极敏感；
//   · 灰度模板 + 归一化互相关（NCC）对缩放/字重/糊边更稳：实测用户 11 卡合照裁片
//     旧引擎 top1 2/11，本引擎（紧框+扩边 12% 两个视图合并）10/11；
//   · 模板覆盖 442 个印刷名 × 4 套粗体字 + 7 个去变音符备用模板，
//     数据在 nameTpl.js（64x12、8 级灰度、3bit 打包 base64）。
//
// 流程：
//   像素 RGBA → (mn, 彩度) 两个通道 → 5 个白度阈值找「白色文字行带」→ 行带内按列墨迹切词段、
//   拼相邻词段（长名 SANKTA MIKSAPARATO / 带副标题）→ 收紧列/行得到候选文字框 →
//   每个框按白字权重做 64x12 面积均值灰度 → 16x4 粗筛 top12 → 64x12 精算取每名字最高分。
//   旋转：横排认不出（最高分 < 0.42）时再试 90°/270°/180°，竖排卡/横拍卡都能救回来。
//   小角度倾斜（±16°）：横排最高分 < 0.68 时按白点行投影估角、转正后再跑一遍（deskew）；
//   整图投影被条码/边框带偏估错角度时（盒照挂件斜放），四个方向都没把握再补扫 ±5~14° 斜角。
//   列间隙容差跟行高走（大字 4~8px 字距不会被切碎），重叠行带额外并出整行候选，
//   行带上下按「墨迹够密」补齐（横笔画少的行带被截短），左右紧邻还有白点的碎片框
//   （副标题/行内切块）直接丢弃；短名框若被同一行长框包住且是长名前缀（KAL'TSIT /
//   KAL'TSIT·ESPERANTA）则压低到长框之下。
//   模板 4 套粗体（Bahnschrift / Franklin Gothic / Segoe UI Black / PingFang Heavy）+
//   7 个去变音符备用模板（西里尔短音符在色块上丢失时用）。
//
// 返回的只是候选：页面展示前几名让用户确认，不直接当作事实写入。

import { TPL_META, TPL_KEYS, TPL_ASP, TPL_ALT_KEYS, TPL_ALT_OF, TPL_ALT_ASP, TPL_B64 } from "./nameTpl.js";
import { NAME_MAP } from "./nameAtlas.js";

const GW = 64;
const GH = 12;
const NPIX = GW * GH; // 768
const NF = (TPL_META && TPL_META.fonts) || 4;
const CGW = 16;
const CGH = 3;
const NCPIX = CGW * CGH; // 48
const AR_LO = 0.52; // 观测框宽高比 / 模板自然宽高比 的允许范围
const AR_HI = 2.05;
const COARSE_K = 12;
const THRS = [150, 170, 190, 215, 230];
const CONF_MIN = 0.46; // 自动勾选/标「识别」的最低相关分
const ROT_RETRY_BELOW = 0.42; // 横排最高分低于它就再试旋转
const DESKEW_BELOW = 0.68; // 横排最高分低于它就试小角度倾斜矫正（±16°）
const SKEW_LIMIT = 16;

const B64C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** 兼容各端的 base64 解码（小程序没有 atob） */
function b64decode(s) {
	const out = new Uint8Array((s.length * 3) >> 2);
	let o = 0;
	let buf = 0;
	let bits = 0;
	for (let i = 0; i < s.length; i++) {
		const c = s.charCodeAt(i);
		if (c === 61) break; // '='
		const v = B64C.indexOf(s.charAt(i));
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

let _T = null;
/** 模板解码 + 归一化成 int8（懒执行一次） */
function getTemplates() {
	if (_T) return _T;
	const NK0 = TPL_KEYS.length;
	const ALT_KEYS = TPL_ALT_KEYS || [];
	const ALT_OF = TPL_ALT_OF || [];
	const NA = ALT_KEYS.length;
	const NK = NK0 + NA;
	const bytes = b64decode(TPL_B64);
	const fine = new Int8Array(NK * NF * NPIX);
	const coarse = new Int8Array(NK * NF * NCPIX);
	let bp = 0;
	let acc = 0;
	let nb = 0;
	const next3 = () => {
		if (nb < 3) {
			acc = (acc << 8) | (bp < bytes.length ? bytes[bp++] : 0);
			nb += 8;
		}
		nb -= 3;
		const v = (acc >>> nb) & 7;
		acc &= (1 << nb) - 1;
		return v;
	};
	const buf = new Float32Array(NPIX);
	const cbuf = new Float32Array(NCPIX);
	const inv7 = 1 / 7;
	for (let f = 0; f < NF; f++) {
		for (let k = 0; k < NK; k++) {
			let sum = 0;
			for (let i = 0; i < NPIX; i++) {
				const q = next3() * inv7;
				buf[i] = q;
				sum += q;
			}
			const mean = sum / NPIX;
			let ss = 0;
			for (let i = 0; i < NPIX; i++) {
				const z = buf[i] - mean;
				buf[i] = z;
				ss += z * z;
			}
			const invn = ss > 1e-9 ? 1 / Math.sqrt(ss) : 0;
			const off = (f * NK + k) * NPIX;
			for (let i = 0; i < NPIX; i++) {
				const z = buf[i] * invn;
				buf[i] = z;
				let iv = Math.round(z * 127);
				if (iv > 127) iv = 127;
				else if (iv < -127) iv = -127;
				fine[off + i] = iv;
			}
			// 粗模板：4x4 块平均 → 3x16=48 维，再零均值单位化
			let cs = 0;
			for (let cy = 0; cy < CGH; cy++) {
				for (let cx = 0; cx < CGW; cx++) {
					let a = 0;
					for (let dy = 0; dy < 4; dy++) {
						const row = (cy * 4 + dy) * GW + cx * 4;
						a += buf[row] + buf[row + 1] + buf[row + 2] + buf[row + 3];
					}
					a /= 16;
					cbuf[cy * CGW + cx] = a;
					cs += a;
				}
			}
			const cm = cs / NCPIX;
			let css = 0;
			for (let i = 0; i < NCPIX; i++) {
				const z = cbuf[i] - cm;
				cbuf[i] = z;
				css += z * z;
			}
			const cinv = css > 1e-9 ? 1 / Math.sqrt(css) : 0;
			const coff = (f * NK + k) * NCPIX;
			for (let i = 0; i < NCPIX; i++) {
				let iv = Math.round(cbuf[i] * cinv * 127);
				if (iv > 127) iv = 127;
				else if (iv < -127) iv = -127;
				coarse[coff + i] = iv;
			}
		}
	}
	// 按自然宽高比排序的索引表（匹配时二分出允许范围）；主模板 + 去变音符备用模板一起排
	const aspAll = new Float32Array(NK);
	for (let i = 0; i < NK0; i++) aspAll[i] = TPL_ASP[i];
	for (let i = 0; i < NA; i++) aspAll[NK0 + i] = (TPL_ALT_ASP && TPL_ALT_ASP[i]) || TPL_ASP[ALT_OF[i] || 0];
	const keyOf = new Array(NK);
	for (let i = 0; i < NK0; i++) keyOf[i] = TPL_KEYS[i];
	for (let i = 0; i < NA; i++) keyOf[NK0 + i] = TPL_KEYS[ALT_OF[i]];
	const ord = new Array(NK);
	for (let i = 0; i < NK; i++) ord[i] = i;
	ord.sort((a, b) => aspAll[a] - aspAll[b]);
	const aspSorted = new Float32Array(NK);
	for (let i = 0; i < NK; i++) aspSorted[i] = aspAll[ord[i]];
	_T = { fine, coarse, ord, aspSorted, NK, keyOf };
	return _T;
}

export function softInfo() {
	return { keys: TPL_KEYS.length, fonts: NF, grid: [GW, GH], coarse: COARSE_K, confMin: CONF_MIN };
}

// ---------------------------------------------------------------------------
// 像素准备：每像素只留「最小通道 mn」与「彩度 df = max-min」
// ---------------------------------------------------------------------------
function prepPixels(px, w, h) {
	const n = w * h;
	const mn = new Uint8Array(n);
	const df = new Uint8Array(n);
	for (let i = 0, j = 0; i < n; i++, j += 4) {
		const r = px[j];
		const g = px[j + 1];
		const b = px[j + 2];
		let lo, hi;
		if (r < g) {
			lo = r < b ? r : b;
			hi = r > b ? r : b;
		} else {
			lo = g < b ? g : b;
			hi = g > b ? g : b;
		}
		mn[i] = lo;
		df[i] = hi - lo;
	}
	return { mn, df, W: w, H: h };
}

function subView(v, sx, sy, sw, sh) {
	const mn = new Uint8Array(sw * sh);
	const df = new Uint8Array(sw * sh);
	for (let y = 0; y < sh; y++) {
		const src = (sy + y) * v.W + sx;
		mn.set(v.mn.subarray(src, src + sw), y * sw);
		df.set(v.df.subarray(src, src + sw), y * sw);
	}
	return { mn, df, W: sw, H: sh };
}

/** k: 1=顺时针 90°，2=180°，3=逆时针 90° */
function rotView(v, k) {
	const W = v.W;
	const H = v.H;
	const n = W * H;
	const mn = new Uint8Array(n);
	const df = new Uint8Array(n);
	if (k === 2) {
		for (let i = 0; i < n; i++) {
			mn[i] = v.mn[n - 1 - i];
			df[i] = v.df[n - 1 - i];
		}
		return { mn, df, W, H };
	}
	const nW = H;
	for (let y = 0; y < H; y++) {
		for (let x = 0; x < W; x++) {
			let dx, dy;
			if (k === 1) {
				dx = H - 1 - y;
				dy = x;
			} else {
				dx = y;
				dy = W - 1 - x;
			}
			const s = y * W + x;
			const d = dy * nW + dx;
			mn[d] = v.mn[s];
			df[d] = v.df[s];
		}
	}
	return { mn, df, W: nW, H: W };
}

// ---------------------------------------------------------------------------
// 候选文字框（移植自 Python 原型 gen_candidates_v4）
// ---------------------------------------------------------------------------
function runsOf(flags, len, maxgap) {
	const out = [];
	let st = -1;
	let pr = -1;
	for (let i = 0; i < len; i++) {
		if (!flags[i]) continue;
		if (st < 0) {
			st = i;
			pr = i;
		} else if (i - pr - 1 > maxgap) {
			out.push(st, pr);
			st = i;
			pr = i;
		} else {
			pr = i;
		}
	}
	if (st >= 0) out.push(st, pr);
	return out;
}

function bandsFromRows(mask, W, H) {
	const rc = new Int32Array(H);
	for (let y = 0; y < H; y++) {
		let c = 0;
		const base = y * W;
		for (let x = 0; x < W; x++) c += mask[base + x];
		rc[y] = c;
	}
	const sm = new Float32Array(H);
	for (let y = 0; y < H; y++) {
		if (y === 0 || y === H - 1) sm[y] = rc[y];
		else sm[y] = (rc[y - 1] + rc[y] + rc[y + 1]) / 3;
	}
	const sorted = Float32Array.from(sm).sort();
	const base = sorted[Math.floor(H * 0.15)];
	const res = new Float32Array(H);
	let maxRes = 0;
	for (let y = 0; y < H; y++) {
		const r = sm[y] - base;
		res[y] = r > 0 ? r : 0;
		if (res[y] > maxRes) maxRes = res[y];
	}
	if (!(maxRes > 0)) return [];
	const seedMin = Math.max(5, Math.min(W * 0.04, maxRes * 0.12));
	const seeds = [];
	for (let y = 1; y < H - 1; y++) {
		if (res[y] >= seedMin && res[y] >= res[y - 1] && res[y] >= res[y + 1] && !(res[y] === res[y - 1] && res[y] === res[y + 1])) {
			seeds.push(y);
		}
	}
	seeds.sort((p, q) => res[q] - res[p]);
	const used = new Uint8Array(H);
	const out = [];
	for (let si = 0; si < seeds.length; si++) {
		const pk = seeds[si];
		if (used[pk]) continue;
		const pv = res[pk];
		let s0 = pk;
		let e0 = pk;
		while (s0 > 0 && res[s0 - 1] >= pv * 0.3) s0--;
		while (e0 < H - 1 && res[e0 + 1] >= pv * 0.3) e0++;
		for (let y = s0; y <= e0; y++) used[y] = 1;
		const bh = e0 - s0 + 1;
		if (bh < Math.max(6, H * 0.012) || bh > H * 0.14) continue;
		out.push({ x0: 0, y0: s0, w: W, bh });
	}
	const uniq = [];
	for (let i = 0; i < out.length; i++) {
		const b = out[i];
		let dup = false;
		for (let j = 0; j < uniq.length; j++) {
			const u = uniq[j];
			if (Math.abs(u.x0 - b.x0) < 6 && Math.abs(u.y0 - b.y0) < 4 && Math.abs(u.bh - b.bh) < 4) {
				dup = true;
				break;
			}
		}
		if (!dup) uniq.push(b);
	}
	return uniq;
}

function genCandidates(v) {
	const mn = v.mn;
	const df = v.df;
	const W = v.W;
	const H = v.H;
	const mask = new Uint8Array(W * H);
	const boxMap = new Map();
	const colAny = new Uint8Array(W);
	for (let ti = 0; ti < THRS.length; ti++) {
		const thr = THRS[ti];
		for (let i = 0; i < W * H; i++) mask[i] = mn[i] >= thr && df[i] <= 80 ? 1 : 0;
		const bands = bandsFromRows(mask, W, H);
		// 大字（Next 渲染 30px 字号）笔画墨迹的行投影起伏大，bandsFromRows 的 0.3*peak 阈值
		// 会把一个字行切成几段重叠子带（SESA 被切成 792/818/835 三段，每段都是残字）。
		// 额外并出「跨多段的整行带」补进候选（原带保留——照片里名字行与副标题行挨得近，
		// 不能用合并结果覆盖原带，否则会把两行并成一块、合照回归 10/11 → 4/11）。
		if (bands.length > 1) {
			const sortedB = bands.slice().sort((a, c) => a.y0 - c.y0);
			let cur = null;
			const addExtra = () => {
				if (cur && cur.n >= 2) bands.push({ x0: cur.x0, y0: cur.y0, w: cur.w, bh: cur.bh });
			};
			for (let bi = 0; bi < sortedB.length; bi++) {
				const b = sortedB[bi];
				if (cur && b.y0 <= cur.y0 + cur.bh + 4) {
					const e = Math.max(cur.y0 + cur.bh, b.y0 + b.bh);
					cur.bh = e - cur.y0;
					cur.n++;
				} else {
					addExtra();
					cur = { x0: b.x0, y0: b.y0, w: b.w, bh: b.bh, n: 1 };
				}
			}
			addExtra();
		}
		for (let bi = 0; bi < bands.length; bi++) {
			const by = bands[bi].y0;
			const bh = bands[bi].bh;
			if (bh < 6) continue;
			// 列投影：带内每一列是否有白点
			for (let x = 0; x < W; x++) {
				let any = 0;
				for (let y = by; y < by + bh; y++) {
					if (mask[y * W + x]) {
						any = 1;
						break;
					}
				}
				colAny[x] = any;
			}
			// 列间隙容差跟行高走：小字（15~22px）字距只有 1~2px，固定 2 够用；
			// 大图/Next 渲染的大字（行高 40~60px）字间空隙有 4~8px，固定 2 会把每个字切成一段，
			// 合并上限 4 段拼不回整名（LUO XIAOHEI 被切成 8 段 → 认成 LUNACUB / ASH）。
			const cruns = runsOf(colAny, W, Math.max(2, Math.round(bh * 0.14)));
			const nc = cruns.length >> 1;
			if (!nc) continue;
			// 候选 x 区间：单段 + 相邻合并（gap<=1.1*bh，最多 4 段）
			const xrL = [];
			const xrR = [];
			const seen = new Set();
			const pushRange = (l, r) => {
				const key = l * 100000 + r;
				if (seen.has(key)) return;
				seen.add(key);
				xrL.push(l);
				xrR.push(r);
			};
			for (let i = 0; i < nc; i++) {
				const l = cruns[2 * i];
				const r = cruns[2 * i + 1];
				if (r - l + 1 >= 8) pushRange(l, r);
				const jmax = Math.min(nc, i + 12);
				for (let j = i + 1; j < jmax; j++) {
					const gap = cruns[2 * j] - cruns[2 * j - 1] - 1;
					if (gap > bh * 1.1) break;
					const r2 = cruns[2 * j + 1];
					if (r2 - l + 1 > bh * 22) break;
					pushRange(l, r2);
				}
			}
			const rowCnt = new Int32Array(bh);
			const rowFlags = new Uint8Array(bh);
			for (let ri = 0; ri < xrL.length; ri++) {
				const l = xrL[ri];
				const r = xrR[ri];
				const rw = r - l + 1;
				if (rw < Math.max(12, bh * 1.2)) continue;
				for (let yy = 0; yy < bh; yy++) {
					let c = 0;
					const base = (by + yy) * W + l;
					for (let x = 0; x < rw; x++) c += mask[base + x];
					rowCnt[yy] = c;
					rowFlags[yy] = c > 0 ? 1 : 0;
				}
				const rr = runsOf(rowFlags, bh, 1);
				if (!rr.length) continue;
				// 连续行段（≥8 行），按墨迹从多到少取前 2 段
				const cands = [];
				for (let i = 0; i < rr.length; i += 2) {
					const s = rr[i];
					const e = rr[i + 1];
					if (e - s + 1 >= 8) {
						let ink = 0;
						for (let yy = s; yy <= e; yy++) ink += rowCnt[yy];
						cands.push({ s, e, ink });
					}
				}
				if (!cands.length) cands.push({ s: rr[0], e: rr[rr.length - 1], ink: 1 });
				cands.sort((a, b) => b.ink - a.ink);
				const take = Math.min(2, cands.length);
				for (let ci = 0; ci < take; ci++) {
					const rs = cands[ci].s;
					const re = cands[ci].e;
					const rh = re - rs + 1;
					if (rh < 10 || rh > H * 0.1 || rh < H * 0.02) continue;
					// 列收紧
					let cl = -1;
					let cr2 = -1;
					for (let x = 0; x < rw; x++) {
						let any = 0;
						for (let yy = rs; yy <= re; yy++) {
							if (mask[(by + yy) * W + l + x]) {
								any = 1;
								break;
							}
						}
						if (any) {
							if (cl < 0) cl = x;
							cr2 = x;
						}
					}
					if (cl < 0) continue;
					const fw = cr2 - cl + 1;
					if (fw < 12 || fw / rh < 1.0 || fw / rh > 18) continue;
					let cnt = 0;
					for (let yy = rs; yy <= re; yy++) {
						const base = (by + yy) * W + l + cl;
						for (let x = 0; x < fw; x++) cnt += mask[base + x];
					}
					const dens = cnt / (fw * rh);
					if (dens < 0.1 || dens > 0.75) continue;
					const bx = l + cl;
					let byy = by + rs;
					let rh2 = rh;
					// 行投影阈值会把「横笔画少、竖笔画多」的行带上下截短：LEE 中间行只有 3 根竖笔，
					// 残差跌到峰值的 30% 以下，框只拿到上半截（45px / 实际 68px），整行模板怎么都匹配不上。
					// 沿框的列范围上下逐行补白点，遇到整行空白（或触顶/超限）即停。
					// 补齐行必须「够密」：占本框最密一行的 15% 以上、且不少于框宽的 5%。
					// 只判「有没有白点」会被名字上方淡背景/贴纸的零星白点骗走——合照 r2c3 里
					// 名字上方 20 行每行只有 6~9 个白点（框宽 145 的 4%），17px 的框被撑成 39px 直接报废。
					const maxRh = Math.max(12, Math.round(H * 0.1));
					const rowInkAt = (yy) => {
						let c = 0;
						const base0 = yy * W + bx;
						for (let x = 0; x < fw; x++) c += mask[base0 + x];
						return c;
					};
					let maxInk = 0;
					for (let yy = 0; yy < rh2; yy++) {
						const c0 = rowInkAt(byy + yy);
						if (c0 > maxInk) maxInk = c0;
					}
					const extNeed = Math.max(2, Math.round(maxInk * 0.15), Math.round(fw * 0.05));
					while (rh2 < maxRh) {
						const top = byy - 1;
						if (top < 0) break;
						if (rowInkAt(top) < extNeed) break;
						byy = top;
						rh2++;
					}
					while (rh2 < maxRh) {
						const bot = byy + rh2;
						if (bot >= H) break;
						if (rowInkAt(bot) < extNeed) break;
						rh2++;
					}
					const rhF = rh2;
					// 扩完复核宽高比：截短高度时算的 fw/rh 偏大，不能拿旧值放行
					if (fw / rhF < 0.9 || fw / rhF > 20) continue;
					const key = bx + "," + byy + "," + fw + "," + rhF;
					let o = boxMap.get(key);
					if (!o) {
						// 左右紧邻 4px 内还有同一行高的白点 → 这个框是从一行字里切出来的碎片
						// （最常见：副标题小字行 The Corrupting Heart 被切成 JU/LIN/CH'EN 等 2~4 字母片段，
						//  短名模板在这些碎片上也能拿 0.53~0.60，把主名 EYJAFJALLA 0.53 压成第二名）
						// 跳过紧贴框边的 1px（列收紧后抗锯齿边缘常漏 1 列在框外，会把整框误判成碎片），
						// 且要求邻接白点达到一定数量才算「同一行还被切掉的字」。
						// 邻接窗口别开太大：0.35×行高时合照里紧挨名字的副标题/残字会把整名框也判成碎片
						// （r1c5 ARCHETTO、r2c4 EXECUTOR 掉分）。0.22 是实拍验证过的值。
						let cut = 0;
						let adj = 0;
						const near = Math.max(4, Math.round(rhF * 0.22));
						const cutNeed = Math.max(2, Math.round(rhF * 0.05));
						for (let xx = Math.max(0, bx - near); xx <= bx - 2 && !cut; xx++) {
							for (let yy = byy; yy < byy + rhF; yy++) {
								if (mask[yy * W + xx] && ++adj >= cutNeed) { cut = 1; break; }
							}
						}
						if (!cut) {
							adj = 0;
							for (let xx = bx + fw + 1; xx < Math.min(W, bx + fw + near) && !cut; xx++) {
								for (let yy = byy; yy < byy + rhF; yy++) {
									if (mask[yy * W + xx] && ++adj >= cutNeed) { cut = 1; break; }
								}
							}
						}
						o = { x: bx, y: byy, w: fw, h: rhF, has100: 0, has120: 0, cut };
						boxMap.set(key, o);
					}
					if (thr <= 190) o.has100 = 1;
					else o.has120 = 1;
				}
			}
		}
	}
	return boxMap;
}

// ---------------------------------------------------------------------------
// 观测特征：框内按白字权重取灰度 → 面积均值缩到 64x12 → 4bit 量化 → 零均值单位化
// ---------------------------------------------------------------------------
function obsNorm(v, b, t0) {
	const mn = v.mn;
	const df = v.df;
	const W = v.W;
	const w = b.w;
	const h = b.h;
	const x0 = b.x;
	const y0 = b.y;
	const invT = 1 / (235 - t0);
	const img = new Float32Array(w * h);
	for (let y = 0; y < h; y++) {
		const base = (y0 + y) * W + x0;
		const ro = y * w;
		for (let x = 0; x < w; x++) {
			let a = (mn[base + x] - t0) * invT;
			if (a < 0) a = 0;
			else if (a > 1) a = 1;
			let sat = 1 - df[base + x] / 80;
			if (sat < 0) sat = 0;
			img[ro + x] = Math.trunc(a * sat * 255);
		}
	}
	// 垂直：h → 12，水平：w → 64。复刻 Pillow BOX 的规则：源像素中心落在窗口内的等权平均，
	// 两遍逐遍取整到 8bit（不是面积加权——和模板的生成端必须用同一套规则，否则特征有系统偏差）。
	const mid = new Float32Array(GH * w);
	const sy = h / GH;
	const fsY = sy > 1 ? sy : 1;
	for (let gy = 0; gy < GH; gy++) {
		const center = (gy + 0.5) * sy;
		let i0 = Math.floor(center - 0.5 * fsY);
		let i1 = Math.ceil(center + 0.5 * fsY);
		if (i0 < 0) i0 = 0;
		if (i1 > h) i1 = h;
		const idx = [];
		for (let i = i0; i < i1; i++) {
			const bx = (i + 0.5 - center) / fsY;
			if (bx >= -0.5 && bx < 0.5) idx.push(i);
		}
		if (!idx.length) {
			let k = Math.floor(center);
			if (k < 0) k = 0;
			if (k > h - 1) k = h - 1;
			idx.push(k);
		}
		const cnt = idx.length;
		for (let x = 0; x < w; x++) {
			let s = 0;
			for (let q = 0; q < cnt; q++) s += img[idx[q] * w + x];
			mid[gy * w + x] = Math.floor(s / cnt + 0.5);
		}
	}
	const q = new Uint8Array(NPIX);
	const sx = w / GW;
	const fsX = sx > 1 ? sx : 1;
	let sum = 0;
	for (let gx = 0; gx < GW; gx++) {
		const center = (gx + 0.5) * sx;
		let i0 = Math.floor(center - 0.5 * fsX);
		let i1 = Math.ceil(center + 0.5 * fsX);
		if (i0 < 0) i0 = 0;
		if (i1 > w) i1 = w;
		const idx = [];
		for (let i = i0; i < i1; i++) {
			const bx = (i + 0.5 - center) / fsX;
			if (bx >= -0.5 && bx < 0.5) idx.push(i);
		}
		if (!idx.length) {
			let k = Math.floor(center);
			if (k < 0) k = 0;
			if (k > w - 1) k = w - 1;
			idx.push(k);
		}
		const cnt = idx.length;
		for (let gy = 0; gy < GH; gy++) {
			let s = 0;
			const rowBase = gy * w;
			for (let q = 0; q < cnt; q++) s += mid[rowBase + idx[q]];
			let u8 = Math.floor(s / cnt + 0.5);
			if (u8 > 255) u8 = 255;
			const qq = Math.round((u8 / 255) * 15);
			q[gy * GW + gx] = qq;
			sum += qq;
		}
	}
	const obs = new Float32Array(NPIX);
	const mean = sum / NPIX;
	let ss = 0;
	for (let i = 0; i < NPIX; i++) {
		const z = q[i] - mean;
		obs[i] = z;
		ss += z * z;
	}
	const invn = ss > 1e-9 ? 1 / Math.sqrt(ss) : 0;
	for (let i = 0; i < NPIX; i++) obs[i] *= invn;
	return obs;
}

function coarseObs(obs) {
	const c = new Float32Array(NCPIX);
	let sum = 0;
	for (let cy = 0; cy < CGH; cy++) {
		for (let cx = 0; cx < CGW; cx++) {
			let a = 0;
			for (let dy = 0; dy < 4; dy++) {
				const row = (cy * 4 + dy) * GW + cx * 4;
				a += obs[row] + obs[row + 1] + obs[row + 2] + obs[row + 3];
			}
			a /= 16;
			c[cy * CGW + cx] = a;
			sum += a;
		}
	}
	const mean = sum / NCPIX;
	let ss = 0;
	for (let i = 0; i < NCPIX; i++) {
		const z = c[i] - mean;
		c[i] = z;
		ss += z * z;
	}
	const inv = ss > 1e-9 ? 1 / Math.sqrt(ss) : 0;
	for (let i = 0; i < NCPIX; i++) c[i] *= inv;
	return c;
}

// ---------------------------------------------------------------------------
// 匹配：粗筛 topK → 精算 → 并入 agg（Map: keyIdx → 最佳结果）
// ---------------------------------------------------------------------------
const _topSc = new Float32Array(COARSE_K);
const _topK = new Int32Array(COARSE_K);

function lowerBound(arr, n, val) {
	let lo = 0;
	let hi = n;
	while (lo < hi) {
		const m = (lo + hi) >> 1;
		if (arr[m] < val) lo = m + 1;
		else hi = m;
	}
	return lo;
}

function upperBound(arr, n, val) {
	let lo = 0;
	let hi = n;
	while (lo < hi) {
		const m = (lo + hi) >> 1;
		if (arr[m] <= val) lo = m + 1;
		else hi = m;
	}
	return lo;
}

function matchObs(T, obs, cobs, ar, meta, agg) {
	const NK = T.NK;
	const lo = ar / AR_HI;
	const hi = ar / AR_LO;
	const i0 = lowerBound(T.aspSorted, NK, lo);
	const i1 = upperBound(T.aspSorted, NK, hi);
	if (i1 <= i0) return;
	const fine = T.fine;
	const coarse = T.coarse;
	const ord = T.ord;
	const topSc = _topSc;
	const topK = _topK;
	let n = 0;
	for (let j = i0; j < i1; j++) {
		const k = ord[j];
		let best = -1e9;
		const b0 = k * NCPIX;
		for (let f = 0; f < NF; f++) {
			const off = f * NK * NCPIX + b0;
			let s = 0;
			for (let i = 0; i < NCPIX; i++) s += cobs[i] * coarse[off + i];
			if (s > best) best = s;
		}
		if (n < COARSE_K) {
			let pos = n++;
			while (pos > 0 && topSc[pos - 1] < best) {
				topSc[pos] = topSc[pos - 1];
				topK[pos] = topK[pos - 1];
				pos--;
			}
			topSc[pos] = best;
			topK[pos] = k;
		} else if (best > topSc[COARSE_K - 1]) {
			let pos = COARSE_K - 1;
			while (pos > 0 && topSc[pos - 1] < best) {
				topSc[pos] = topSc[pos - 1];
				topK[pos] = topK[pos - 1];
				pos--;
			}
			topSc[pos] = best;
			topK[pos] = k;
		}
	}
	for (let q = 0; q < n; q++) {
		const k = topK[q];
		let best = -1e9;
		let bf = 0;
		const b0 = k * NPIX;
		for (let f = 0; f < NF; f++) {
			const off = f * NK * NPIX + b0;
			let s = 0;
			for (let i = 0; i < NPIX; i++) s += obs[i] * fine[off + i];
			if (s > best) {
				best = s;
				bf = f;
			}
		}
		const sc = (best / 127) * (meta.pen || 1);
		const cur = agg.get(k);
		if (!cur || sc > cur.score) {
			agg.set(k, { ki: k, key: T.keyOf[k], score: sc, font: bf, box: meta.box, thr: meta.thr, rot: meta.rot, variant: meta.variant });
		}
	}
}

// 扩边视图里，框中心落在紧框以外的候选（多半是邻卡/边缘残留的碎片）打 0.85 折
const OUTSIDE_PEN = 0.85;

function runView(T, v, agg, rot, variant) {
	const boxMap = genCandidates(v);
	const cl = v.clamp;
	boxMap.forEach((b) => {
		if (b.cut) return;
		const ar = b.w / b.h;
		let pen = 1;
		if (cl) {
			const cx = b.x + b.w / 2;
			const cy = b.y + b.h / 2;
			if (cx < cl.x || cx > cl.x + cl.w || cy < cl.y || cy > cl.y + cl.h) pen = OUTSIDE_PEN;
		}
		if (b.has100) {
			const obs = obsNorm(v, b, 100);
			matchObs(T, obs, coarseObs(obs), ar, { box: b, thr: 190, rot, variant, pen }, agg);
		}
		if (b.has120) {
			const obs = obsNorm(v, b, 120);
			matchObs(T, obs, coarseObs(obs), ar, { box: b, thr: 215, rot, variant, pen }, agg);
		}
	});
}

/** 测试用：导出某个框的观测特征（与 Python 原型逐项对齐时用） */
export function debugObserve(px, w, h, box, thr) {
	const v = prepPixels(px, w, h);
	const obs = obsNorm(v, box, thr <= 190 ? 100 : 120);
	return Array.from(obs);
}

export function debugCandidates(px, w, h) {
	const v = prepPixels(px, w, h);
	const m = genCandidates(v);
	const out = [];
	m.forEach((b) => out.push({ x: b.x, y: b.y, w: b.w, h: b.h, has100: b.has100, has120: b.has120 }));
	return out;
}

// ---------------------------------------------------------------------------
// 小角度倾斜矫正（照片里卡面歪 5~15° 时，名字行带和列投影全歪，候选框切不准，
// 实测 Next 渲染卡只要歪 5° 识别率就从 27/27 掉到 17/27）
// 估角：白像素行投影直方图的能量和 Σc² 最大（文字水平时行最集中）
// 矫正：双线性旋转 mn/df 通道（不回采样 RGBA，省一半工）
// ---------------------------------------------------------------------------
const SKEW_TANS = [];
for (let d = -SKEW_LIMIT; d <= SKEW_LIMIT; d++) SKEW_TANS.push(Math.tan((d * Math.PI) / 180));

function estimateSkew(v) {
	const mn = v.mn;
	const df = v.df;
	const W = v.W;
	const H = v.H;
	const st = W * H > 520000 ? 2 : 1;
	const xs = [];
	const ys = [];
	for (let y = 0; y < H; y += st) {
		const base = y * W;
		for (let x = 0; x < W; x += st) {
			if (mn[base + x] < 195 || df[base + x] > 60) continue;
			// 只保留「边缘白点」：2px 邻域里有非白像素的白点，也就是笔画轮廓上的点。
			// 整片白衣服/白背景的面积远大于文字，全部计入时行投影能量被大片白面钉死在 0°，
			// 估不出倾斜（通行喵海报裁片 49479 个白点里，文字笔画只占 2052 个；
			// 也不能要求邻域有深色像素——白字压在浅色卡面上时（kal2）那样会一个点都不剩）。
			let edge = false;
			for (let dy = -2; dy <= 2 && !edge; dy++) {
				const yy = y + dy;
				if (yy < 0 || yy >= H) continue;
				const row = yy * W;
				for (let dx = -2; dx <= 2; dx++) {
					const xx = x + dx;
					if (xx >= 0 && xx < W && (mn[row + xx] < 185 || df[row + xx] > 70)) {
						edge = true;
						break;
					}
				}
			}
			if (!edge) continue;
			xs.push(x);
			ys.push(y);
		}
	}
	const np = xs.length;
	if (np < 80) return 0;
	const off = Math.ceil(W * SKEW_TANS[SKEW_TANS.length - 1]) + 2;
	const hist = new Int32Array(H + 2 * off);
	let best = -1;
	let bestDeg = 0;
	for (let di = 0; di < SKEW_TANS.length; di++) {
		hist.fill(0);
		const t = SKEW_TANS[di];
		for (let i = 0; i < np; i++) {
			let yy = ys[i] + Math.round(xs[i] * t) + off;
			if (yy < 0) yy = 0;
			else if (yy >= hist.length) yy = hist.length - 1;
			hist[yy]++;
		}
		let s = 0;
		for (let i = 0; i < hist.length; i++) {
			const q = hist[i];
			s += q * q;
		}
		if (s > best) {
			best = s;
			bestDeg = di - SKEW_LIMIT;
		}
	}
	return bestDeg;
}

/** 矩形绕图像中心旋转 deg 后的外接矩形（给 deskew 视图换算 clamp 用） */
function rotRectBBox(r, W, H, deg) {
	const rad = (deg * Math.PI) / 180;
	const c = Math.cos(rad);
	const s = Math.sin(rad);
	const cx = (W - 1) / 2;
	const cy = (H - 1) / 2;
	const xs = [r.x, r.x + r.w, r.x, r.x + r.w];
	const ys = [r.y, r.y, r.y + r.h, r.y + r.h];
	let x0 = 1e9;
	let y0 = 1e9;
	let x1 = -1e9;
	let y1 = -1e9;
	for (let i = 0; i < 4; i++) {
		const dx = xs[i] - cx;
		const dy = ys[i] - cy;
		const nx = cx + dx * c + dy * s;
		const ny = cy - dx * s + dy * c;
		if (nx < x0) x0 = nx;
		if (nx > x1) x1 = nx;
		if (ny < y0) y0 = ny;
		if (ny > y1) y1 = ny;
	}
	return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** 与 PIL Image.rotate(deg) 同方向（正角 = 逆时针）的双线性旋转，尺寸不变、边界填 0 */
export function debugRotate(px, w, h, deg) {
	const v = prepPixels(px, w, h);
	const r = rotateViewPixels(v, deg);
	return { mn: Array.from(r.mn), W: r.W, H: r.H };
}

function rotateViewPixels(v, deg) {
	const rad = (deg * Math.PI) / 180;
	const c = Math.cos(rad);
	const s = Math.sin(rad);
	const W = v.W;
	const H = v.H;
	const mn = v.mn;
	const df = v.df;
	const omn = new Uint8Array(W * H);
	const odf = new Uint8Array(W * H);
	const cx = (W - 1) / 2;
	const cy = (H - 1) / 2;
	for (let y = 0; y < H; y++) {
		const dy = y - cy;
		for (let x = 0; x < W; x++) {
			const dx = x - cx;
			const sx = cx + dx * c - dy * s;
			const sy = cy + dx * s + dy * c;
			if (sx < 0 || sy < 0 || sx > W - 1 || sy > H - 1) continue;
			const x0 = sx | 0;
			const y0 = sy | 0;
			const fx = sx - x0;
			const fy = sy - y0;
			const x1 = x0 < W - 1 ? x0 + 1 : x0;
			const y1 = y0 < H - 1 ? y0 + 1 : y0;
			const i00 = y0 * W + x0;
			const i10 = y0 * W + x1;
			const i01 = y1 * W + x0;
			const i11 = y1 * W + x1;
			const w00 = (1 - fx) * (1 - fy);
			const w10 = fx * (1 - fy);
			const w01 = (1 - fx) * fy;
			const w11 = fx * fy;
			omn[y * W + x] = (mn[i00] * w00 + mn[i10] * w10 + mn[i01] * w01 + mn[i11] * w11 + 0.5) | 0;
			odf[y * W + x] = (df[i00] * w00 + df[i10] * w10 + df[i01] * w01 + df[i11] * w11 + 0.5) | 0;
		}
	}
	return { mn: omn, df: odf, W, H };
}

/**
 * 小斜角兜底扫描：按固定角度粗扫（±5~±14°），扫到有把握的角度即停；
 * 再在最优角度附近 ±1° 细调（粗扫步长 3°，6° 歪的卡粗扫只到 -5° 给 0.83，-6° 才 0.96）。
 * 只对单个视图做（有紧框时用紧框），结果直接并入 agg。返回扫描后的最高分。
 */
function runAngleSweep(T, src, agg, bestSoFar) {
	const COARSE = [5, 8, 11, 14, -5, -8, -11, -14];
	const tried = new Set();
	let bestDeg = 0;
	let bestSc = bestSoFar;
	const tryDeg = (d) => {
		if (tried.has(d)) return;
		tried.add(d);
		const dv = rotateViewPixels(src, d);
		dv.clamp = null;
		runView(T, dv, agg, 0, 'sweep');
		let mx = 0;
		agg.forEach((a) => {
			if (a.score > mx) mx = a.score;
		});
		if (mx > bestSc) {
			bestSc = mx;
			bestDeg = d;
		}
	};
	for (let i = 0; i < COARSE.length; i++) {
		tryDeg(COARSE[i]);
		if (bestSc >= CONF_MIN + 0.05) break;
	}
	if (bestDeg !== 0) {
		const sg = bestDeg > 0 ? 1 : -1;
		tryDeg(bestDeg - sg);
		tryDeg(bestDeg + sg);
	}
	return bestSc;
}

/**
 * 识别一张裁片里的英文名。
 * @param {Uint8ClampedArray|Uint8Array} px RGBA 像素
 * @param {number} w 裁片宽
 * @param {number} h 裁片高
 * @param {{inner?:{x:number,y:number,w:number,h:number}, rotations?:boolean, rotThreshold?:number, sweep?:boolean, deskew?:boolean}} [opts]
 *   inner：紧框在裁片里的矩形（裁片是按框外扩 12% 裁的时候传，引擎会多跑一遍紧框视图）
 *   sweep：常规方向都没把握时是否补扫小斜角（默认开；离线批量跑可关掉省时间）
 * @returns {{candidates:{key:string,cn:string,en:string,score:number}[], topScore:number, confident:boolean, best:{key:string,score:number,rot:number,box:object}|null, stats:object}}
 */
export function recognizeSoft(px, w, h, opts) {
	const T = getTemplates();
	const o = opts || {};
	const base = prepPixels(px, w, h);
	const views = [base];
	const inner = o.inner;
	let haveInner = false;
	if (inner && inner.w > 8 && inner.h > 8 && (inner.x > 0 || inner.y > 0 || inner.w < w || inner.h < h)) {
		const sx = Math.max(0, Math.min(w - 1, Math.round(inner.x)));
		const sy = Math.max(0, Math.min(h - 1, Math.round(inner.y)));
		const sw = Math.max(8, Math.min(w - sx, Math.round(inner.w)));
		const sh = Math.max(8, Math.min(h - sy, Math.round(inner.h)));
		if (sw < w || sh < h) {
			base.clamp = { x: sx, y: sy, w: sw, h: sh };
			const iv = subView(base, sx, sy, sw, sh);
			views.push(iv);
			haveInner = true;
		}
	}
	const agg = new Map();
	const rots = o.rotations === false ? [0] : [0, 1, 3, 2];
	const rotMin = typeof o.rotThreshold === 'number' ? o.rotThreshold : ROT_RETRY_BELOW;
	let usedRots = 0;
	let bestSoFar = 0;
	let deskDeg = 0;
	for (let ri = 0; ri < rots.length; ri++) {
		const rot = rots[ri];
		for (let vi = 0; vi < views.length; vi++) {
			let v = views[vi];
			if (rot !== 0) {
				v = rotView(v, rot);
				v.clamp = null;
			}
			runView(T, v, agg, rot, vi === 0 ? 'full' : 'inner');
		}
		usedRots++;
		if (agg.size) {
			bestSoFar = 0;
			agg.forEach((a) => {
				if (a.score > bestSoFar) bestSoFar = a.score;
			});
		}
		// 横排没把握 → 估文字倾斜角，转正后再跑一遍（只试一次，且只对原方向）
		if (ri === 0 && o.deskew !== false && bestSoFar < DESKEW_BELOW) {
			// 有紧框视图时按紧框估角（扩边部分常带邻卡碎片 / 海报底色，估角容易被带偏），
			// 并且紧框视图也要跟着转正：只转扩边视图的话，扩边裁片里多出来的白底/贴纸
			// 会把行带并成整块，候选直接塌成 1 个（通行喵挂件图实测：紧框转正 41 个候选、
			// 扩边转正只剩 1 个，LUO XIAOHEI 就这么丢了）。
			const srcSkew = views.length > 1 ? views[1] : base;
			const deg = estimateSkew(srcSkew);
			if (deg !== 0) {
				if (views.length > 1) {
					const div = rotateViewPixels(views[1], -deg);
					div.clamp = null;
					runView(T, div, agg, 0, 'deskew');
				}
				const dv = rotateViewPixels(base, -deg);
				dv.clamp = base.clamp ? rotRectBBox(base.clamp, base.W, base.H, -deg) : null;
				runView(T, dv, agg, 0, 'deskew');
				deskDeg = deg;
				bestSoFar = 0;
				agg.forEach((a) => {
					if (a.score > bestSoFar) bestSoFar = a.score;
				});
			}
		}
		if (ri === 0 && bestSoFar < CONF_MIN && o.sweep !== false) {
			// 斜拍大图 / 挂件斜放（盒照）：名字行整行歪 7~15°，但整图白点行投影被条码、卡框、
			// 人物等水平/竖直结构带偏，estimateSkew 估错角度（盒照左卡估成 -3°，默认只拿到
			// JU 0.43，扫 -10° 后 LUO XIAOHEI 0.74）。横排没把握时补扫小斜角，有把握再试 90°/180°。
			bestSoFar = runAngleSweep(T, views.length > 1 ? views[1] : base, agg, bestSoFar);
		}
		if (bestSoFar >= rotMin) break;
	}
	const keys = Array.from(agg.values()).sort((a, b) => b.score - a.score);
	// 前缀碎片压制：同一行上短框被长框完整包住、短框名字又是长框名字的前缀时，长框才是整名。
	// 典型案例 KAL'TSIT·ESPERANTA：前缀框 KAL'TSIT（0.966）压过整名框（0.945）——
	// 中间点号离前缀框 6px，cut 的邻接窗口（0.22×行高=7px）只够到空白列没判出碎片。
	// 干员别名（EXECUTOR / EXECUTOR THE EX FOEDERE 等 54 对）都有这个前缀关系，不能只按分数排。
	const origScore = keys.map((a) => a.score);
	let demoted = false;
	for (let i = 0; i < keys.length; i++) {
		const a = keys[i];
		if (origScore[i] < CONF_MIN || !a.box) continue;
		let cap = origScore[i];
		for (let j = 0; j < keys.length; j++) {
			if (i === j) continue;
			const b = keys[j];
			if (b.key.length <= a.key.length || b.key.indexOf(a.key) !== 0) continue;
			if (origScore[j] < CONF_MIN || origScore[j] < origScore[i] - 0.12) continue;
			if (b.rot !== a.rot || b.variant !== a.variant || !b.box) continue;
			const ba = a.box;
			const bb = b.box;
			if (bb.x > ba.x + 2 || bb.x + bb.w < ba.x + ba.w - 2) continue;
			const oy = Math.min(ba.y + ba.h, bb.y + bb.h) - Math.max(ba.y, bb.y);
			if (oy < ba.h * 0.7) continue;
			// 只压到比长框低一点点，不做大惩罚：万一是误判仍能靠分数露出来
			if (origScore[j] - 0.001 < cap) cap = origScore[j] - 0.001;
		}
		if (cap < origScore[i]) {
			a.score = cap;
			demoted = true;
		}
	}
	if (demoted) keys.sort((a, b) => b.score - a.score);
	const candidates = [];
	const seenKey = new Set();
	for (let i = 0; i < keys.length && candidates.length < 12; i++) {
		const a = keys[i];
		// 主模板与去变音符备用模板会落到同一个印刷名，只保留分高的那一次
		if (seenKey.has(a.key)) continue;
		seenKey.add(a.key);
		const ms = NAME_MAP[a.key] || [];
		if (!ms.length) {
			candidates.push({ key: a.key, cn: a.key, en: a.key, score: a.score, box: a.box, thr: a.thr, rot: a.rot, variant: a.variant });
		} else {
			for (let j = 0; j < ms.length && candidates.length < 12; j++) {
				candidates.push({ key: a.key, cn: ms[j].cn, en: ms[j].en, score: a.score, box: a.box, thr: a.thr, rot: a.rot, variant: a.variant });
			}
		}
	}
	const top = keys[0] || null;
	return {
		candidates,
		topScore: top ? top.score : 0,
		confident: !!top && top.score >= CONF_MIN,
		best: top ? { key: top.key, score: top.score, rot: top.rot, box: top.box, variant: top.variant, font: top.font } : null,
		stats: { views: views.length, rots: usedRots, boxes: agg.size, desk: deskDeg }
	};
}
