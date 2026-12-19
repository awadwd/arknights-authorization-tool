// utils/dataSources.js
//
// 数据源唯一事实来源（single source of truth）
// ---------------------------------------------------------------------------
// 以前每个页面各写一套 URL：首页、列表、搜索、扫码、设置……结果仓库地址一改，
// 七八个文件全要跟着改，还有几个漏掉了（指向已废弃的 arknights-authorization-data，
// 那个仓现在根本打不开），表现为「数据更新一天了客户端还是旧的」。
//
// 现在所有数据文件地址只在这里定义一次。
//
// 数据仓库：awadwd/arknights-authorization-data（main 分支根目录）
//   Box_Id.json          盒号 + 干员 + 参考价
//   Price_Meta.json      千岛第三方市价 + 整轮核对时间
//   searchWord.json      搜索词
//   guessNew_Box_Id.json 预测盒号
//   Version.json         知晓云 Version 表的镜像（公告 / 版本号，仅展示用）
//
// 源的「新鲜度」分三类：
//   ① 自动跟随仓库（auto=true）：GitHub 直连、jsDelivr。
//      仓库一合并就变，不需要人工推送任何东西。
//   ② 需要人工同步（auto=false）：自建接口。
//      它是自己手动部署的副本，天然滞后，所以排在后面。
//      （知晓云的 Version 表现在只用于「公告 / 版本号」展示，不再当数据源：
//       它给的 url 一直指向早已停更的 GitCode 仓，拿它下载只会得到旧数据。）
//   （原先还有个 GitCode 第三方镜像，实测停在 14KB 的旧数据上，且仓库里
//     已经是空文件，继续参与自动匹配只会把旧数据写回本地，已移除。）
//   ③ 本地 / 自定义：不联网。
//
// 判断「有没有更新」不再读 Version 表的版本号（那个只有人手动改才会变），
// 而是直接看文件本身的指纹：GitHub raw 走 HEAD 拿 ETag（几百字节），
// 变了才拉整包；拉下来再用内容指纹二次确认，避免 CDN 换 etag 但内容没变。
// ---------------------------------------------------------------------------

import { hash, fingerprint } from "./boxDataSync.js";

export const DATA_REPO = "awadwd/arknights-authorization-data";
export const DATA_BRANCH = "main";

const GH_BASE = "https://raw.githubusercontent.com/" + DATA_REPO + "/refs/heads/" + DATA_BRANCH;
// 开发版通道：同一个仓库的 dev 分支。审核机器人提的 PR 都合到 dev，
// 所以它比 main 更早拿到改动，也更早出错。
export const DEV_BRANCH = "dev";
const GH_DEV_BASE = "https://raw.githubusercontent.com/" + DATA_REPO + "/refs/heads/" + DEV_BRANCH;
const JSD_BASE = "https://cdn.jsdelivr.net/gh/" + DATA_REPO + "@" + DATA_BRANCH;
const JSD_FASTLY = "https://fastly.jsdelivr.net/gh/" + DATA_REPO + "@" + DATA_BRANCH;
// GitCode 上的中文镜像，由第三方仓库手动同步，可能长期滞后
const GITCODE_BASE = "https://raw.gitcode.com/huangjinzhou1/ArknightsAuthorization_Series/raw/main";
// 已废弃：该仓库已无法访问，仅保留常量用于把老用户存储里的旧 URL 认出来并纠正
export const LEGACY_MIRROR = "awadwd/ArknightsAuthorization_Series" + "-mirror";
export const LEGACY_GITCODE = "huangjinzhou1/ArknightsAuthorization_Series";

export const FILES = {
	box: "Box_Id.json",
	price: "Price_Meta.json",
	searchWord: "searchWord.json",
	guessBox: "guessNew_Box_Id.json",
	version: "Version.json"
};

/** 按文件名取各源地址 */
export function urlsFor(file) {
	return {
		github: GH_BASE + "/" + file,
		cdn: JSD_BASE + "/" + file,
		cdnFastly: JSD_FASTLY + "/" + file,
		gitcode: GITCODE_BASE + "/" + file
	};
}

export const BOX_URLS = urlsFor(FILES.box);

/** 常用快捷方式 */
export const SEARCH_WORD_URLS = urlsFor(FILES.searchWord);
export const GUESS_BOX_URLS = urlsFor(FILES.guessBox);
export const PRICE_META_URLS = [
	GH_BASE + "/" + FILES.price,
	JSD_BASE + "/" + FILES.price,
	JSD_FASTLY + "/" + FILES.price
];

