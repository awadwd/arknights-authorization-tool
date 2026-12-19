// utils/boxDataSync.js
//
// 盒号数据「增量更新」客户端引擎
// ---------------------------------------------------------------------------
// 与服务端 Cloudflare Functions 配合（自建 API）：
//   GET /api/box-data/manifest?light=1   → 只回版本号（约 200 字节），用于「有没有更新」
//   GET /api/box-data/manifest           → 回每个盒号的 8 位指纹（93 盒约 3KB）
//   GET /api/box-data/records?ids=a,b    → 只回变化盒号的完整记录（单次上限 500）
//
// 相比每次整包重下 Box_Id.json（约 158KB 且上游未压缩），
// 常态下「没有更新」时只花约 200 字节；「个别盒号更新」时只拉那几条。
//
// 设计原则：
//   1. 只做「增量」，不做「全量」。拿不到增量条件时一律返回 null，
//      由调用方回退到原有的多源完整包下载链，绝不影响既有逻辑。
//   2. 任一步失败即整体放弃（不产出半套数据），避免本地数据被写坏。
//   3. 缓存必须存「上游原始记录」——因为服务端指纹是按原始字段算的；
//      页面里清洗过的 arknightsData（数字被转成字符串）算出来必然对不上。
//      因此全量下载成功后需要调用 adopt(rawData, version) 回填原始数据。
// ---------------------------------------------------------------------------

import { invalidateKiandaoCache } from "@/utils/marketPrice.js";

export const SELF_HOSTED_BASE = "https://arknightsauthorizationseriesdata-editor.pages.dev";

const MANIFEST_URL = SELF_HOSTED_BASE + "/api/box-data/manifest";
const RECORDS_URL = SELF_HOSTED_BASE + "/api/box-data/records";

const CACHE_KEY = "boxSyncCacheV1"; // { version, savedAt, priceUpdatedAt, boxes: [原始记录] }
const CFG_KEY = "boxSyncEnabled";   // 允许用户/调试关闭（默认开）
const BATCH = 200;                  // 单次请求盒号数（服务端上限 500，留余量）
// 市价随时可能变，用户开着页面一整天也看不到新价，所以会话内也要定期重探一次
// （light 约 200 字节 + Price_Meta 约 200 字节，代价可以忽略）。
const PRICE_PROBE_MS = 10 * 60 * 1000;
// force（首页 onLoad / 定时器）也要有最小间隔：否则 onShow + onLoad + 定时器
// 三层叠起来，同一个探针会被打三四遍，纯粹给异常率刷数。
const FORCE_MIN_MS = 2 * 60 * 1000;

// ---------------------------------------------------------------------------
// 市价核对时间：字段名兼容几种历史写法，统一读出来用
//   现在唯一写入口是数据仓库根目录的 Price_Meta.json（见下方 fetchPriceMeta）
// ---------------------------------------------------------------------------
const PRICE_TIME_KEYS = [
	"market_priceUpdatetime", "market_priceUpdateTime", "market_price_update_time",
	"marketPriceUpdatetime", "marketPriceUpdateTime", "priceUpdatedAt", "price_updated_at"
];

export function readPriceTime(obj) {
	if (!obj || typeof obj !== "object") return "";
	for (const k of PRICE_TIME_KEYS) {
		const v = obj[k];
		if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
	}
	return "";
}

