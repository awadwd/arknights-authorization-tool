/**
 * 微信小程序「一键填微信昵称」能力的探针与降级。
 *
 * 为什么需要这个文件（2026-12 实测）
 * ------------------------------------------------------------------
 * input type="nickname" 依赖小程序后台「用户隐私保护指引」里声明了「昵称」这一 scope。
 * 没声明时，组件内部调用 wx.showNicknameAccessory 会直接失败：
 *     showNicknameAccessory:fail api scope is not declared in the privacy agreement, errno:112
 * 这个失败不走任何 input 事件（focus / blur / nicknamereview 都不带错误信息），
 * 页面侧完全看不到 —— 表现就是「点了按钮，键盘上方却没有『微信昵称』这一项」，
 * 用户以为按钮坏了。只有 console.error 里能看到这条错误，所以这里做两件事：
 *   1. 包装 console.error，把这类错误派发给订阅者，页面就能改成「不可用」的明确文案；
 *   2. 聚焦之前先走一遍隐私授权（wx.getPrivacySetting + wx.requirePrivacyAuthorize），
 *      用户还没同意隐私协议时先把协议弹出来 —— 这一步能救回「协议没同意」那部分人，
 *      但救不了「后台压根没声明 scope」那一类，那种只能去公众平台补声明。
 */

const PRIVACY_ERR_RE = /showNicknameAccessory|errno:\s*112|not declared in the privacy agreement/i;

const listeners = [];

/** 把任意 console.error 参数拼成可匹配的字符串（对象优先取 errMsg） */
function stringifyArgs(args) {
	let out = '';
	for (let i = 0; i < args.length; i++) {
		const a = args[i];
		if (a == null) continue;
		if (typeof a === 'string') { out += ' ' + a; continue; }
		if (typeof a === 'object') {
			const msg = a.errMsg || a.message || a.msg;
			if (msg) out += ' ' + String(msg);
			try { out += ' ' + JSON.stringify(a); } catch (e) {}
			continue;
		}
		out += ' ' + String(a);
	}
	return out;
}

function notify() {
	listeners.slice().forEach((fn) => {
		try { fn(); } catch (e) {}
	});
}

/**
 * 安装全局错误钩子（幂等，多页面重复调用只会装一次）。
 * 用 globalThis 打标，避免热重载时把 console.error 包成多层。
 */
export function installNicknameErrorHook() {
	// #ifdef MP-WEIXIN
	const g = typeof globalThis !== 'undefined' ? globalThis : null;
	if (!g || g.__mpNicknameHookInstalled) return;
	if (typeof console === 'undefined' || typeof console.error !== 'function') return;
	g.__mpNicknameHookInstalled = true;
	const raw = console.error.bind(console);
	console.error = function (...args) {
		try {
			if (listeners.length && PRIVACY_ERR_RE.test(stringifyArgs(args))) notify();
		} catch (e) {}
		return raw.apply(null, args);
	};
	// #endif
}

/**
 * 订阅「昵称能力不可用」事件，返回取消订阅函数。
 */
export function watchNicknameUnavailable(fn) {
	installNicknameErrorHook();
	// #ifndef MP-WEIXIN
	return () => {};
	// #endif
	// #ifdef MP-WEIXIN
	listeners.push(fn);
	return () => {
		const i = listeners.indexOf(fn);
		if (i > -1) listeners.splice(i, 1);
	};
	// #endif
}

/**
 * 拿基础库版本。
 * uni.getSystemInfoSync 在微信端已经 deprecated（控制台会刷警告），
 * 优先用 wx.getAppBaseInfo，拿不到再退回旧接口。
 */
export function getSdkVersion() {
	// #ifdef MP-WEIXIN
	try {
		if (typeof wx !== 'undefined' && typeof wx.getAppBaseInfo === 'function') {
			const info = wx.getAppBaseInfo() || {};
			if (info.SDKVersion) return String(info.SDKVersion);
		}
	} catch (e) {}
	// #endif
	try {
		return String((uni.getSystemInfoSync() || {}).SDKVersion || '');
	} catch (e) {
		return '';
	}
}

/** 版本号比较：a >= b 返回 true */
export function sdkAtLeast(sdk, target) {
	const pa = String(sdk || '').split('.').map((n) => parseInt(n, 10) || 0);
	const pb = String(target || '').split('.').map((n) => parseInt(n, 10) || 0);
	for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
		const x = pa[i] || 0;
		const y = pb[i] || 0;
		if (x > y) return true;
		if (x < y) return false;
	}
	return true;
}

/**
 * 确保隐私协议已授权（需要时弹系统授权框）。
 * resolve(true)  = 已授权 / 无需授权
 * resolve(false) = 用户拒绝
 * 基础库不支持时按 true 处理，不阻塞主流程。
 */
export function ensurePrivacyAuthorized() {
	// #ifndef MP-WEIXIN
	return Promise.resolve(true);
	// #endif
	// #ifdef MP-WEIXIN
	return new Promise((resolve) => {
		if (typeof wx === 'undefined' || typeof wx.getPrivacySetting !== 'function') {
			resolve(true);
			return;
		}
		wx.getPrivacySetting({
			success: (res) => {
				if (!res || !res.needAuthorization) { resolve(true); return; }
				if (typeof wx.requirePrivacyAuthorize !== 'function') { resolve(true); return; }
				wx.requirePrivacyAuthorize({
					success: () => resolve(true),
					fail: () => resolve(false)
				});
			},
			fail: () => resolve(true)
		});
	});
	// #endif
}
