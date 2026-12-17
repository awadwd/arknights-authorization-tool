// utils/prefBackup.js
//
// 个性化设置「配置码」的生成 / 识别 / 应用
// ---------------------------------------------------------------------------
// 设置页的「个性化设置备份」和首页的「剪贴板检测」共用这一份实现，避免两边
// 的键列表、校验规则跑偏。
//
// 配置码就是一个带身份标记的 JSON：
//   { app: 'ak-passport', kind: 'preferences', v: 1, exportedAt, data: {...} }
//
// 识别必须同时满足 app + kind 两个标记 —— 别的 App 的分享码、普通文本、普通 JSON
// 都不会被误认成本应用的配置。
// ---------------------------------------------------------------------------

/** 参与「全部个性化设置」备份的本地存储键 */
export const PREF_BACKUP_KEYS = [
	'themeMode', 'homeLayout', 'toolsConfig', 'showMarketPrice',
	'enableEnglishSearch', 'enableJapaneseSearch', 'enableNicknameSearch', 'enableGuessData',
	'avatarPrefSettings', 'autoUpdateSetting', 'updateNotifyEnabled',
	'favoriteBoxIds', 'favoriteCharacterNames',
	'dataSource', 'dataSourceOrder', 'dataSourceOrderFull', 'autoSourcePick', 'devChannel',
	'cardShareTopCollapsed', 'homeModules', 'homeRecentStyle',
	'feedbackNoticeAck',
	// 反馈页的用户名：换机 / 清缓存后不用重新敲（也是「有效贡献次数」的归属凭据）
	'feedbackUserName',
	// 是否同意把用户名公开到「关于我们 → 玩家贡献」
	'feedbackAllowCredit'
];

export const CODE_APP = 'ak-passport';
export const CODE_KIND = 'preferences';
export const CODE_VERSION = 1;

/** 生成本应用的配置码对象 */
export function buildPrefCode() {
	const data = {};
	PREF_BACKUP_KEYS.forEach((k) => {
		try {
			const v = uni.getStorageSync(k);
			if (v !== '' && v !== undefined && v !== null) data[k] = v;
		} catch (e) { /* 单项失败不影响整体 */ }
	});
	return {
		app: CODE_APP,
		kind: CODE_KIND,
		v: CODE_VERSION,
		exportedAt: new Date().toISOString(),
		data: data
	};
}

/**
 * 严格的配置码识别：不是本应用的码一律 ok:false。
 * @param {string} text 剪贴板里的原始文本
 * @returns {{ok:boolean, msg?:string, payload?:object, count?:number}}
 */
export function parsePrefCode(text) {
	const s = String(text || '').trim();
	if (!s || s.length < 16) return { ok: false, msg: '内容太短' };
	if (s.charAt(0) !== '{') return { ok: false, msg: '不是配置码' };   // 快速排除普通文本

	let raw;
	try {
		raw = JSON.parse(s);
	} catch (e) {
		return { ok: false, msg: '不是合法的 JSON' };
	}
	if (!raw || typeof raw !== 'object') return { ok: false, msg: '格式不对' };
	// 双重身份校验：缺一个都不认
	if (raw.app !== CODE_APP || raw.kind !== CODE_KIND) {
		return { ok: false, msg: '不是本应用的个性化配置' };
	}
	if (!raw.data || typeof raw.data !== 'object') return { ok: false, msg: '配置内容为空' };
	if (Number(raw.v) > CODE_VERSION) return { ok: false, msg: '配置版本过新，请升级 App' };

	// 只认出我们自己的键，避免把任意 JSON 键写进 storage
	const data = {};
	PREF_BACKUP_KEYS.forEach((k) => {
		if (raw.data[k] !== undefined) data[k] = raw.data[k];
	});
	const count = Object.keys(data).length;
	if (!count) return { ok: false, msg: '没有可导入的设置项' };

	return { ok: true, payload: raw, data: data, count: count };
}

/** 把解析好的配置写进本地存储 */
export function applyPrefCode(parsed) {
	if (!parsed || !parsed.ok || !parsed.data) return { ok: false, n: 0 };
	let n = 0;
	PREF_BACKUP_KEYS.forEach((k) => {
		if (parsed.data[k] === undefined) return;
		try {
			uni.setStorageSync(k, parsed.data[k]);
			n++;
		} catch (e) {}
	});
	return { ok: n > 0, n: n };
}

/** 简单的 FNV-1a，用来记住「这条码已经提示过了」，别每次进首页都弹 */
export function codeHash(text) {
	let h = 0x811c9dc5;
	const s = String(text || '');
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
	}
	return ("00000000" + h.toString(16)).slice(-8);
}

export default { PREF_BACKUP_KEYS, buildPrefCode, parsePrefCode, applyPrefCode, codeHash };