// ---------------------------------------------------------------------------
// 市价时间：现在只记一条总记录，放在数据仓库根目录的 Price_Meta.json
// ---------------------------------------------------------------------------
// 一轮抓取是全量覆盖，95 个盒子写的是同一个时间，所以时间不再按盒号分散在
// Box_Id.json 里，而是一条总记录：
//   { "market_priceUpdateTime": "2026-11-18T01:27:00.000Z", "updatedBy": "qiandao", "boxes": 95 }
// 语义是「市价最后一次被整轮核对」，不是「最后一次改价」——价格没变但确实核过了，
// 这个时间也会刷新。所以它只能用来提示「核对到哪一轮」，不能直接当成「有改价」。
//
// 取价顺序：① 自己的服务端接口 → ② 数据仓直连（服务端还没部署时兜底）。
//
// 为什么优先走服务端：jsDelivr 对 @main 有约 12 小时缓存，而且加 ?v= 也绕不过去
// （实测 cdn.jsdelivr.net 还是旧的、fastly/gcore 已经新了，纯粹看哪个边缘节点先刷）。
// 服务端只有 5 分钟缓存，还会顺手把价格表指纹一起返回，判断「要不要重拉整表」更准。
// 顺序按「微信 request 合法域名里真的有」排：we分析 的请求明细显示，
// raw.gitcode.com 是能通的；jsDelivr / raw.githubusercontent 在小程序里多半直接
// 600002（域名不在列表），排在后面，且被拉黑后就不再试。
const PRICE_META_URLS = [
	"https://raw.githubusercontent.com/awadwd/arknights-authorization-data/refs/heads/main/Price_Meta.json",
	"https://cdn.jsdelivr.net/gh/awadwd/arknights-authorization-data@main/Price_Meta.json",
	"https://fastly.jsdelivr.net/gh/awadwd/arknights-authorization-data@main/Price_Meta.json"
];

const PRICES_API = SELF_HOSTED_BASE + "/api/box-data/prices";

/**
 * 市价 / 价格表的联网策略（v2，专治「耗时均值」与「网络请求异常率」）
 * ---------------------------------------------------------------------------
 * 旧版的问题是「失败没有终点」：服务端接口一旦不通，就把 4 个 CDN 挨个串行试一遍，
 * 每个 8 秒超时，最坏 40 秒；而且失败结果不缓存，页面每次 onShow、每 10 分钟定时器
 * 都重来一遍。这些在小程序里全部计入「网络请求异常率」和页面耗时——指标是被自己拖垮的。
 *
 * 现在的规则：
 *   1. 成功结果缓存 5 分钟（原有行为）；
 *   2. 失败结果负缓存 3 分钟 —— 失败后 3 分钟内直接返回空串，不再发包；
 *   3. 同一时刻只允许一条在飞（in-flight 去重）；
 *   4. CDN 直连只在服务端不可用时才试，最多 2 个；整组失败后冷却 30 分钟。
 *      （raw/gitcode 在部分网络下是必失败的，反复试只会白刷异常率。）
 */
let _pmMem = { at: 0, time: "", failAt: 0 };
let _pmInflight = null;
let _cdnFailAt = 0;

const PM_OK_TTL = 5 * 60 * 1000;     // 成功后 5 分钟内复用
const PM_FAIL_TTL = 3 * 60 * 1000;   // 失败后 3 分钟内不再试
const CDN_FAIL_TTL = 30 * 60 * 1000; // CDN 整组失败后冷却 30 分钟

// 把千岛价格表落到本地。列表/搜索页同步读 kiandaoPricesV1 显示第三方价。
// 用「价格表指纹」判断要不要写：核对时间变了但一个价都没改时，没必要重写 15KB。
function applyPrices(prices, version, at) {
	if (!prices || typeof prices !== "object") return;
	try {
		const key = version || ("n" + Object.keys(prices).length);
		if (uni.getStorageSync("kiandaoPricesVer") === key) return;
		uni.setStorageSync("kiandaoPricesV1", prices);
		uni.setStorageSync("kiandaoPricesVer", key);
		if (at) uni.setStorageSync("kiandaoMetaTime", at);
		log("千岛价格表已更新，盒数 =", Object.keys(prices).length, "指纹 =", key);
		// 列表/搜索页自己有内存缓存，价格换了得让它立刻失效
		try { invalidateKiandaoCache(); } catch (e) {}
	} catch (e) {}
}

/**
 * 取市价核对时间 + 千岛价格表。带 5 分钟内存缓存，失败返回 ""。
 * @returns {Promise<string>} ISO 时间字符串，取不到就是空串
 */
export function fetchPriceMeta() {
	const now = Date.now();
	if (_pmMem.time && now - _pmMem.at < PM_OK_TTL) return Promise.resolve(_pmMem.time);
	if (_pmMem.failAt && now - _pmMem.failAt < PM_FAIL_TTL) return Promise.resolve("");
	if (_pmInflight) return _pmInflight;
	_pmInflight = _fetchPriceMeta(now)
		.catch(() => "")
		.then((t) => {
			_pmInflight = null;
			return t;
		});
	return _pmInflight;
}

