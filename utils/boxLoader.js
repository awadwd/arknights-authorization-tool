// utils/boxLoader.js
//
// 整包盒号数据的「唯一联网入口」。
// ---------------------------------------------------------------------------
// 背景（We分析 2026-12-06 实测）：
//   · 网络请求发起失败 138 次 / 3.88%，其中 126 次是直连
//     cdn.jsdelivr.net 与 raw.githubusercontent.com 的 Box_Id.json（64 + 62）；
//   · 这两个域在微信「request 合法域名」里不一定配了，没配就直接 600002，
//     请求根本没发出去也算一次失败 —— 每台新设备首启就固定贡献几条；
//   · 而自建接口 /api/box-data/records?all=1 已在服务端做了边缘缓存（60s），
//     同一个 colo 命中只要十几毫秒，比跨境拉 158KB 整包稳得多。
//
// 于是把「要整包」这件事收敛到这里，顺序固定为：
//   ① 本地原始缓存（boxDataSync.peek）—— 0 网络，秒开
//   ② 自建接口 records?all=1            —— 边缘缓存，走已配好的 pages.dev 域
//   ③ 多源兜底（jsDelivr / GitHub raw）—— 只在自建接口也挂了时才会发生，
//      且会尊重 reqHost 黑名单（不在合法域名里的域不会反复试）
//
// 调用方只需：
//   const r = await loadBoxes();          // { data, source, fromCache }
//   const r = await loadBoxes({ force:true })  // 强制跳过本地缓存
// ---------------------------------------------------------------------------

import { SELF_HOSTED_BASE, peek, adopt } from "./boxDataSync.js";

const RECORDS_ALL = SELF_HOSTED_BASE + "/api/box-data/records?all=1";

// 兜底源：只在自建接口失败时才用。jsDelivr 排前面 —— 它至少是正规 CDN，
// 比 raw.githubusercontent 在国内的可达性高；两个都失败就认输，不再往下串。
const FALLBACK_URLS = [
	"https://cdn.jsdelivr.net/gh/awadwd/arknights-authorization-data@main/Box_Id.json",
	"https://raw.githubusercontent.com/awadwd/arknights-authorization-data/refs/heads/main/Box_Id.json"
];

// 已被「request 合法域名」拒绝过的域，7 天内不再试（与 boxDataSync 同一份记录）
const REQ_BANNED_KEY = "reqHostBanned";
const REQ_BLOCKED_RE = /not in domain|domain list|600002|url not in/i;
const REQ_BAN_TTL = 7 * 24 * 60 * 60 * 1000;

function hostOf(u) {
	const m = String(u || "").match(/^https?:\/\/([^/?#]+)/i);
	return m ? m[1].toLowerCase() : "";
}

function bannedMap() {
	try {
		const raw = uni.getStorageSync(REQ_BANNED_KEY);
		return raw && typeof raw === "object" ? raw : {};
	} catch (e) {
		return {};
	}
}

function isBanned(u) {
	const h = hostOf(u);
	if (!h) return false;
	const at = bannedMap()[h];
	return !!at && Date.now() - at < REQ_BAN_TTL;
}

function ban(u) {
	const h = hostOf(u);
	if (!h) return;
	try {
		const map = bannedMap();
		if (map[h]) return;
		map[h] = Date.now();
		uni.setStorageSync(REQ_BANNED_KEY, map);
	} catch (e) {}
}

function reqJson(url, timeout) {
	return new Promise((resolve) => {
		uni.request({
			url: url,
			method: "GET",
			timeout: timeout || 12000,
			dataType: "text",
			success: (res) => {
				if (res.statusCode !== 200) {
					resolve(null);
					return;
				}
				let d = res.data;
				if (typeof d === "string") {
					try {
						d = JSON.parse(d);
					} catch (e) {
						resolve(null);
						return;
					}
				}
				resolve(d && typeof d === "object" ? d : null);
			},
			fail: (err) => {
				const msg = String((err && (err.errMsg || err.errno)) || "");
				if (REQ_BLOCKED_RE.test(msg)) ban(url);
				resolve(null);
			}
		});
	});
}

/** records?all=1 → 数组（保持服务端下发顺序，即 Box_Id.json 原始顺序） */
async function fromApi() {
	const d = await reqJson(RECORDS_ALL, 25000);
	if (!d || !d.ok || !d.records || typeof d.records !== "object") return null;
	const keys = Object.keys(d.records);
	if (!keys.length) return null;
	const arr = [];
	for (let i = 0; i < keys.length; i++) arr.push(d.records[keys[i]]);
	return { data: arr, version: String(d.version || "") };
}

/** 兜底：jsDelivr → raw，任一成功即返回 */
async function fromFallback() {
	for (let i = 0; i < FALLBACK_URLS.length; i++) {
		const url = FALLBACK_URLS[i];
		if (isBanned(url)) continue;
		const d = await reqJson(url, 15000);
		if (Array.isArray(d) && d.length) return d;
	}
	return null;
}

/**
 * 拿整包盒号数据。
 * @param {object} opts { force:boolean 跳过本地缓存, preferCache:boolean 只要本地 }
 * @returns {Promise<null | {data:Array, source:string, fromCache:boolean}>}
 */
export async function loadBoxes(opts) {
	opts = opts || {};

	// ① 本地原始缓存
	if (!opts.force) {
		const cached = peek();
		if (Array.isArray(cached) && cached.length) {
			return { data: cached, source: "本地缓存", fromCache: true };
		}
	}

	// ② 自建接口（走已配置的 pages.dev，边缘缓存命中极快）
	const api = await fromApi();
	if (api) {
		// 回填原始记录，让下次启动能直接命中「①」，也让增量引擎有比对基准
		try { adopt(api.data, api.version); } catch (e) {}
		return { data: api.data, source: "自建接口", fromCache: false };
	}

	// ③ 兜底
	const fb = await fromFallback();
	if (fb) {
		try { adopt(fb, ""); } catch (e) {}
		return { data: fb, source: "CDN 兜底", fromCache: false };
	}

	return null;
}

/** 只读本地缓存，不联网（页面首帧用） */
export function peekBoxes() {
	const c = peek();
	return Array.isArray(c) && c.length ? c : null;
}

export default { loadBoxes, peekBoxes };