/**
 * 数据源定义。顺序 = 「自动匹配」时的优先顺序。
 *   kind: 'raw' 文件直读 / 'api' 自建接口 / 'kc' 知晓云表
 *   auto: true 表示仓库一改就能拿到，不需要人工推送
 */
// 顺序即「自动匹配」的优先顺序。自建接口排第一的理由（2026-12-07 按 We分析 实测调整）：
//   · 它跟 main 是同一份数据（服务端每次现读仓库，5 分钟缓存），不存在「比仓库旧」；
//   · 它在 pages.dev 域下，已进微信 request 合法域名 —— 而 raw.githubusercontent /
//     cdn.jsdelivr 这两个域，一旦没配就 600002，请求发不出去也算一次失败，
//     这正是网络请求失败率 3.88% 的主要来源；
//   · 它支持增量（manifest + records?ids），常态下只花几百字节。
// 直连两个源保留在后面，作为「服务端挂了」时的兜底，不再作为默认首选。
export const SOURCES = [
	{
		id: "api",
		label: "自建接口",
		desc: "本项目自建 API，结构化增量下载",
		warning: "需要服务端已部署最新数据",
		kind: "api",
		auto: false,
		weak: false
	},
	{
		id: "github",
		label: "GitHub 源",
		desc: "直连数据仓库，合并即生效，无需手动推送",
		warning: "",
		kind: "raw",
		auto: true,
		url: BOX_URLS.github,
		weak: false
	},
	{
		id: "cdn",
		label: "CDN 源",
		desc: "jsDelivr 加速，国内访问更快",
		warning: "边缘缓存最长 12 小时，可能比 GitHub 慢一拍",
		kind: "raw",
		auto: true,
		url: BOX_URLS.cdn,
		weak: true
	}
];

export const SOURCE_IDS = SOURCES.map((s) => s.id);

/**
 * 开发版数据源。默认不参与，用户在设置页显式打开「开发版数据」才进队列，
 * 而且永远排在第一位（既然选了开发版，就是要最先拿最新改动）。
 */
export const DEV_SOURCE = {
	id: "dev",
	label: "开发版数据（dev）",
	desc: "紧跟 GitHub dev 分支，改动随推随到",
	warning: "开发版可能随时变动、数据未经核对",
	kind: "raw",
	auto: true,
	url: GH_DEV_BASE + "/" + FILES.box,
	weak: false,
	dev: true
};

const K_DEV = "devChannel";

/** 是否开启开发版通道（默认关） */
export function isDevChannel() {
	try {
		const v = uni.getStorageSync(K_DEV);
		return v === "" || v === null || v === undefined ? false : !!v;
	} catch (e) {
		return false;
	}
}

export function setDevChannel(on) {
	try {
		uni.setStorageSync(K_DEV, !!on);
	} catch (e) {}
}

/** 当前可用的全部源（开发版开启时多一个 dev，且排最前） */
export function listSources() {
	return isDevChannel() ? [DEV_SOURCE].concat(SOURCES) : SOURCES.slice();
}

export function getSource(id) {
	if (id === "dev") return DEV_SOURCE;
	for (const s of SOURCES) if (s.id === id) return s;
	return null;
}

// ---------------------------------------------------------------------------
// 读写设置
// ---------------------------------------------------------------------------

const K_ORDER = "dataSourceOrder";
const K_ORDER_FULL = "dataSourceOrderFull";
const K_AUTO = "autoSourcePick";

/** 自动匹配最新源（默认开） */
export function isAutoPick() {
	try {
		const v = uni.getStorageSync(K_AUTO);
		return v === "" || v === null || v === undefined ? true : !!v;
	} catch (e) {
		return true;
	}
}

export function setAutoPick(on) {
	try {
		uni.setStorageSync(K_AUTO, !!on);
	} catch (e) {}
}

/**
 * 下载尝试顺序。
 *   自动匹配开启 → 固定用内置优先顺序（用户排序被忽略，UI 里也禁止拖拽）
 *   关闭 → 用用户拖拽出来的顺序，缺的源按内置顺序补齐
 */
export function getOrder() {
	const dev = isDevChannel();
	const base = orderBase();
	return dev ? ["dev"].concat(base.filter((v) => v !== "dev")) : base;
}

