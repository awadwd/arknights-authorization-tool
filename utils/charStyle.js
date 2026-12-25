// utils/charStyle.js
//
// 卡面样式数据：英文名 / 阵营 / 阵营主题色 / 精二彩窗三段色
// ---------------------------------------------------------------------------
// 数据只来源于一份 Character_Style.json（约 20KB），取自数据仓，同时有服务端接口
// `/api/char-style` 转发。抽卡页的卡面全部靠它上色，所以取数策略要分三层：
//
//   1. 用户手动设置（storage 里的 override）—— 他说这个干员是这个色，就听他的
//   2. 远端数据（预载过的本地副本 / 接口）—— 阵营色 + 彩窗色组
//   3. 自动识别 —— 没数据时从立绘 URL 派生一个稳定色，
//      保证「同一个干员永远是同一个颜色」，不会每次进页面都换个色块
//
// 关于「自动识别」的取舍：真正的取色要用 canvas 把立绘画出来再读像素，
// 小程序里需要 media.prts.wiki 进 downloadFile 白名单、还要处理跨域画布污染，
// 一次要几百毫秒，正好卡在拆卡动画上。这里先用「URL 哈希 + 阵营兜底」的
// 确定性配色：稳定、零成本、不阻塞。等哪天数据覆盖率真的不够了再升级成取色。

import { SELF_HOSTED_BASE } from './boxDataSync.js';
import BUNDLED from './charStyleData.js';

const API = SELF_HOSTED_BASE + '/api/char-style';

const K_DOC = 'charStyleDoc';         // 整份 JSON（预载后落盘）
const K_AT = 'charStyleFetchedAt';    // 上次成功时间
const K_OVERRIDE = 'charStyleOverride'; // { 干员名: { c?, w?, f? } }
const K_PRELOAD = 'gachaPreloadEnabled';

// 同一份数据 6 小时内不重复回源：颜色是设计资产，改得比盒号数据慢得多
const FRESH_MS = 6 * 60 * 60 * 1000;

let _doc = null;        // 内存里的这份
let _splitCache = {};   // splitEnName 的缓存（doc 更新时清空）
let _inflight = null;   // 并发去重

function readStorage(key, fallback) {
	try {
		const v = uni.getStorageSync(key);
		return v === '' || v === undefined || v === null ? fallback : v;
	} catch (e) {
		return fallback;
	}
}

function writeStorage(key, value) {
	try {
		uni.setStorageSync(key, value);
	} catch (e) {
		/* 配额满 / 隐私模式：缓存失败不影响主流程 */
	}
}

/** 结构校验：半截数据会让一半干员没有英文名，宁可不认 */
function valid(doc) {
	return !!(doc && typeof doc === 'object'
		&& doc.chars && typeof doc.chars === 'object'
		&& doc.factions && typeof doc.factions === 'object'
		&& Object.keys(doc.chars).length >= 100);
}

function readCachedDoc() {
	const raw = readStorage(K_DOC, '');
	if (!raw) return null;
	try {
		const doc = typeof raw === 'string' ? JSON.parse(raw) : raw;
		return valid(doc) ? doc : null;
	} catch (e) {
		return null;
	}
}

/**
 * 合并两份数据：快照当「地板」，远端只做增量。
 *
 * 为什么不是简单地用远端覆盖：远端要是某次退回旧版（或只同步了一半），
 * 直接覆盖会把已经修好的英文名又弄丢，卡面重新冒出中文名。
 * 阵营同理 —— 新阵营加进来，旧的不能没。
 */
/* 行级合并：远端旧缓存（少字段的旧行）不覆盖随包快照里已经补好的主题色；
   远端带齐字段（长度 ≥ 快照）才生效，英文名/阵营修正照样跟远端走 */
function mergeRow(baseRow, addRow) {
	if (!Array.isArray(addRow)) return baseRow;
	if (!Array.isArray(baseRow)) return addRow;
	return addRow.length >= baseRow.length ? addRow : baseRow;
}
function mergeChars(base, add) {
	const out = Object.assign({}, base || {});
	const src = add || {};
	for (const k of Object.keys(src)) out[k] = mergeRow(out[k], src[k]);
	return out;
}

function mergeDoc(base, add) {
	if (!add) return base;
	if (!valid(base)) return add;
	return {
		v: add.v || base.v,
		updated: add.updated || base.updated,
		note: add.note || base.note,
		factions: Object.assign({}, base.factions, add.factions || {}),
		chars: mergeChars(base.chars, add.chars)
	};
}

/**
 * 当前数据（同步，永不为 null）。
 * 优先级：内存 → 预载缓存 → 随包快照。
 * 卡面首帧就靠这一层拿到英文名，不用等任何网络。
 */
