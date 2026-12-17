// 自建 API 回落层
// 用法：在 knowCloudRequest 开头先 await fetchSelfHosted(tableName, options)
//        返回非 null 即命中自建接口；返回 null 则调用方继续走原知晓云逻辑。
//
// ⚠️ SELF_HOSTED_BASE 需替换为你的 Cloudflare Pages 实际部署地址
//    （在 Cloudflare 控制台 Pages 项目里查看，形如 https://<project>.pages.dev）
//    并已将该域名加入微信公众平台「request 合法域名」白名单。
//
// ── 2026-12-07 本地缓存 ─────────────────────────────────────────────────────
// We分析实测：kc/Version 单日被调 244 次、单次 1197ms（跨境到 pages.dev 的
// TCP+TLS 往返占了大头），kc 五项合计占首页总耗时 65%。而这些表几分钟才变一次，
// 同一次会话反复进首页完全没必要每次都问服务端。
// 这里加一层带 TTL 的本地持久缓存：命中就一点网络都不走，冷启动也只在
// 首次真正请求一次。下拉刷新等需要看最新值时传 { noCache: true }。

export const SELF_HOSTED_BASE = "https://arknightsauthorizationseriesdata-editor.pages.dev";

// 配置 / 版本类 5 分钟；公告类 2 分钟（新公告不至于压太久）
const LOCAL_TTL_CONFIG = {
	Version: 300000,
	SearchWord_Version: 300000,
	Guess_Version: 300000,
	AiToolsConfig: 300000
};
const LOCAL_TTL_DEFAULT = 120000;
const LOCAL_PREFIX = "kcsh:";

function localTtlOf(tableName) {
	return LOCAL_TTL_CONFIG[tableName] || LOCAL_TTL_DEFAULT;
}

function readLocal(key) {
	try {
		const raw = uni.getStorageSync(key);
		if (!raw) return null;
		const box = typeof raw === "string" ? JSON.parse(raw) : raw;
		if (!box || !box.at || !box.data) return null;
		if (Date.now() - box.at > (box.ttl || LOCAL_TTL_DEFAULT)) {
			try { uni.removeStorageSync(key); } catch (e) {}
			return null;
		}
		return box.data;
	} catch (e) {
		return null;
	}
}

function writeLocal(key, data, ttl) {
	try {
		const body = JSON.stringify({ at: Date.now(), ttl: ttl, data: data });
		// 单 key 上限 1MB：超了直接放弃缓存，绝不影响主流程
		if (body.length > 900 * 1024) return;
		uni.setStorageSync(key, body);
	} catch (e) {}
}

/** 清掉 kc 本地缓存（下拉刷新 / 手动检查更新时用） */
export function clearKcLocalCache(tableName) {
	try {
		const info = uni.getStorageInfoSync();
		const keys = (info && info.keys) || [];
		const matchPrefix = tableName ? LOCAL_PREFIX + tableName + ":" : LOCAL_PREFIX;
		keys.forEach(function (k) {
			if (String(k).indexOf(matchPrefix) === 0) {
				try { uni.removeStorageSync(k); } catch (e) {}
			}
		});
	} catch (e) {}
}

export async function fetchSelfHosted(tableName, options = {}) {
	const data = (options && options.data) || null;
	const params = [];
	if (data) {
		Object.keys(data).forEach((key) => {
			params.push(`${encodeURIComponent(key)}=${encodeURIComponent(data[key])}`);
		});
	}
	const qs = params.length ? "?" + params.join("&") : "";
	const cacheKey = LOCAL_PREFIX + tableName + ":" + qs;
	const ttl = localTtlOf(tableName);

	// ① 本地缓存命中：直接返回，0 网络
	if (!(options && options.noCache)) {
		const hit = readLocal(cacheKey);
		if (hit) return hit;
	}

	// ② 没命中才走自建接口
	try {
		const url = `${SELF_HOSTED_BASE}/api/kc/${encodeURIComponent(tableName)}${qs}`;
		const res = await uni.request({
			url,
			method: "GET",
			// 自建接口只做「快路径」：6 秒拿不到就交给知晓云，
			// 15 秒会把首页 onLoad 的 5 个请求串成 75 秒，直接拉高页面耗时。
			timeout: 6000
		});
		if (res.statusCode === 200 && res.data && Array.isArray(res.data.objects)) {
			// 空数组按「未命中」处理：自建 API 对未收录的表名会返回 {"objects":[]}，
			// 若当成命中会阻断向知晓云的回落，表现为「明明有数据却取到空」。
			if (res.data.objects.length === 0) return null;
			writeLocal(cacheKey, res.data, ttl);
			return res.data;
		}
		return null;
	} catch (e) {
		return null;
	}
}
