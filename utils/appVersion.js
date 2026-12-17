// utils/appVersion.js
//
// 服务端驱动的版本检查（GET /api/app/version）
// ---------------------------------------------------------------------------
// 为什么不用 wx.getUpdateManager 就够了：
//   1. 它只在冷启动时检查，拿不到「这次更新了什么」，提示只能是一句干巴巴的
//      「新版本已下载完成」；
//   2. 小程序发了新版本、用户还没冷启过，就完全感知不到；
//   3. 想推强制更新（低于某个版本必须升）它给不了。
//
// 所以版本信息由服务端下发，客户端只负责「比对 + 提示」，真正的升级动作
// 仍交给平台自己做（小程序 applyUpdate / Android 下载 apk）。
//
// 服务端数据长这样：
//   { ok, latest, minVersion, force, notes: [], releasedAt, apkUrl }
// latest 为空 = 服务端没配，直接跳过，绝不误报「有新版本」。

import { SELF_HOSTED_BASE } from "./boxDataSync.js";

const K_LAST_CHECK = "appVerCheckedAt";
const K_PROMPT_AT = "appVerPromptedAt"; // { version, at }
/** 同一台设备 6 小时内只回源一次；版本检查不该占启动预算 */
const CHECK_GAP = 6 * 60 * 60 * 1000;
/** 同一个版本 24 小时内只弹一次，避免每次冷启动都烦人 */
const PROMPT_GAP = 24 * 60 * 60 * 1000;

/** 当前运行环境的版本号；拿不到（开发版/体验版、H5）时返回空串 */
export function localVersionName() {
	// #ifdef MP-WEIXIN
	try {
		const info = typeof wx !== "undefined" && wx.getAccountInfoSync ? wx.getAccountInfoSync() : null;
		const mp = info && info.miniProgram;
		if (mp && mp.version) return String(mp.version);
		// 开发版 / 体验版在后台没有版本号，用环境名占位，只用于展示
		if (mp && mp.envVersion === "develop") return "开发版";
		if (mp && mp.envVersion === "trial") return "体验版";
	} catch (e) {
		/* 读不到就当没有 */
	}
	// #endif
	// #ifdef APP-PLUS
	try {
		if (typeof plus !== "undefined" && plus.runtime && plus.runtime.version) {
			return String(plus.runtime.version);
		}
	} catch (e) {}
	// #endif
	return "";
}

function parse(v) {
	return String(v || "")
		.trim()
		.replace(/^v/i, "")
		.split(/[.\-+]/)
		.map((x) => {
			const n = parseInt(x, 10);
			return Number.isFinite(n) ? n : 0;
		});
}

/**
 * 语义化比较：a > b 返回 1，a < b 返回 -1，相等 0。
 * 只比较数字段，`1.50.56` vs `1.50.56-beta` 视为相等（beta 不比正式版大）。
 */
export function compareVersion(a, b) {
	const x = parse(a);
	const y = parse(b);
	const n = Math.max(x.length, y.length);
	for (let i = 0; i < n; i++) {
		const l = x[i] || 0;
		const r = y[i] || 0;
		if (l > r) return 1;
		if (l < r) return -1;
	}
	return 0;
}

function platformParam() {
	let p = "";
	// #ifdef MP-WEIXIN
	p = "mp-weixin";
	// #endif
	// #ifdef APP-PLUS
	p = "android";
	// #endif
	return p;
}

function requestVersion() {
	return new Promise((resolve, reject) => {
		uni.request({
			url: SELF_HOSTED_BASE + "/api/app/version" + (platformParam() ? "?platform=" + platformParam() : ""),
			method: "GET",
			timeout: 6000,
			success: (res) => {
				let d = res.data;
				if (typeof d === "string") {
					try {
						d = JSON.parse(d);
					} catch (e) {
						return reject(new Error("bad json"));
					}
				}
				if (res.statusCode !== 200 || !d || d.ok === false) {
					return reject(new Error("http " + res.statusCode));
				}
				resolve(d);
			},
			fail: (e) => reject(e),
		});
	});
}

/**
 * 检查是否有新版本。
 * @param {{force?:boolean, silent?:boolean}} opts force=true 时忽略 6 小时节流（设置页手动检查用）
 * @returns {Promise<{hasUpdate:boolean, skipped?:string, local?:string, latest?:string,
 *                    minVersion?:string, force?:boolean, notes?:string[], releasedAt?:string}>}
 */
export async function checkAppVersion(opts) {
	const o = opts || {};
	const local = localVersionName();
	// 开发版/体验版没有可比对的版本号，不打扰
	if (!local || local === "开发版" || local === "体验版") {
		return { hasUpdate: false, skipped: "no-local-version", local };
	}

	if (!o.force) {
		try {
			const at = Number(uni.getStorageSync(K_LAST_CHECK) || 0);
			if (at && Date.now() - at < CHECK_GAP) {
				return { hasUpdate: false, skipped: "throttled", local };
			}
		} catch (e) {}
	}

	let d;
	try {
		d = await requestVersion();
	} catch (e) {
		return { hasUpdate: false, skipped: "request-failed", local };
	}
	try {
		uni.setStorageSync(K_LAST_CHECK, Date.now());
	} catch (e) {}

	const latest = String(d.latest || "").trim();
	if (!latest) return { hasUpdate: false, skipped: "not-configured", local };

	const minVersion = String(d.minVersion || "").trim();
	const notes = Array.isArray(d.notes) ? d.notes.filter(Boolean) : [];
	const belowMin = !!minVersion && compareVersion(local, minVersion) < 0;

	return {
		hasUpdate: compareVersion(local, latest) < 0,
		local,
		latest,
		minVersion,
		// 低于最低可用版本 或 后台打开强制开关，都不给「稍后」
		force: !!d.force || belowMin,
		notes,
		releasedAt: String(d.releasedAt || ""),
	};
}

/** 同一个版本 24 小时内是否已经弹过 */
export function alreadyPrompted(version) {
	try {
		const raw = uni.getStorageSync(K_PROMPT_AT);
		const o = raw && typeof raw === "object" ? raw : null;
		if (!o || o.version !== String(version || "")) return false;
		return Date.now() - Number(o.at || 0) < PROMPT_GAP;
	} catch (e) {
		return false;
	}
}

export function markPrompted(version) {
	try {
		uni.setStorageSync(K_PROMPT_AT, { version: String(version || ""), at: Date.now() });
	} catch (e) {}
}