function orderBase() {
	const auto = isAutoPick();
	if (auto) return SOURCE_IDS.slice();
	let saved = null;
	try {
		saved = uni.getStorageSync(K_ORDER_FULL);
		if (!Array.isArray(saved) || !saved.length) saved = uni.getStorageSync(K_ORDER);
	} catch (e) {}
	if (!Array.isArray(saved) || !saved.length) return SOURCE_IDS.slice();
	// 老版本存的是 server / domestic 这套 id，映射到新的，别让用户排序凭空丢失
	const alias = { server: "api", domestic: "cdn", gitcode: "cdn" };
	const valid = [];
	for (const v of saved) {
		const id = alias[v] || v;
		if (SOURCE_IDS.indexOf(id) >= 0 && valid.indexOf(id) < 0) valid.push(id);
	}
	const rest = SOURCE_IDS.filter((v) => valid.indexOf(v) < 0);
	return valid.concat(rest);
}

export function saveOrder(order) {
	try {
		const arr = (Array.isArray(order) ? order : []).filter((v) => SOURCE_IDS.indexOf(v) >= 0);
		uni.setStorageSync(K_ORDER_FULL, arr);
		uni.setStorageSync(K_ORDER, arr);
	} catch (e) {}
}

/** 当前「首选数据源」的 id（local/custom 由调用方另行判断） */
export function firstSourceId() {
	const o = getOrder();
	return o[0] || "github";
}

// ---------------------------------------------------------------------------
// 本地同步状态：{ stamp, source, etags:{}, at, count }
// ---------------------------------------------------------------------------

const K_STATE = "dataSyncStateV2";

export function readState() {
	try {
		const s = uni.getStorageSync(K_STATE);
		if (s && typeof s === "object") {
			return {
				stamp: s.stamp || "",
				source: s.source || "",
				etags: s.etags && typeof s.etags === "object" ? s.etags : {},
				at: s.at || 0,
				count: s.count || 0
			};
		}
	} catch (e) {}
	return { stamp: "", source: "", etags: {}, at: 0, count: 0 };
}

export function writeState(patch) {
	try {
		const cur = readState();
		const next = Object.assign({}, cur, patch || {});
		uni.setStorageSync(K_STATE, next);
		return next;
	} catch (e) {
		return readState();
	}
}

// ---------------------------------------------------------------------------
// 内容指纹：按 Box_id 排序后逐条算，跨源一致（同一份数据来自哪个源都相同）
// ---------------------------------------------------------------------------

export function stampOfBoxes(boxes) {
	if (!Array.isArray(boxes) || !boxes.length) return "";
	try {
		const map = {};
		for (const b of boxes) {
			if (!b || typeof b !== "object") continue;
			map[String(b.Box_id || "")] = b;
		}
		const ids = Object.keys(map).sort();
		const parts = [];
		for (const id of ids) parts.push(id + ":" + hash(fingerprint(map[id])));
		return hash(parts.join("|"));
	} catch (e) {
		return "";
	}
}

/** 大文件文本指纹：只在拿不到结构时兜底 */
export function stampOfText(text) {
	return hash(String(text || ""));
}

// ---------------------------------------------------------------------------
// 网络：HEAD 探针 + GET
// ---------------------------------------------------------------------------

const BLOCKED_RE = /not in domain|domain list|600002|url not in/i;

function headerOf(res, name) {
	const h = (res && res.header) || {};
	const low = name.toLowerCase();
	for (const k in h) {
		if (String(k).toLowerCase() === low) return h[k];
	}
	return "";
}

