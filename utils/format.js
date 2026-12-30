/**
 * 全项目统一的日期 / 金额格式化。
 *
 * 约定的展示格式（不允许各页再自己拼字符串）：
 *   - fmtDate(ts)         → YYYY-MM-DD             （日期键、日历、发布日期）
 *   - fmtDateTime(ts)     → YYYY-MM-DD HH:mm       （更新时间、记录时间）
 *   - fmtDateTimeSec(ts)  → YYYY-MM-DD HH:mm:ss    （日志、分享文案）
 *   - fmtMonthDay(ts)     → M月D日                  （紧凑列表/近期活动）
 *   - fmtMonthDayTime(ts) → M月D日 HH:mm           （抽卡记录等紧凑时间）
 *   - fmtTimeHM(ts)       → HH:mm
 *   - fmtMoney(v)         → ¥25，缺价/<=0 一律 —    （市价、售价）
 *   - fmtAmount(v)        → ¥-25 / ¥0 / ¥1200       （余额、累计投入/回款等允许为 0 或负的金额）
 *
 * 入参兼容 Date / 毫秒或秒时间戳 / 常见日期字符串（"2026-12-27 15:22" 在 iOS Safari 上
 * 直接 new Date 会 Invalid Date，这里统一把 '-' 换成 '/' 再解析）。
 */

function pad2(n) {
	return n < 10 ? '0' + n : '' + n;
}

/** 任意入参 → Date；无法解析返回 null */
export function toDate(input) {
	if (input == null || input === '') return null;
	if (input instanceof Date) return isNaN(input.getTime()) ? null : input;
	if (typeof input === 'number') {
		if (!isFinite(input) || input <= 0) return null;
		// 10 位按秒处理
		const ms = input < 1e12 ? input * 1000 : input;
		const d = new Date(ms);
		return isNaN(d.getTime()) ? null : d;
	}
	const s = String(input).trim();
	if (!s) return null;
	// 纯数字字符串按时间戳
	if (/^\d{10}$/.test(s)) return toDate(Number(s) * 1000);
	if (/^\d{13}$/.test(s)) return toDate(Number(s));
	let d = new Date(s);
	if (!isNaN(d.getTime())) return d;
	// iOS：把 "YYYY-MM-DD HH:mm(:ss)" 转成 "YYYY/MM/DD HH:mm(:ss)"
	const fixed = s.replace(/-/g, '/').replace(/\.\d+$/, '');
	d = new Date(fixed);
	return isNaN(d.getTime()) ? null : d;
}

/** YYYY-MM-DD；无效返回 '' */
export function fmtDate(input) {
	const d = toDate(input);
	if (!d) return '';
	return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

/** YYYY-MM-DD HH:mm；无效返回 '' */
export function fmtDateTime(input) {
	const d = toDate(input);
	if (!d) return '';
	return fmtDate(d) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

/** YYYY-MM-DD HH:mm:ss；无效返回 '' */
export function fmtDateTimeSec(input) {
	const d = toDate(input);
	if (!d) return '';
	return fmtDateTime(d) + ':' + pad2(d.getSeconds());
}

/** M月D日；无效返回 '' */
export function fmtMonthDay(input) {
	const d = toDate(input);
	if (!d) return '';
	return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

/** M月D日 HH:mm；无效返回 '' */
export function fmtMonthDayTime(input) {
	const d = toDate(input);
	if (!d) return '';
	return fmtMonthDay(d) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

/** HH:mm；无效返回 '' */
export function fmtTimeHM(input) {
	const d = toDate(input);
	if (!d) return '';
	return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

/** 金额取整：非数字返回 null */
function roundMoney(v) {
	if (v == null || v === '') return null;
	const n = Number(v);
	if (!isFinite(n)) return null;
	return Math.round(n);
}

/**
 * 价格文案：半角 ¥、无空格、四舍五入取整；缺价 / 0 / 负数一律 '—'。
 * 例：25 → '¥25'，'25.6' → '¥26'，null / 0 → '—'
 */
export function fmtMoney(v) {
	const n = roundMoney(v);
	if (n == null || n <= 0) return '—';
	return '¥' + n;
}

/**
 * 通用金额：允许 0 与负数（盈亏、余额、投入、回款）。
 * 例：1200 → '¥1200'，-35 → '-¥35'，0 → '¥0'，null → '—'
 */
export function fmtAmount(v) {
	const n = roundMoney(v);
	if (n == null) return '—';
	return (n < 0 ? '-¥' : '¥') + Math.abs(n);
}
