// utils/charTint.js —— 把任意主题色换算成 CSS filter（用于「角色本身填主题色」的剪影）
//
// 原理：先把立绘 brightness(0) 压成纯黑剪影（PNG 的透明通道保持不变，背景仍然透明），
// 再用 invert/sepia/saturate/hue-rotate/brightness/contrast 这串滤镜把纯黑染成目标色。
// 解算用确定性坐标下降（不依赖随机数），结果按 hex 缓存；单次约 1~3ms。

const SEPIA = [
	[0.393, 0.769, 0.189],
	[0.349, 0.686, 0.168],
	[0.272, 0.534, 0.131]
];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function matMul(m, v) {
	return [
		m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
		m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
		m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]
	];
}

function satMatrix(s) {
	return [
		[0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s],
		[0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s],
		[0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s]
	];
}

function hueMatrix(deg) {
	const a = deg * Math.PI / 180;
	const c = Math.cos(a);
	const s = Math.sin(a);
	return [
		[0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928],
		[0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283],
		[0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072]
	];
}

// 从纯黑出发，按 CSS 滤镜顺序（invert → sepia → saturate → hue-rotate → brightness → contrast）推结果
function applyChain(p) {
	let v = [0, 0, 0];
	const inv = p[0];
	v = v.map(c => inv + c * (1 - 2 * inv));
	const sp = matMul(SEPIA, v);
	v = v.map((c, i) => c + p[1] * (sp[i] - c));
	v = matMul(satMatrix(p[2]), v);
	v = matMul(hueMatrix(p[3]), v);
	v = v.map(c => c * p[4]);
	v = v.map(c => (c - 0.5) * p[5] + 0.5);
	return v.map(c => clamp(c, 0, 1));
}

function hexToRgb(hex) {
	const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
	if (!m) return null;
	const n = parseInt(m[1], 16);
	return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

const RANGES = [[0, 1], [0, 1], [0, 20], [0, 360], [0.1, 2.5], [0.1, 3]];
const LO = RANGES.map(r => r[0]);
const HI = RANGES.map(r => r[1]);

function solveFilter(hex) {
	const target = hexToRgb(hex);
	if (!target) return '';
	const err = (p) => {
		const o = applyChain(p);
		let e = 0;
		for (let i = 0; i < 3; i++) {
			const d = o[i] - target[i];
			e += d * d;
		}
		return e;
	};
	let seed = 987654321;
	const rnd = () => {
		seed = (seed * 1664525 + 1013904223) & 0x7fffffff;
		return seed / 0x7fffffff;
	};
	const starts = [
		[0.5, 0.5, 1, 0, 1, 1],
		[0.7, 1, 1, 180, 1, 1],
		[0.3, 0.8, 2, 30, 1.2, 1.3],
		[0.8, 0.2, 3, 60, 1, 1]
	];
	let bestP = null;
	let bestE = 1e9;
	for (let k = 0; k < 24; k++) {
		let p = k < starts.length ? starts[k].slice() : LO.map((l, i) => l + rnd() * (HI[i] - l));
		let e = err(p);
		let step = 0.3;
		for (let it = 0; it < 600 && e > 1e-8; it++) {
			let improved = false;
			for (let i = 0; i < 6; i++) {
				const span = HI[i] - LO[i];
				for (const dir of [1, -1]) {
					const p2 = p.slice();
					p2[i] = clamp(p2[i] + dir * step * span, LO[i], HI[i]);
					const e2 = err(p2);
					if (e2 < e - 1e-10) {
						e = e2;
						p = p2;
						improved = true;
					}
				}
			}
			if (!improved) step *= 0.55;
			if (step < 1e-4) break;
		}
		if (e < bestE) {
			bestE = e;
			bestP = p;
			if (e < 1e-6) break;
		}
	}
	const p = bestP;
	return 'brightness(0) saturate(100%) invert(' + Math.round(p[0] * 100) + '%) sepia('
		+ Math.round(p[1] * 100) + '%) saturate(' + Math.round(p[2] * 100) + '%) hue-rotate('
		+ Math.round(p[3]) + 'deg) brightness(' + Math.round(p[4] * 100) + '%) contrast('
		+ Math.round(p[5] * 100) + '%)';
}

const _cache = {};

/** 主题色 hex → CSS filter 字符串（整串，直接用于 style.filter / style.webkitFilter） */
export function tintFilter(hex) {
	const key = String(hex || '').trim().toLowerCase();
	if (!key) return '';
	if (_cache[key] !== undefined) return _cache[key];
	const out = solveFilter(key);
	_cache[key] = out;
	return out;
}

/** 直接给出可绑定的 style 对象（含 -webkit-filter 兼容） */
export function tintStyle(hex) {
	const f = tintFilter(hex);
	return f ? { filter: f, webkitFilter: f } : {};
}

export default { tintFilter, tintStyle };