export function currentDoc() {
	if (_doc) return _doc;
	_doc = mergeDoc(BUNDLED, readCachedDoc());
	_splitCache = {};
	return _doc;
}

/**
 * 取数：内存 → 预载缓存 → 接口。
 * 任何一层失败都返回已有的（可能为 null），绝不抛错 —— 卡面必须有兜底色。
 */
export async function loadCharStyle(opts) {
	const force = !!(opts && opts.force);
	const doc = currentDoc();
	const at = Number(readStorage(K_AT, 0)) || 0;
	if (!force && doc && Date.now() - at < FRESH_MS) return doc;
	if (_inflight) return _inflight;

	_inflight = (async () => {
		try {
			const res = await uni.request({
				url: API,
				method: 'GET',
				timeout: 8000,
				header: { Accept: 'application/json' }
			});
			const body = res && res.data;
			if (res && res.statusCode === 200 && valid(body)) {
				_doc = mergeDoc(BUNDLED, body);
				_splitCache = {};
				writeStorage(K_DOC, JSON.stringify(body));
				writeStorage(K_AT, Date.now());
				return body;
			}
		} catch (e) {
			/* 网络失败：继续用缓存 */
		}
		return currentDoc();
	})();

	try {
		return await _inflight;
	} finally {
		_inflight = null;
	}
}

/** 预载开关（用户可选，默认开：预载后卡面不会等接口） */
export function isPreloadEnabled() {
	const v = readStorage(K_PRELOAD, null);
	return v === null ? true : !!v;
}

export function setPreloadEnabled(on) {
	writeStorage(K_PRELOAD, !!on);
}

/** 预载：把 JSON 拉下来落盘。返回是否成功，不抛错。 */
export async function preloadCharStyle() {
	const doc = await loadCharStyle({ force: true });
	return !!doc;
}

/** 预载状态：给设置页 / 反馈页看的数据新鲜度 */
export function preloadStatus() {
	const doc = currentDoc();
	const at = Number(readStorage(K_AT, 0)) || 0;
	return {
		ready: !!doc,
		updated: doc ? doc.updated || '' : '',
		fetchedAt: at,
		chars: doc ? Object.keys(doc.chars).length : 0,
		factions: doc ? Object.keys(doc.factions).length : 0
	};
}

// ── 自动识别兜底：稳定配色 ────────────────────────────────────────────────