async function _fetchPriceMeta(now) {
	// ① 服务端接口（自带边缘缓存，还会顺手返回 prices 指纹）
	const api = await requestJson(PRICES_API, 5000);
	if (api && api.ok) {
		const t = String(api.priceUpdatedAt || api.market_priceUpdateTime || "");
		if (t || api.prices) {
			applyPrices(api.prices, api.version || "", t);
			if (t) {
				_pmMem = { at: now, time: t, failAt: 0 };
				_cdnFailAt = 0;
				log("市价核对时间 =", t, "(服务端)");
				return t;
			}
		}
	}

	// ② CDN 直连兜底：只在服务端失败时试，且失败后冷却 30 分钟
	if (now - _cdnFailAt > CDN_FAIL_TTL) {
		for (const url of PRICE_META_URLS.slice(0, 2)) {
			const d = await requestJson(url, 5000);
			if (!d) continue;
			const t = readPriceTime(d);
			if (t) {
				_pmMem = { at: now, time: t, failAt: 0 };
				applyPrices(d.prices, "", t);
				log("市价核对时间 =", t, "(CDN 兜底)");
				return t;
			}
		}
		_cdnFailAt = Date.now();
	}

	_pmMem = { at: 0, time: "", failAt: now };
	log("Price_Meta 取不到，3 分钟内不再重试");
	return "";
}

// ---------------------------------------------------------------------------
// 「这次变化是不是只动了市价」
// ---------------------------------------------------------------------------
// 服务端 version = 所有盒号指纹的聚合 hash，而指纹**包含 market_price**、
// 只排除时间戳类字段。所以价格一变 version 必变，现有增量链路本来就能把新价拉下来。
// 这里要额外判断的是：变化的这几条记录，除了 market_price 和时间戳之外还有没有别的改动。
// 只有市价 → 首页按「市价已更新」轻提示；动了别的 → 走正常的「数据更新成功」。
const TIME_LIKE = {
	updatedAt: 1, updateTime: 1, lastModified: 1,
	market_priceUpdateTime: 1, market_priceUpdatetime: 1,
	market_price_update_time: 1, marketPriceUpdateTime: 1
};

function stripForPriceCompare(box) {
	const keys = Object.keys(box).filter((k) => !TIME_LIKE[k]).sort();
	const parts = [];
	for (const k of keys) {
		let v = box[k];
		if (v && typeof v === "object" && !Array.isArray(v)) {
			// characterN 里只剔掉 market_price，别的字段照常参与比较
			const c = {};
			Object.keys(v).sort().forEach((kk) => {
				if (kk !== "market_price") c[kk] = v[kk];
			});
			v = c;
		}
		parts.push(k + ":" + (v && typeof v === "object" ? JSON.stringify(v) : v));
	}
	return parts.join("|");
}

/** 两条记录除市价/时间戳外完全一致 → true */
export function isPriceOnlyChange(oldBox, newBox) {
	if (!oldBox || !newBox) return false;
	try {
		return stripForPriceCompare(oldBox) === stripForPriceCompare(newBox);
	} catch (e) {
		return false;
	}
}

// ---------------------------------------------------------------------------
// 指纹：必须与服务端 functions/api/_lib/boxData.js 完全一致，否则差异计算失效
// ---------------------------------------------------------------------------

export function hash(str) {
	let h = 0x811c9dc5;
	for (let i = 0; i < str.length; i++) {
		h ^= str.charCodeAt(i);
		h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
	}
	return ("00000000" + h.toString(16)).slice(-8);
}

