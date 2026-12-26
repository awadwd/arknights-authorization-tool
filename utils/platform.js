/**
 * platform.js —— 平台判定 & 抖音合规开关
 *
 * 抖音小程序审核要求：页面内容中不得存在第三方引流行为
 * （引导到其他网站/服务、下载其他 APP、关注其他平台账号、引导至第三方平台交易/服务等）。
 * 这里给出一个全站统一开关，页面里只需判断 `IS_DOUYIN` / `blockDiversion()` 即可：
 *   · 抖音端：隐藏外链入口、二维码/跨平台账号、跳转其它小程序等；
 *   · 其他端（微信小程序 / App / H5）：保持原样。
 *
 * 用条件编译而不是运行时探测：只有编译到抖音端时 IS_DOUYIN 才是 true，
 * 不会因为运行时判断失误把微信端功能关掉。
 */

let _isDouyin = false
// #ifdef MP-TOUTIAO
_isDouyin = true
// #endif

/** 当前是否为抖音小程序 */
export const IS_DOUYIN = _isDouyin

/** 抖音端是否应屏蔽第三方引流内容（隐藏/禁用入口） */
export function isDiversionBlocked() {
	return IS_DOUYIN
}

/** 抖音端禁止跳转/复制外部链接；非抖音端返回 false 由调用方继续原逻辑 */
export function blockOpenLink(options) {
	if (!IS_DOUYIN) return false
	const opts = options || {}
	uni.showToast({ title: opts.tip || '该功能暂不支持', icon: 'none' })
	return true
}

/**
 * 抖音端净化云端公告文本：去掉外链、邮箱、QQ群/微信号等可能被判为引流的内容。
 * 非抖音端原样返回。
 */
export function sanitizeNoticeText(text) {
	const raw = String(text == null ? '' : text);
	if (!_isDouyin) return raw;
	return raw
		.replace(/https?:\/\/[^\s，。；、）)】]+/gi, '')
		.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '')
		.replace(/(反馈群|交流群|QQ群|qq群|Q群|群号|频道号|企鹅群)\s*[：:]?\s*[0-9A-Za-z]{5,}/g, '')
		.replace(/(微信|公众号|vx|VX|QQ|qq)\s*[：:]?\s*[A-Za-z0-9_-]{5,}/g, '')
		.replace(/(关注|添加|加入|搜索)\s*[「“"]?\s*(微信公众号|公众号|微信|QQ群|QQ频道|小红书|微博|抖音号)/g, '')
		.trim();
}

export default { IS_DOUYIN, isDiversionBlocked, blockOpenLink, sanitizeNoticeText }
