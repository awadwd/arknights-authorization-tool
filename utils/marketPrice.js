// utils/marketPrice.js
//
// 市价相关的展示规则，集中放一处，避免 list / Search / 抽卡三个地方各写一套。
//
// 背景：
//   1. 数据里的市价目前来自「千岛」第三方行情，本身有误的部分集中在一批特殊款上
//      （音律联觉系列、白名单凭证、特别通行认证、设定集赠品……），所以先一律不显示。
//   2. 后续会把「老市价（参考价）」和「千岛市价（第三方参考）」拆成两个字段并存，
//      入口统一走 pickMarketPrice()，到时候只改这一个函数。

/** 常规盒号是纯编号：1.0 / 2.0 / … / 56.0；其余都算特殊款（联名、凭证、赠品等） */
const REGULAR_BOX_RE = /^\d+(\.\d+)?$/;

export function isSpecialBox(boxId) {
	const id = String(boxId == null ? '' : boxId).trim();
	if (!id) return false;
	return !REGULAR_BOX_RE.test(id);
}

/**
 * 取某个干员该展示的市价对象；返回 null 表示不展示。
 * @param {string} boxId 所属盒号
 * @param {object} character 数据里的 characterN
 */
export function pickMarketPrice(boxId, character) {
	if (!character) return null;
	// 特殊款市价当前数据不准，先整体隐藏（数据修正后把这一行去掉即可恢复）
	if (isSpecialBox(boxId)) return null;
	const mp = character.market_price;
	if (!mp) return null;
	const e1 = Number(mp.ELITE1) || 0;
	const e2 = Number(mp.ELITE2) || 0;
	if (!e1 && !e2) return null;
	return mp;
}

// ---------------------------------------------------------------------------
// 千岛第三方价（来自 Price_Meta.json 的 prices，由 boxDataSync 探针落盘）
// ---------------------------------------------------------------------------
let _kMap = null;
let _kAt = 0;

/** 读本地缓存的千岛价表；没有就返回 {} */
// 价格表换了要让列表/搜索页立刻看到新价，所以缓存只有 60 秒，
// 另外 boxDataSync 拉到新表时会调 invalidateKiandaoCache() 主动清掉。
export function invalidateKiandaoCache() {
	_kMap = null;
	_kAt = 0;
}

export function kiandaoPrices() {
	const now = Date.now();
	if (_kMap && now - _kAt < 60 * 1000) return _kMap;
	try {
		const d = uni.getStorageSync('kiandaoPricesV1');
		_kMap = d && typeof d === 'object' ? d : {};
	} catch (e) {
		_kMap = {};
	}
	_kAt = now;
	return _kMap;
}

/** 取某盒某干员的千岛价；没有返回 null */
export function kiandaoPrice(boxId, name) {
	const map = kiandaoPrices();
	const b = map[String(boxId == null ? '' : boxId)];
	if (!b) return null;
	const p = b[String(name == null ? '' : name)];
	if (!p) return null;
	if (!Number(p.ELITE1) && !Number(p.ELITE2)) return null;
	return p;
}

/**
 * 展示用市价：优先千岛第三方价（带来源徽标），没有才退回参考价。
 * @returns {{ price: object, from: 'kiandao'|'ref' } | null}
 */
export function resolveMarketPrice(boxId, character) {
	if (!character) return null;
	if (isSpecialBox(boxId)) return null;   // 特殊款数据不准，整体隐藏
	const k = kiandaoPrice(boxId, character.name);
	if (k) return { price: k, from: 'kiandao' };
	const ref = character.market_price;
	if (!ref) return null;
	if (!Number(ref.ELITE1) && !Number(ref.ELITE2)) return null;
	return { price: ref, from: 'ref' };
}

/**
 * 抽卡收益/售出用的是「老市价」（参考价），不是千岛第三方价。
 * 数据分层后老价会落在 market_price_ref，过渡期只有 market_price 时先照用。
 */
export function referencePrice(character) {
	if (!character) return null;
	return character.market_price_ref || character.market_price || null;
}

export default { isSpecialBox, pickMarketPrice, referencePrice, kiandaoPrice, kiandaoPrices, resolveMarketPrice, invalidateKiandaoCache };