export function fingerprint(box) {
	// 必须与服务端 functions/api/_lib/boxData.js 的 skip 完全一致：
	// 服务端把「市价核对时间」这类时间戳也剔出指纹，客户端少剔一个就会把
	// 「只是记了个时间」的盒号误判成有变化，导致每次都白拉一遍 records。
	const skip = {
		updatedAt: 1, updateTime: 1, lastModified: 1,
		market_priceUpdateTime: 1, market_priceUpdatetime: 1,
		market_price_update_time: 1, marketPriceUpdateTime: 1
	};
	const keys = Object.keys(box).filter((k) => !skip[k]).sort();
	const parts = [];
	for (const k of keys) {
		const v = box[k];
		if (v === null || v === undefined) {
			parts.push(k + ":");
		} else if (typeof v === "object") {
			parts.push(k + ":" + JSON.stringify(v));
		} else {
			parts.push(k + ":" + v);
		}
	}
	return parts.join("|");
}

function fpOf(box) {
	try {
		return hash(fingerprint(box));
	} catch (e) {
		return "";
	}
}

// ---------------------------------------------------------------------------
// 基础设施
// ---------------------------------------------------------------------------

function log(...a) {
	try {
		console.log("[boxDataSync]", ...a);
	} catch (e) {}
}

/** 本地/自定义数据源激活时，绝不允许联网 */
export function isEnabled() {
	try {
		if (uni.getStorageSync(CFG_KEY) === false) return false;
		const ds = uni.getStorageSync("dataSource");
		if (ds === "local" || ds === "custom") return false;
	} catch (e) {}
	return true;
}

export function setEnabled(v) {
	try {
		uni.setStorageSync(CFG_KEY, !!v);
	} catch (e) {}
}

/** 统一的请求：强制 text 再自行解析（真机 uni.request 会自动把 JSON 转成对象，统一处理更稳） */
// 「request 合法域名」没配的域名，调用会在十几毫秒内直接 fail（600002），
// 请求根本没发出去，却照样计入 we分析 的「发起失败率」。第一次被拒就记住，之后不再试。
const REQ_BANNED_KEY = "reqHostBanned";
const REQ_BLOCKED_RE = /not in domain|domain list|600002|url not in/i;
let _reqBanned = null;

