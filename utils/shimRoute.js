// utils/shimRoute.js
//
// 薄壳页共用的转发逻辑（card_share 分包化配套）
// ---------------------------------------------------------------------------
// card_share 的完整实现已经挪进 package_card 分包（源码 244KB / 小程序产物 285KB），
// 主包与 packageB 各留一个壳，壳的职责只有一件：把进来的 query 原样带到分包页面去。
//
// 看着就是一行字符串拼接，实际有四个真会踩的坑：
//   1. 值里带 & = ? # % 空格 中文 —— 不做 encode，下一层会解析成多个参数或直接截断；
//      （盒号、干员名里出现中文是常态）
//   2. 微信 onLoad 的 options 值一律是字符串，但 H5 / App 端可能给 undefined，
//      不过滤就会拼出 ?box=undefined，下游把字符串 "undefined" 当成真盒号去查；
//   3. 空对象不能拼出结尾的 '?'，否则目标页 options 里凭空多一个空键；
//   4. options 可能根本不是对象（老框架版本传 null / 传字符串）。
//
// 这个文件被 tests/routing.pbt.mjs 用属性测试压过：往返等价、保留字符、键序无关、
// 空值跳过、空入参不改写 target。

/** 值域里这些值一律跳过（不是「空串」，空串是要保留的合法值） */
function skipValue(v) {
	return v === undefined || v === null;
}

/**
 * 把当前页收到的 options 拼到分包页的绝对路径上。
 *
 * @param {string} target 形如 '/package_card/card_share/card_share'
 * @param {object|null|undefined} options 页面 onLoad 收到的 options
 * @returns {string} 可直接交给 uni.redirectTo / uni.navigateTo 的 url
 */
export function buildRedirectUrl(target, options) {
	if (!options || typeof options !== 'object') return target;

	const parts = [];
	for (const k in options) {
		if (!Object.prototype.hasOwnProperty.call(options, k)) continue;
		if (!k) continue; // 空键没有语义，带上反而让下游 options 多一个 '' 属性
		const v = options[k];
		if (skipValue(v)) continue;
		parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
	}

	return parts.length ? target + '?' + parts.join('&') : target;
}

/**
 * 解码 query 串（不含 '?'）成普通对象。
 * 只给测试与调试用；业务代码别拿它做鉴权或校验。
 *
 * 不用 URLSearchParams 的原因：小程序基础库早期版本没有这个全局对象，
 * 而这个文件会被打进主包，语法层面不能依赖它存在。
 */
export function parseQuery(qs) {
	const out = Object.create(null);
	if (!qs) return out;

	for (const seg of String(qs).split('&')) {
		if (!seg) continue;
		const i = seg.indexOf('=');
		const rawK = i < 0 ? seg : seg.slice(0, i);
		const rawV = i < 0 ? '' : seg.slice(i + 1);
		let k = rawK;
		let v = rawV;
		try {
			k = decodeURIComponent(rawK);
			v = decodeURIComponent(rawV);
		} catch (e) {
			/* 畸形转义就保留原文，不要因为一个坏参数整页白屏 */
		}
		out[k] = v;
	}

	return out;
}
