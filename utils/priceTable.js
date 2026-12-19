// utils/priceTable.js
//
// 抽卡（模拟抽卡 / NEXT）专用的价格表。
//
// 规则（用户定的）：
//   1. 有「参考价」（Box_Id.json 里的 market_price / market_price_ref）就用参考价；
//   2. 没有参考价的干员，退回千岛价（Price_Meta.json 的 prices）；
//   3. 两者都只取整数，不显示小数（432.5 → 433）。
//
// 为什么要单独存一张表：
//   抽卡页的价格必须跟「千岛价 / 参考价分层」那套展示逻辑解耦。页面上千岛价是带徽标的
//   第三方展示价，抽卡收益不能跟着它走；而本地 arknightsData 又可能是市价分层之前下载的
//   （market_price 里装着千岛价），所以这里只认自建接口的原始 records 现算一张小表。
//
// 表结构：{ at, ver, map }，map 键 "盒号|干员" → { E1, E2, src: 'ref'|'kiandao' }

import { SELF_HOSTED_BASE, fetchPriceMeta, peek as peekBoxSync } from "./boxDataSync.js";
import { kiandaoPrices, referencePrice } from "./marketPrice.js";

export const PRICE_TABLE_KEY = "gachaPriceTableV1";
const TTL = 30 * 60 * 1000;     // 30 分钟内不重复拉
const MAX_CHAR = 20;            // 一大盒 14 抽，NEXT 会读到 character20

/** 价格取整；非正数/非数字一律返回 undefined（表示没有价，抽卡按免费处理） */
export function intPrice(v) {
	const n = Number(v);
	if (!Number.isFinite(n) || n <= 0) return undefined;
	return Math.round(n);
}

/** 读本地价格表；没有返回 null */
export function readPriceTable() {
	try {
		const o = uni.getStorageSync(PRICE_TABLE_KEY);
		if (o && o.map && typeof o.map === "object") return o;
	} catch (e) {}
	return null;
}

/**
 * 组表：先用官方 records 里的参考价，再用千岛价补缺。
 * @param {Array} boxes 官方 records 记录数组
 * @param {Object} kMap 千岛价表 {盒号: {干员: {ELITE1, ELITE2}}}
 */
export function buildPriceTable(boxes, kMap) {
	const map = {};
	(boxes || []).forEach(box => {
		if (!box || box.Box_id === undefined || box.Box_id === null) return;
		const id = String(box.Box_id).trim();
		if (!id) return;
		for (let i = 1; i <= MAX_CHAR; i++) {
			const c = box["character" + i];
			if (!c || typeof c !== "object" || !c.name) continue;
			const ref = referencePrice(c) || {};
			const e1 = intPrice(ref.ELITE1);
			const e2 = intPrice(ref.ELITE2);
			if (e1 === undefined && e2 === undefined) continue;
			map[id + "|" + String(c.name).trim()] = { E1: e1, E2: e2, src: "ref" };
		}
	});
	// 参考价缺失的，用千岛价兜底
	Object.keys(kMap || {}).forEach(bid => {
		const row = kMap[bid];
		if (!row || typeof row !== "object") return;
		const id = String(bid);
		Object.keys(row).forEach(nm => {
			const key = id + "|" + nm;
			if (map[key]) return;               // 参考价优先
			const k = row[nm] || {};
			const e1 = intPrice(k.ELITE1);
			const e2 = intPrice(k.ELITE2);
			if (e1 === undefined && e2 === undefined) return;
			map[key] = { E1: e1, E2: e2, src: "kiandao" };
		});
	});
	return map;
}

function fetchOfficialBoxes(timeout) {
	return new Promise(resolve => {
		uni.request({
			url: SELF_HOSTED_BASE + "/api/box-data/records?all=1",
			method: "GET",
			timeout: timeout || 25000,
			success: r => {
				if (r.statusCode !== 200) return resolve(null);
				let d = r.data;
				if (typeof d === "string") {
					try { d = JSON.parse(d); } catch (e) { return resolve(null); }
				}
				const recs = d && d.records;
				if (!recs || typeof recs !== "object") return resolve(null);
				resolve({ boxes: Object.keys(recs).map(k => recs[k]), version: d.version || "" });
			},
			fail: () => resolve(null)
		});
	});
}

/**
 * 刷新价格表。
 * @param {boolean} force 忽略 30 分钟节流
 * @returns {Promise<boolean>} true 表示表被重写
 */
let _inflight = null;

export function refreshPriceTable(force) {
	const cur = readPriceTable();
	if (cur && !force && Date.now() - Number(cur.at || 0) < TTL) return Promise.resolve(false);
	if (_inflight) return _inflight;
	_inflight = _doRefresh()
		.catch(() => false)
		.then((r) => {
			_inflight = null;
			return r;
		});
	return _inflight;
}

async function _doRefresh() {
	// ① 优先用增量同步缓存里的「上游原始记录」——用户只要进过首页就有，
	//    建表零请求。这条路径以前不存在，导致抽卡页每次都拉 154KB 整包，
	//    弱网下必然超时，是「耗时均值」和「异常率」的大头。
	let boxes = null;
	let ver = "";
	try {
		const cached = peekBoxSync();
		if (Array.isArray(cached) && cached.length) boxes = cached;
	} catch (e) {}

	// ② 确实没有缓存才联网（8 秒超时，失败就退回本地参考价）
	if (!boxes) {
		const off = await fetchOfficialBoxes(25000);
		if (!off || !off.boxes.length) return false;
		boxes = off.boxes;
		ver = off.version || "";
	}

	let kMap = {};
	try {
		await fetchPriceMeta();          // 顺带把 kiandaoPricesV1 刷掉（自身已有负缓存）
		kMap = kiandaoPrices() || {};
	} catch (e) {}

	const map = buildPriceTable(boxes, kMap);
	if (!Object.keys(map).length) return false;
	try {
		uni.setStorageSync(PRICE_TABLE_KEY, { at: Date.now(), ver, map });
	} catch (e) { return false; }
	return true;
}

/** 查一个干员的价格：返回 {E1, E2, src} 或 null */
export function priceRow(boxId, name) {
	const t = readPriceTable();
	if (!t) return null;
	const key = String(boxId == null ? "" : boxId).trim() + "|" + String(name == null ? "" : name).trim();
	return t.map[key] || null;
}

export default { PRICE_TABLE_KEY, intPrice, readPriceTable, buildPriceTable, refreshPriceTable, priceRow };