function normEtag(v) {
	// W/"abc" 与 "abc" 视为同一个；某些 CDN 会带 gzip 后缀
	return String(v || "").replace(/^W\//, "").replace(/"/g, "").split("-")[0].trim();
}

/**
 * 只取响应头，不下载 body。用来判断远端文件有没有变。
 * @returns {Promise<{ok:boolean, status:number, etag:string, size:number, blocked:boolean}>}
 */
export function headInfo(url, timeout) {
	return new Promise((resolve) => {
		uni.request({
			url,
			method: "HEAD",
			timeout: timeout || 6000,
			dataType: "text",
			success: (res) => {
				resolve({
					ok: res.statusCode >= 200 && res.statusCode < 400,
					status: res.statusCode,
					etag: normEtag(headerOf(res, "etag")),
					size: Number(headerOf(res, "content-length") || 0) || 0,
					blocked: false
				});
			},
			fail: (err) => {
				const msg = String((err && (err.errMsg || err.errno)) || "");
				resolve({ ok: false, status: 0, etag: "", size: 0, blocked: BLOCKED_RE.test(msg) });
			}
		});
	});
}

/** 拉文本（内部自己判 200 + 防 429） */
export function getTextFull(url, timeout) {
	return new Promise((resolve, reject) => {
		uni.request({
			url,
			method: "GET",
			timeout: timeout || 15000,
			dataType: "text",
			success: (res) => {
				if (res.statusCode === 200 && typeof res.data === "string" && res.data) {
					resolve({ text: res.data, etag: normEtag(headerOf(res, "etag")), size: res.data.length });
					return;
				}
				if (res.statusCode === 200 && res.data && typeof res.data === "object") {
					// 真机有时会直接给对象（JSON 自动解析）
					try {
						const t = JSON.stringify(res.data);
						resolve({ text: t, etag: normEtag(headerOf(res, "etag")), size: t.length });
						return;
					} catch (e) {}
				}
				reject(new Error("HTTP " + res.statusCode));
			},
			fail: (err) => reject(err)
		});
	});
}

export function getText(url, timeout) {
	return getTextFull(url, timeout).then((r) => r.text);
}

export function getJson(url, timeout) {
	return getText(url, timeout).then((t) => {
		const d = JSON.parse(t);
		if (d && typeof d === "object" && String(d.message || "").indexOf("429") >= 0) {
			throw new Error("429 Rate Limited");
		}
		return d;
	});
}

// ---------------------------------------------------------------------------
// 单源探测：只回答「这个源现在有没有比我本地更新的东西」
// ---------------------------------------------------------------------------

/**
 * @param {object} src SOURCES 里的一项
 * @param {object} state readState() 的结果
 * @returns {Promise<{id:string, ok:boolean, changed:boolean, etag:string, size:number, ms:number, reason:string}>}
 */
export async function probeSource(src, state) {
	const t0 = Date.now();
	const st = state || readState();
	const out = { id: src.id, ok: false, changed: false, etag: "", size: 0, ms: 0, reason: "" };

	if (!src) return out;

	// 「刚同步过」窗口：下载/增量只会写「这次用的那个源」的 ETag（见 handleDownloadSuccess），
	// 其他源的记账还停在旧值。若不认这个窗口，每次进首页都会因为「别的源指纹对不上」
	// 判出「发现数据更新」—— 更新完刷一次、重启一次又弹，就是这个原因。
	// 窗口内的差异不代表真有新数据：真有新版本会先被增量通道（ensure）拦下并 applied。
	const syncedFresh = st.at > 0 && Date.now() - st.at < 15 * 60 * 1000;

	if (src.kind === "api") {
		// 自建接口：light 探针只有版本号，200 字节
		try {
			const d = await getJson(apiBase() + "/api/box-data/manifest?light=1", 10000);
			if (d && d.ok && d.version) {
				out.ok = true;
				out.etag = "api:" + d.version;
				// 记账里 etags.api 存的是带前缀的 "api:<version>"（见 handleDownloadSuccess），
				// 这里以前拿裸 version 去比，永远不相等 → 每次都判「发现数据更新」，
				// 下拉刷新刷一次弹一次，更新完再刷照样弹。比较前统一剥掉前缀。
				const prev = String(st.etags.api || "").replace(/^api:/, "");
				out.changed = String(d.version) !== prev;
				out.reason = "manifest";
			} else {
				out.reason = "no-version";
			}
		} catch (e) {
			out.reason = "fail";
		}
		out.ms = Date.now() - t0;
		return out;
	}

	if (src.kind === "kc") {
		// 知晓云：版本表。这里只用于「发现公告/版本变化」，不代表数据文件变了，
		// 因此 changed 永远为 false —— 真正的判定交给文件指纹。
		return out;
	}

	// raw：先用 HEAD 拿 ETag，拿不到再退回整包 GET（拿内容指纹）
	const head = await headInfo(src.url, 8000);
	if (head.ok && head.etag) {
		out.ok = true;
		out.etag = head.etag;
		out.size = head.size;
		out.changed = head.etag !== String(st.etags[src.id] || "") && !syncedFresh;
		out.reason = "etag";
		out.ms = Date.now() - t0;
		return out;
	}
	if (head.blocked) {
		out.reason = "blocked";
		out.ms = Date.now() - t0;
		return out;
	}
	// HEAD 不被支持（个别 CDN / 某些小程序基础库）：直接拉一次算指纹。
	// etag 规则必须和 fetchBoxData 完全一致，否则下载完再探测永远判「变了」。
	try {
		const full = await getTextFull(src.url, 15000);
		out.ok = true;
		out.etag = full.etag || ("body:" + stampOfText(full.text));
		out.size = full.size;
		out.changed = out.etag !== String(st.etags[src.id] || "") && !syncedFresh;
		out.reason = "body";
	} catch (e) {
		out.reason = "fail";
	}
	out.ms = Date.now() - t0;
	return out;
}

/** 并发探测多个源，按 ms 升序返回（快的先用） */
export async function probeAll(ids, state, concurrency) {
	const ids0 = (Array.isArray(ids) && ids.length) ? ids : listSources().map((s) => s.id);
	const list = ids0.map(getSource).filter(Boolean);
	const st = state || readState();
	const results = [];
	const limit = concurrency || 3;
	let cursor = 0;

	async function worker() {
		while (cursor < list.length) {
			const i = cursor++;
			const r = await probeSource(list[i], st);
			results.push(r);
		}
	}
	const workers = [];
	for (let i = 0; i < Math.min(limit, list.length); i++) workers.push(worker());
	await Promise.all(workers);

	// 保持「优先顺序」而不是响应速度：自动匹配要的是最新，不是最快
	const orderIndex = {};
	ids0.forEach((id, i) => { orderIndex[id] = i; });
	results.sort((a, b) => (orderIndex[a.id] || 0) - (orderIndex[b.id] || 0));
	return results;
}

export function apiBase() {
	// 与 boxDataSync.SELF_HOSTED_BASE 保持一致；这里不 import 是为了避免循环依赖
	return "https://arknightsauthorizationseriesdata-editor.pages.dev";
}

// ---------------------------------------------------------------------------
// 从某个源把整包数据拿下来
// ---------------------------------------------------------------------------

/**
 * @returns {Promise<{data:Array, etag:string, source:string, url:string}>}
 */
export async function fetchBoxData(src) {
	if (!src) throw new Error("unknown source");
	if (src.kind === "api") {
		const d = await getJson(apiBase() + "/api/box-data/records?all=1", 30000);
		if (d && d.records && typeof d.records === "object") {
			const arr = Object.keys(d.records).map((k) => d.records[k]);
			if (arr.length) {
				return { data: arr, etag: "api:" + (d.version || stampOfBoxes(arr)), source: src.label, url: src.url };
			}
		}
		throw new Error("api empty");
	}

	const full = await getTextFull(src.url, 20000);
	let data;
	try {
		data = JSON.parse(full.text);
	} catch (e) {
		throw new Error("bad json");
	}
	if (!Array.isArray(data) || !data.length) throw new Error("empty data");
	// etag 必须与 probeSource 同格式：优先 HTTP ETag，没有才用内容指纹。
	// 否则「下载时存 body:xxx、探测时算 ETag」，两边永远不相等，每次检查都判有更新。
	return { data, etag: full.etag || ("body:" + stampOfText(full.text)), source: src.label, url: src.url };
}

// ---------------------------------------------------------------------------
// 把任意历史 URL 纠正到当前仓库（老版本存进 storage 的 dataUrl 可能是废弃地址）
// ---------------------------------------------------------------------------

export function normalizeUrl(url) {
	const u = String(url || "");
	if (!u) return "";
	if (u.indexOf(LEGACY_MIRROR) >= 0) return BOX_URLS.github;
	if (u.indexOf(LEGACY_GITCODE) >= 0) return BOX_URLS.github;
	return u;
}

export default {
	DATA_REPO,
	SOURCES,
	SOURCE_IDS,
	DEV_SOURCE,
	FILES,
	BOX_URLS,
	urlsFor,
	getSource,
	getOrder,
	saveOrder,
	firstSourceId,
	isAutoPick,
	setAutoPick,
	isDevChannel,
	setDevChannel,
	listSources,
	readState,
	writeState,
	stampOfBoxes,
	stampOfText,
	headInfo,
	getText,
	getTextFull,
	getJson,
	probeSource,
	probeAll,
	fetchBoxData,
	normalizeUrl,
	apiBase
};