function hash32(s) {
	let h = 2166136261 >>> 0;
	const str = String(s || '');
	for (let i = 0; i < str.length; i++) {
		h ^= str.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

function hslToHex(h, s, l) {
	const c = (1 - Math.abs(2 * l - 1)) * s;
	const hp = ((h % 360) + 360) % 360 / 60;
	const x = c * (1 - Math.abs(hp % 2 - 1));
	let r = 0, g = 0, b = 0;
	if (hp < 1) { r = c; g = x; }
	else if (hp < 2) { r = x; g = c; }
	else if (hp < 3) { g = c; b = x; }
	else if (hp < 4) { g = x; b = c; }
	else if (hp < 5) { r = x; b = c; }
	else { r = c; b = x; }
	const m = l - c / 2;
	const to = (v) => {
		const n = Math.max(0, Math.min(255, Math.round((v + m) * 255)));
		return (n < 16 ? '0' : '') + n.toString(16);
	};
	return '#' + to(r) + to(g) + to(b);
}

/** 同一个种子永远同一套色：h 由哈希定，明暗固定，保证可读性 */
export function autoPalette(seed) {
	const h = hash32(seed) % 360;
	return {
		color: hslToHex(h, 0.46, 0.28),
		window: [hslToHex(h + 8, 0.68, 0.72), hslToHex(h, 0.66, 0.52), hslToHex(h - 12, 0.68, 0.34)]
	};
}

// ── 用户手动设置 ────────────────────────────────────────────────────────

function readOverrides() {
	const v = readStorage(K_OVERRIDE, null);
	return v && typeof v === 'object' ? v : {};
}

/** 用户手动指定某干员的颜色 / 彩窗（优先级最高） */
export function setOverride(name, patch) {
	if (!name) return;
	const all = readOverrides();
	const cur = all[name] || {};
	all[name] = Object.assign({}, cur, patch || {});
	writeStorage(K_OVERRIDE, all);
	if (_doc) { /* 不需要重建 doc，styleOf 每次都查 override */ }
}

export function clearOverride(name) {
	const all = readOverrides();
	if (all[name]) {
		delete all[name];
		writeStorage(K_OVERRIDE, all);
	}
}

export function getOverride(name) {
	const all = readOverrides();
	return all[name] || null;
}

/**
 * 取一个干员的卡面样式。
 *
 * @param {string} name 数据里的原始角色名（可能带 `(愚人节单领)` 这类后缀）
 * @param {string} artUrl 立绘地址，用于自动识别兜底
 * @returns {{en:string, faction:string, factionName:string, color:string, window:string[], sigil:string, override:boolean}}
 */
const HEX6_RE = /^#[0-9a-f]{6}$/i;

/** 取一行干员样式：chars[name] = [英文名, 阵营, 主题色(E1)?, 主题色(E2)?]
 *  第 3/4 位（干员个人主题色，用于卡面底部区块上色）是后加的，
 *  没有这份数据时保持空串，继续退回阵营主题色。 */
function readCharRow(doc, key) {
	const out = { en: '', faction: 'unknown', hex1: '', hex2: '' };
	if (!doc || !doc.chars) return out;
	let row = doc.chars[key];
	if (!row) {
		// 名字里带括号后缀的对不上时，去掉括号再试一次
		const base = key.replace(/[（(][^）)]*[）)]/g, '').trim();
		if (base) row = doc.chars[base];
	}
	if (!Array.isArray(row)) return out;
	out.en = String(row[0] || '');
	out.faction = String(row[1] || 'unknown');
	const h1 = String(row[2] || '').trim();
	const h2 = String(row[3] || '').trim();
	if (HEX6_RE.test(h1)) {
		out.hex1 = h1.toLowerCase();
		out.hex2 = HEX6_RE.test(h2) ? h2.toLowerCase() : out.hex1;
	}
	return out;
}

export function styleOf(name, artUrl) {
	const doc = currentDoc();
	const key = String(name || '').trim();
	const info = readCharRow(doc, key);
	const en = info.en;
	const faction = info.faction;

	const f = (doc && doc.factions && doc.factions[faction]) || null;
	const auto = autoPalette(artUrl || key || faction);

	// 优先级：用户手动 override > 干员个人主题色（ctxz/txz 配色）> 阵营主题色 > 自动取色
	let color = info.hex1 || (f ? f.c : auto.color);
	let window = f && Array.isArray(f.w) && f.w.length >= 2 ? f.w.slice() : auto.window.slice();
	// 精二彩窗的主色（渐变最里面那一段）跟着干员 E2 个人色走，其余段保留阵营彩窗
	if (info.hex2) window[0] = info.hex2;
	let factionName = f ? f.n : '';
	let sigil = f ? f.s || 'ring' : 'ring';

	const ov = getOverride(key) || (name !== key ? getOverride(name) : null) || null;
	const override = !!ov;
	if (ov) {
		if (ov.c) color = ov.c;
		if (Array.isArray(ov.w) && ov.w.length >= 2) window = ov.w.slice();
		if (ov.f) {
			const of = doc && doc.factions && doc.factions[ov.f];
			if (of) {
				factionName = of.n;
				sigil = of.s || sigil;
				if (!ov.c) color = of.c;
				if (!ov.w) window = Array.isArray(of.w) ? of.w.slice() : window;
			}
		}
	}

  return {
    en: en || key,
    faction,
    factionName,
    factionEn: (f && f.e) || '',
    color,
    window,
    hex1: info.hex1,
    hex2: info.hex2,
    sigil,
    override,
    hasRemote: !!info.en || !!(doc && doc.chars && (doc.chars[key] || (doc.chars[key.replace(/[（(][^）)]*[）)]/g, '').trim()])))
  };
}

/**
 * 阵营 → 卡面阵营徽记图（static/gacha/fac/<id>.png）。
 * 图来自开源项目 akmt-vector-studio 的 factions/ 素材，按官方徽记一一对应。
 * 没有对应素材的阵营返回空串，卡面就不画水印，不拿错的图凑数。
 */