function reqHostOf(u) {
	const m = String(u || "").match(/^https?:\/\/([^/?#]+)/i);
	return m ? m[1].toLowerCase() : "";
}

function reqBannedHosts() {
	if (_reqBanned) return _reqBanned;
	try {
		const raw = uni.getStorageSync(REQ_BANNED_KEY);
		_reqBanned = raw && typeof raw === "object" ? raw : {};
	} catch (e) {
		_reqBanned = {};
	}
	return _reqBanned;
}

const REQ_BAN_TTL = 7 * 24 * 60 * 60 * 1000;

function isReqHostBanned(u) {
	const h = reqHostOf(u);
	if (!h) return false;
	const at = reqBannedHosts()[h];
	if (!at) return false;
	return Date.now() - at < REQ_BAN_TTL;
}

function banReqHost(u) {
	const h = reqHostOf(u);
	if (!h) return;
	const map = reqBannedHosts();
	if (map[h]) return;
	map[h] = Date.now();
	try {
		uni.setStorageSync(REQ_BANNED_KEY, map);
	} catch (e) { /* ignore */ }
	log("域名不在 request 合法域名，已停止后续尝试：", h);
}

function requestJson(url, timeout) {
	if (isReqHostBanned(url)) return Promise.resolve(null);
	return new Promise((resolve) => {
		uni.request({
			url: url,
			method: "GET",
			timeout: timeout || 8000,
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
				if (REQ_BLOCKED_RE.test(msg)) banReqHost(url);
				resolve(null);
			}
		});
	});
}

function readCache() {
	try {
		const c = uni.getStorageSync(CACHE_KEY);
		if (c && typeof c === "object" && Array.isArray(c.boxes) && c.boxes.length) {
			return c;
		}
	} catch (e) {}
	return null;
}

function writeCache(c) {
	try {
		uni.setStorageSync(CACHE_KEY, c);
	} catch (e) {
		log("缓存写入失败（可能超出存储配额）", e);
	}
}

// ---------------------------------------------------------------------------
// 对外 API
// ---------------------------------------------------------------------------

/** 同步读取本地缓存的原始盒号数组；没有则返回 null */
export function peek() {
	const c = readCache();
	return c ? c.boxes : null;
}

export function getVersion() {
	const c = readCache();
	return c ? c.version || "" : "";
}

export function stats() {
	const c = readCache();
	return {
		enabled: isEnabled(),
		hasCache: !!c,
		version: c ? c.version : "",
		count: c ? (c.boxes || []).length : 0,
		savedAt: c ? c.savedAt : 0
	};
}

export function clear() {
	try {
		uni.removeStorageSync(CACHE_KEY);
		log("缓存已清空");
	} catch (e) {}
}

/**
 * 全量下载成功后回填「原始数据」，让下次启动能走增量。
 * 必须在页面清洗数据之前、用上游原始 rawData 调用。
 * @param {Array} rawBoxes 上游原始记录数组
 * @param {string} version 版本号（可空，空则下次会重新对齐）
 */
export function adopt(rawBoxes, version) {
	if (!Array.isArray(rawBoxes) || !rawBoxes.length) return false;
	try {
		writeCache({
			version: version || "",
			savedAt: Date.now(),
			boxes: rawBoxes
		});
		log("已回填原始数据，盒号数 =", rawBoxes.length, "版本 =", version || "(空)");
		return true;
	} catch (e) {
		return false;
	}
}

let _inflight = null;
let _memVersion = "";   // 会话内短路：同一次运行里版本没变就不再探版本
let _memAt = 0;

/**
 * 走增量路径取数据。
 * @returns {Promise<null | {data:Array, version:string, source:string, changed:number, fromCache:boolean}>}
 *          返回 null 表示「未能走增量」，调用方应回退到原有完整包下载。
 */
export function ensure(opts) {
	opts = opts || {};
	if (_inflight) return _inflight;
	_inflight = _run(opts).then(
		(r) => {
			_inflight = null;
			return r;
		},
		(e) => {
			_inflight = null;
			log("增量异常，降级完整包", e);
			return null;
		}
	);
	return _inflight;
}

async function _run(opts) {
	if (!isEnabled()) return null;

	const cache = readCache();
	// 没有任何本地原始数据 → 无从比对差异，交给完整包
	if (!cache) return null;

	// 会话内短路：同一版本且刚探过 → 直接返回缓存。force 也受 2 分钟最小间隔约束。
	const now = Date.now();
	const minGap = opts.force ? FORCE_MIN_MS : PRICE_PROBE_MS;
	if (_memVersion && _memVersion === cache.version && now - _memAt < minGap) {
		return {
			data: cache.boxes,
			version: cache.version,
			source: "增量·本次已校验",
			changed: 0,
			fromCache: true
		};
	}

	// 1) 版本探针 + 市价核对时间（两个都很小，并行取）
	const pair = await Promise.all([
		requestJson(MANIFEST_URL + "?light=1", 10000),
		fetchPriceMeta()
	]);
	const light = pair[0];
	if (!light || !light.ok || !light.version) {
		log("版本探针不可用，降级完整包");
		return null;
	}

	// 市价核对时间优先取 Price_Meta.json；取不到再退回 light 里的同名字段（老接口）
	const metaTime = pair[1] || readPriceTime(light);
	const cachePrice = cache.priceUpdatedAt || "";
	const priceChecked = !!metaTime && metaTime !== cachePrice;

	// 版本没变 → 指纹一致 → 价格必然没变（指纹是包含 market_price 的）。
	// 所以这时候 Price_Meta 变了只代表「又核对了一轮，但没改价」，只更新显示，不提醒。
	if (cache.version && cache.version === light.version) {
		cache.savedAt = Date.now();
		if (metaTime) cache.priceUpdatedAt = metaTime;
		writeCache(cache);
		_memVersion = light.version;
		_memAt = now;
		log(priceChecked ? "版本未变，仅市价核对时间刷新" : "版本未变，命中本地缓存", light.version);
		return {
			data: cache.boxes,
			version: light.version,
			source: priceChecked ? "增量·市价已核对" : "增量·无变化",
			changed: 0,
			priceChecked: priceChecked ? metaTime : "",
			fromCache: true
		};
	}

	if (priceChecked) {
		log("市价核对时间变化", cachePrice || "(空)", "->", metaTime);
	}

	// 2) 指纹清单
	const man = await requestJson(MANIFEST_URL, 15000);
	if (!man || !man.ok || !Array.isArray(man.items)) {
		log("指纹清单不可用，降级完整包");
		return null;
	}

	// 3) 与本地指纹比对
	const localFp = {};
	for (const b of cache.boxes) {
		if (!b || typeof b !== "object") continue;
		localFp[String(b.Box_id || "")] = fpOf(b);
	}
	const serverIds = [];
	const changedIds = [];
	for (const it of man.items) {
		if (!it || it.length < 2) continue;
		const id = String(it[0]);
		serverIds.push(id);
		if (localFp[id] !== it[1]) changedIds.push(id);
	}
	const removedIds = Object.keys(localFp).filter((id) => id && serverIds.indexOf(id) < 0);

	if (!changedIds.length && !removedIds.length) {
		cache.version = man.version;
		cache.savedAt = Date.now();
		const manPrice = readPriceTime(man) || metaTime;
		if (manPrice) cache.priceUpdatedAt = manPrice;
		writeCache(cache);
		_memVersion = man.version;
		_memAt = now;
		log("指纹全一致，无变化", man.version);
		return {
			data: cache.boxes,
			version: man.version,
			source: "增量·无变化",
			changed: 0,
			fromCache: true
		};
	}

	// 4) 分身拉变化记录（任一批失败 → 整体放弃，避免半套数据）
	// localBoxes 保留拉取前的本地版本，用来判断「这次到底改了什么」
	const localBoxes = {};
	const map = {};
	for (const b of cache.boxes) {
		if (!b || typeof b !== "object") continue;
		const id = String(b.Box_id || "");
		localBoxes[id] = b;
		map[id] = b;
	}

	let fetched = 0;
	for (let i = 0; i < changedIds.length; i += BATCH) {
		const batch = changedIds.slice(i, i + BATCH);
		const url = RECORDS_URL + "?ids=" + encodeURIComponent(batch.join(","));
		const rec = await requestJson(url, 20000);
		if (!rec || !rec.ok || !rec.records || typeof rec.records !== "object") {
			log("差异记录拉取失败，降级完整包", batch.length);
			return null;
		}
		for (const k in rec.records) {
			if (Object.prototype.hasOwnProperty.call(rec.records, k)) {
				map[k] = rec.records[k];
				fetched++;
			}
		}
	}

	for (const id of removedIds) delete map[id];

	// 5) 按服务端清单顺序重排，保证顺序稳定可复现
	const boxes = [];
	for (const id of serverIds) {
		if (map[id]) boxes.push(map[id]);
	}

	if (!boxes.length) {
		log("合并结果为空，降级完整包");
		return null;
	}

	// 逐条比对：变化的盒子里，除了 market_price / 时间戳还有没有别的改动
	let priceOnly = changedIds.length > 0 && !removedIds.length;
	if (priceOnly) {
		for (const id of changedIds) {
			if (!isPriceOnlyChange(localBoxes[id], map[id])) {
				priceOnly = false;
				break;
			}
		}
	}

	writeCache({
		version: man.version,
		savedAt: Date.now(),
		priceUpdatedAt: metaTime || readPriceTime(man) || cachePrice || "",
		boxes: boxes
	});
	_memVersion = man.version;
	_memAt = now;
	log("增量完成：更新", changedIds.length, "删除", removedIds.length, "结果", boxes.length);

	return {
		data: boxes,
		version: man.version,
		source: "增量(" + changedIds.length + "改" + removedIds.length + "删)",
		changed: changedIds.length + removedIds.length,
		// 只有市价动了（其他字段一模一样）→ 调用方按「市价更新」轻提示，不要弹「数据更新成功」
		priceOnly: priceOnly,
		// 这一轮市价核对时间（Price_Meta.json），页面拿去显示「市价核对: …」
		priceUpdatedAt: metaTime || "",
		fromCache: false
	};
}

export default {
	ensure,
	adopt,
	peek,
	getVersion,
	stats,
	clear,
	isEnabled,
	setEnabled,
	hash,
	fingerprint
};
