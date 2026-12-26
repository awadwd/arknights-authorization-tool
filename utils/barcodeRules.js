// 条码规则校验 & 数据仓查重（客户端提交反馈前拦截）
//
// 规则与数据仓现有条码保持一致：13 位纯数字 + EAN-13 校验位。
// 查重范围：数据仓所有盒的 barcode / barcodes（本地原始缓存 + 服务端全量接口）。
//
// 注意：文案里的「数据仓」= awadwd/arknights-authorization-data 的 Box_Id.json。

import { peek, SELF_HOSTED_BASE } from "@/utils/boxDataSync.js";

const STORAGE_KEY = "barcodeKnownV1";
const MEM_TTL = 5 * 60 * 1000;

export function normalizeBarcode(v) {
	return String(v == null ? "" : v).trim();
}

/** EAN-13 校验：13 位数字，奇数位 ×1、偶数位 ×3，校验位补齐 */
export function isValidEan13(code) {
	const s = normalizeBarcode(code);
	if (!/^\d{13}$/.test(s)) return false;
	let sum = 0;
	for (let i = 0; i < 12; i++) {
		sum += (s.charCodeAt(i) - 48) * (i % 2 === 0 ? 1 : 3);
	}
	const check = (10 - (sum % 10)) % 10;
	return check === s.charCodeAt(12) - 48;
}

/** 只校验格式，返回 "" 表示合格，否则返回给用户看的原因 */
export function barcodeFormatError(code) {
	const c = normalizeBarcode(code);
	if (!c) return "请先填写条码";
	if (!/^\d+$/.test(c)) return "条码只能包含数字（当前含其他字符）";
	if (c.length !== 13) return "条码应为 13 位数字（当前 " + c.length + " 位）";
	if (!isValidEan13(c)) return "条码校验位不正确，请核对数字或重新扫描";
	return "";
}

/** 从一组盒记录里汇总 { 条码: 盒号 } */
export function collectKnownBarcodes(boxes) {
	const map = {};
	if (!Array.isArray(boxes)) return map;
	for (let i = 0; i < boxes.length; i++) {
		const box = boxes[i];
		if (!box || typeof box !== "object") continue;
		const id = String(box.Box_id || box.boxId || box.id || "").trim();
		const push = (raw) => {
			const c = normalizeBarcode(raw);
			if (c && !map[c]) map[c] = id;
		};
		if (box.barcode) push(box.barcode);
		if (Array.isArray(box.barcodes)) {
			for (let j = 0; j < box.barcodes.length; j++) push(box.barcodes[j]);
		}
	}
	return map;
}

function mergeMaps(target, src) {
	if (!src) return target;
	const keys = Object.keys(src);
	for (let i = 0; i < keys.length; i++) {
		if (!target[keys[i]]) target[keys[i]] = src[keys[i]];
	}
	return target;
}

/** 同步拿本地已知条码（原始缓存 > arknightsData > 上次服务端缓存） */
export function getKnownBarcodesSync() {
	const map = {};
	try {
		const raw = peek();
		if (Array.isArray(raw) && raw.length) mergeMaps(map, collectKnownBarcodes(raw));
	} catch (e) {}
	try {
		let arknightData = uni.getStorageSync("arknightsData");
		if (!arknightData) {
			const s = uni.getStorageSync("arknightsDataString");
			if (s) {
				try { arknightData = JSON.parse(s); } catch (e) {}
			}
		}
		const list = Array.isArray(arknightData) ? arknightData : Object.values(arknightData || {});
		if (list.length) mergeMaps(map, collectKnownBarcodes(list));
	} catch (e) {}
	try {
		const cached = uni.getStorageSync(STORAGE_KEY);
		if (cached && cached.map && typeof cached.map === "object") mergeMaps(map, cached.map);
	} catch (e) {}
	return map;
}

let _mem = null;
let _memAt = 0;

/** 拉服务端全量盒号（整包 records 含条码），失败返回空对象不抛错 */
export function fetchKnownBarcodes(force) {
	const now = Date.now();
	if (!force && _mem && now - _memAt < MEM_TTL) return Promise.resolve(_mem);
	return new Promise((resolve) => {
		let settled = false;
		const done = (val) => {
			if (settled) return;
			settled = true;
			resolve(val || {});
		};
		try {
			uni.request({
				url: SELF_HOSTED_BASE + "/api/box-data/records?all=1",
				method: "GET",
				timeout: 15000,
				success: (res) => {
					let d = res && res.data;
					if (typeof d === "string") {
						try { d = JSON.parse(d); } catch (e) { d = null; }
					}
					const recs = d && d.records;
					let map = {};
					if (recs && typeof recs === "object") {
						const list = Array.isArray(recs) ? recs : Object.values(recs);
						map = collectKnownBarcodes(list);
					}
					if (Object.keys(map).length) {
						_mem = map;
						_memAt = Date.now();
						try { uni.setStorageSync(STORAGE_KEY, { savedAt: _memAt, map }); } catch (e) {}
					}
					done(map);
				},
				fail: () => done({})
			});
		} catch (e) {
			done({});
		}
	});
}

/** 本地 + 服务端合并后的全量条码表 */
export async function getKnownBarcodes() {
	const map = getKnownBarcodesSync();
	const remote = await fetchKnownBarcodes(false);
	mergeMaps(map, remote);
	return map;
}

/**
 * 校验「新增条码」：格式必须合规，且不能是数据仓里已有的条码。
 * @param {string|string[]} codes
 * @returns {Promise<{ok:boolean, code?:string, message?:string}>}
 */
export async function validateNewBarcodes(codes) {
	const list = (Array.isArray(codes) ? codes : [codes])
		.map(normalizeBarcode)
		.filter(Boolean);
	if (!list.length) return { ok: true };

	// 1) 格式
	for (let i = 0; i < list.length; i++) {
		const msg = barcodeFormatError(list[i]);
		if (msg) return { ok: false, code: list[i], message: msg };
	}

	// 2) 本次填写内部去重
	for (let i = 0; i < list.length; i++) {
		if (list.indexOf(list[i]) !== i) {
			return { ok: false, code: list[i], message: "条码 " + list[i] + " 重复填写，保留一个即可" };
		}
	}

	// 3) 数据仓查重
	const known = await getKnownBarcodes();
	if (!Object.keys(known).length) {
		return { ok: false, message: "暂时无法联网校验条码是否重复，请检查网络后重试" };
	}
	for (let i = 0; i < list.length; i++) {
		const c = list[i];
		if (known[c]) {
			return {
				ok: false,
				code: c,
				message: "条码 " + c + " 已被盒号「" + known[c] + "」收录，不能重复提交"
			};
		}
	}
	return { ok: true };
}

/** 只校验格式（用于「条码对应错误」这类条码本来就已收录的反馈） */
export function validateBarcodeFormat(code) {
	const msg = barcodeFormatError(code);
	if (msg) return { ok: false, code: normalizeBarcode(code), message: msg };
	return { ok: true };
}
