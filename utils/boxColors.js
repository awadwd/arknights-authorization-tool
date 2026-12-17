// utils/boxColors.js
//
// 通行证外盒 / 条带配色（来源 ctxz/txz boxColors，已重映射成我们的 Box_id）
// ---------------------------------------------------------------------------
// 数据只来源于数据仓的 Box_Colors.json，服务端 /api/box-colors 转发：
//   boxes: { [Box_id]: { box: "#主色", band: "#条带色" } }
//
// 取数策略和 charStyle.js 一样分三层：
//   1. 用户不改这个（纯参考色）
//   2. 远端数据（预载过的本地副本 / 接口）
//   3. 随包快照 boxColorsData.js —— 首帧同步可用，接口回来后覆盖
//
// 没收录的盒号（TXZ 那边还没出的新盒 / 特殊盒）返回 null，调用方回退默认白色礼盒。

import { SELF_HOSTED_BASE } from './boxDataSync.js';
import BUNDLED from './boxColorsData.js';

const API = SELF_HOSTED_BASE + '/api/box-colors';

const K_DOC = 'boxColorsDoc';
const K_AT = 'boxColorsFetchedAt';

// 配色是设计资产，改得慢：6 小时内不重复回源
const FRESH_MS = 6 * 60 * 60 * 1000;

let _doc = null;
let _inflight = null;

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

const HEX_RE = /^#[0-9a-f]{6}$/i;

function valid(doc) {
	if (!doc || typeof doc !== 'object') return false;
	const boxes = doc.boxes;
	if (!boxes || typeof boxes !== 'object' || Array.isArray(boxes)) return false;
	const keys = Object.keys(boxes);
	if (keys.length < 50) return false;
	for (const k of keys) {
		const row = boxes[k];
		if (!row || typeof row !== 'object') return false;
		if (typeof row.box !== 'string' || !HEX_RE.test(row.box)) return false;
		if (row.band !== undefined && (typeof row.band !== 'string' || !HEX_RE.test(row.band))) return false;
	}
	return true;
}

function readCachedDoc() {
	const raw = readStorage(K_DOC, null);
	if (!raw) return null;
	let doc = raw;
	if (typeof raw === 'string') {
		try { doc = JSON.parse(raw); } catch (e) { return null; }
	}
	return valid(doc) ? doc : null;
}

function mergeDoc(base, add) {
	if (!add || !add.boxes) return base;
	return {
		v: add.v || base.v,
		updated: add.updated || base.updated,
		note: add.note || base.note,
		boxes: Object.assign({}, base.boxes || {}, add.boxes || {})
	};
}

/** 当前数据（同步，永不为 null） */
export function currentDoc() {
	if (_doc) return _doc;
	_doc = mergeDoc(BUNDLED, readCachedDoc());
	return _doc;
}

/** 取数：内存 → 本地缓存 → 接口。任何一层失败都返回已有数据，不抛错 */
export async function loadBoxColors(opts) {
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
			const parsed = typeof body === 'string' ? (() => { try { return JSON.parse(body); } catch (e) { return null; } })() : body;
			if (res && res.statusCode === 200 && valid(parsed)) {
				_doc = mergeDoc(BUNDLED, parsed);
				writeStorage(K_DOC, JSON.stringify(parsed));
				writeStorage(K_AT, Date.now());
				return _doc;
			}
		} catch (e) {
			/* 网络失败：继续用缓存 / 快照 */
		}
		return currentDoc();
	})();
	try {
		return await _inflight;
	} finally {
		_inflight = null;
	}
}

/** 某个盒号的外盒配色：{ box, band }，没有收录返回 null */
export function of(boxId) {
	const id = String(boxId == null ? '' : boxId).trim();
	if (!id) return null;
	const doc = currentDoc();
	const row = doc && doc.boxes ? doc.boxes[id] : null;
	if (!row || typeof row.box !== 'string' || !HEX_RE.test(row.box)) return null;
	const band = typeof row.band === 'string' && HEX_RE.test(row.band) ? row.band : row.box;
	return { box: row.box.toLowerCase(), band: band.toLowerCase() };
}

export function boxColor(boxId, fallback) {
	const r = of(boxId);
	return r ? r.box : (fallback || '');
}

export function bandColor(boxId, fallback) {
	const r = of(boxId);
	return r ? r.band : (fallback || '');
}

/** 颜色混合：amt>0 往 #fff 提亮，amt<0 往 #000 压暗（0~1），给渐变派生高光/暗部用 */
export function mixHex(hex, target, amt) {
	const m = HEX_RE.exec(String(hex || '').trim());
	if (!m) return hex || '#ffffff';
	const n = parseInt(m[0].slice(1), 16);
	const t = parseInt(String(target || '#000000').replace('#', ''), 16) || 0;
	const k = Math.max(0, Math.min(1, Number(amt) || 0));
	const mix = (c) => {
		const a = (n >> c) & 255;
		const b = (t >> c) & 255;
		const v = Math.round(a + (b - a) * k);
		return (v < 16 ? '0' : '') + v.toString(16);
	};
	return '#' + mix(16) + mix(8) + mix(0);
}

export default {
	currentDoc,
	loadBoxColors,
	of,
	boxColor,
	bandColor,
	mixHex
};