const FACTION_LOGO = {
  rhodes: 'faction-24',      // 罗德岛（实心）
  unknown: 'faction-24',
  lgd: 'faction-40',         // 罗德岛-精英干员
  elite: 'faction-40',
  columbia: 'faction-03',
  victoria: 'faction-11',
  yan: 'faction-16',
  sargon: 'faction-09',
  lungmen: 'faction-27',     // 炎-龙门
  ursus: 'faction-12',
  siracusa: 'faction-15',
  laterano: 'faction-06',
  rim: 'faction-08',
  kazimierz: 'faction-04',
  iberia: 'faction-17',
  higashi: 'faction-02',
  kjerag: 'faction-14',
  leithanien: 'faction-07',
  egir: 'faction-00',
  bolivar: 'faction-01',
  minos: 'faction-26',
  rhine: 'faction-23',
  blacksteel: 'faction-41',
  sui: 'faction-28',         // 炎-岁
  penguin: 'faction-34',
  abyssal: 'faction-29',
  pinus: 'faction-25',       // 红松骑士团
  karlan: 'faction-32',      // 喀兰贸易
  siesta: 'faction-13',
  glasgow: 'faction-30',
  babel: 'faction-31',
  sweep: 'faction-36',       // S.W.E.E.P.
  action4: 'faction-38',     // 行动组A4
  reserve1: 'faction-22',    // 行动预备组A1
  reserve4: 'faction-21',    // 行动预备组A4
  reserve6: 'faction-20',    // 行动预备组A6
  student: 'faction-35',     // 乌萨斯学生自治团
  rainbow: 'faction-39',
  followers: 'faction-33',   // 使徒
  lee: 'faction-18'          // 鲤氏侦探事务所
};

export function factionLogo(faction) {
  return FACTION_LOGO[String(faction || 'unknown')] || '';
}

/** 白底上印深色油墨：阵营色太浅时压暗，保证条码看得清 */
export function inkOf(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return '#2a2f38';
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const k = lum > 0.55 ? 0.45 : 1;
  const cut = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  const to = (v) => (v < 16 ? '0' : '') + v.toString(16);
  return '#' + to(cut(r)) + to(cut(g)) + to(cut(b));
}

/** 彩窗 → CSS linear-gradient（精二卡面底部那块）
 *  色标按数组长度均分，3 段/4 段都能用 —— 早先写死 46% 的中间点，
 *  四段色进来会挤在一起，看着还是一块纯色。 */
export function windowGradient(win) {
	const w = Array.isArray(win) && win.length >= 2 ? win : ['#888888', '#444444'];
	const last = w.length - 1;
	const stops = w.map((c, i) => c + ' ' + Math.round(i / last * 100) + '%');
	return 'linear-gradient(132deg, ' + stops.join(', ') + ')';
}

/* 精二的「彩透」：按右下角那块斜切的一半来铺 ——
   斜线从色块上沿偏右（约 88.7% 处）切到底沿偏左（约 20% 处），
   斜线左上整半完全透明（立绘全身直接透出），只有右下三角带色，
   并且从右下角最实、往斜线方向慢慢淡成透明。
   卡面色块宽度 cw、高度 0.8155×cw，斜切线法向对应 CSS 130deg；
   斜线落在渐变轴的 52.6% 处（0~52.6% 全透明，之后向 100% 渐显）。 */
export function windowFade(win) {
	const w = Array.isArray(win) && win.length >= 2 ? win : ['#888888', '#444444'];
	const m = /^#?([0-9a-f]{6})$/i.exec(String(w[0] || '').trim());
	const rgb = m
		? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)]
		: [136, 136, 136];
	const c = function (a) { return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')'; };
	return 'linear-gradient(130deg, '
		+ c(0) + ' 0%, '
		+ c(0) + ' 52.6%, '
		+ c(0.12) + ' 62%, '
		+ c(0.32) + ' 74%, '
		+ c(0.58) + ' 85%, '
		+ c(0.82) + ' 94%, '
		+ c(0.95) + ' 100%)';
}

/**
 * 长英文名拆成「主名 + 后缀」：
 *   "Lappland the Decadenza" 在数据里另有普通款 "Lappland" → 主名 LAPPLAND / 后缀 THE DECADENZA；
 *   "Skadi the Corrupting Heart" → SKADI + THE CORRUPTING HEART。
 * 做法：在当前干员样式表里找一个「以空格结尾的英文名前缀」且尽量长的已收录名字当主名，
 * 这样异格/SP 干员自动对回同系列普通款；找不到就原样当主名、无后缀。
 * 卡面排版用：主名按普通款一样的标准字号，后缀小一号排第二行（不再整段一起缩成极小字）。
 */
export function splitEnName(name) {
	const full = String(name || '').trim().toUpperCase();
	if (!full) return { main: '', sub: '' };
	if (_splitCache[full]) return _splitCache[full];
	let best = '';
	const doc = currentDoc();
	const chars = doc && doc.chars;
	if (chars) {
		for (const k in chars) {
			const row = chars[k];
			const e = Array.isArray(row) && row[0] ? String(row[0]).trim().toUpperCase() : '';
			if (!e || e.length <= best.length || e.length >= full.length) continue;
			if (full.indexOf(e + ' ') === 0) best = e;
		}
	}
	const out = best
		? { main: best, sub: full.slice(best.length).trim() }
		: { main: full, sub: '' };
	_splitCache[full] = out;
	return out;
}
