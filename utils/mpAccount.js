/**
 * utils/mpAccount.js
 * 小程序端账号能力封装：登录、账号状态 / 注销、抽卡记录与收藏的数据同步。
 * ---------------------------------------------------------------------------
 * 登录态本身仍存在 utils/profileShare.js 的 mpProfileAuth（readMpAuth / mpLogin /
 * clearMpAuth），这里只做业务层封装：
 *   · 登录：uni.login → mpLogin(code)（和「设置云同步」共用同一套 token）
 *   · 注销：申请后 3 天冷静期，到期由服务端自动清空全部数据；期间登录可撤销
 *   · 数据：/api/mp-data 按微信 openid 存取抽卡历史与收藏
 * 非小程序端 / 未登录时所有同步函数都会安静地返回，不影响本地功能。
 */

import { readMpAuth, clearMpAuth, mpLogin } from './profileShare.js';

export const MP_PROFILE_API = 'https://arknightsauthorizationseriesdata-editor.pages.dev/api/mp-profile';
export const MP_DATA_API = 'https://arknightsauthorizationseriesdata-editor.pages.dev/api/mp-data';

/** 账号注销冷静期（与服务端一致：3 天） */
export const DELETE_GRACE_DAYS = 3;

function mpRequest(options) {
	return new Promise((resolve) => {
		uni.request({
			timeout: 12000,
			header: { 'content-type': 'application/json' },
			...options,
			success: (res) => resolve({ ok: true, status: res.statusCode, data: res.data }),
			fail: () => resolve({ ok: false })
		});
	});
}

/** 当前登录态（没登录返回 null） */
export function currentAuth() {
	const a = readMpAuth();
	return a && a.token ? a : null;
}

export function isMpLoggedIn() {
	return !!currentAuth();
}

/**
 * 走一遍 wx.login 并换取 token。成功后本地登录态自动保存。
 * @returns {Promise<{ok:boolean, msg?:string, auth?:object, deleteAt?:number}>}
 */
export function mpLoginWithWx() {
	// #ifdef MP-WEIXIN
	return new Promise((resolve) => {
		try {
			uni.login({
				provider: 'weixin',
				success: async (res) => {
					const code = res && res.code;
					if (!code) {
						resolve({ ok: false, msg: '没拿到微信登录凭证，请重试' });
						return;
					}
					try {
						const r = await mpLogin(code);
						resolve(r);
					} catch (e) {
						resolve({ ok: false, msg: '登录失败，请重试' });
					}
				},
				fail: () => resolve({ ok: false, msg: '微信登录未完成' })
			});
		} catch (e) {
			resolve({ ok: false, msg: '当前环境不支持微信登录' });
		}
	});
	// #endif
	// #ifndef MP-WEIXIN
	return Promise.resolve({ ok: false, msg: '仅微信小程序支持微信登录' });
	// #endif
}

/**
 * 查询账号状态（含待注销截止时间 deleteAt；0 表示没有待注销）。
 * @returns {Promise<{ok:boolean, uid?:string, has?:boolean, deleteAt?:number, unauthorized?:boolean, msg?:string}>}
 */
export async function mpAccountStatus(auth) {
	const a = auth || currentAuth();
	if (!a || !a.token) return { ok: false, unauthorized: true, msg: '请先登录' };
	const res = await mpRequest({
		url: MP_PROFILE_API,
		method: 'GET',
		header: { 'content-type': 'application/json', authorization: 'Bearer ' + a.token }
	});
	if (!res.ok) return { ok: false, msg: '网络不通，检查一下连接后重试' };
	const body = res.data || {};
	if (res.status === 401 || body.error === 'unauthorized') {
		clearMpAuth();
		return { ok: false, unauthorized: true, msg: body.msg || '登录已过期，请重新登录' };
	}
	if (!body.ok) return { ok: false, msg: body.msg || '读取账号状态失败' };
	return {
		ok: true,
		uid: body.uid || a.uid || '',
		has: !!body.has,
		deleteAt: Number(body.deleteAt) || 0
	};
}

/**
 * 申请注销账号（3 天后自动完成；期间登录可撤销）。成功后本地登录态会被清掉。
 * @returns {Promise<{ok:boolean, deleteAt?:number, msg?:string}>}
 */
export async function mpAccountDelete(auth) {
	const a = auth || currentAuth();
	if (!a || !a.token) return { ok: false, msg: '请先登录' };
	const res = await mpRequest({
		url: MP_PROFILE_API,
		method: 'POST',
		header: { 'content-type': 'application/json', authorization: 'Bearer ' + a.token },
		data: { action: 'deleteAccount' }
	});
	if (!res.ok) return { ok: false, msg: '网络不通，检查一下连接后重试' };
	const body = res.data || {};
	if (res.status === 401 || body.error === 'unauthorized') {
		clearMpAuth();
		return { ok: false, msg: body.msg || '登录已过期，请重新登录' };
	}
	if (!body.ok) return { ok: false, msg: body.msg || '提交注销失败，请稍后再试' };
	clearMpAuth();
	return { ok: true, deleteAt: Number(body.deleteAt) || 0 };
}

/** 撤销注销（需已在冷静期内重新登录） */
export async function mpAccountCancelDelete(auth) {
	const a = auth || currentAuth();
	if (!a || !a.token) return { ok: false, msg: '请先登录' };
	const res = await mpRequest({
		url: MP_PROFILE_API,
		method: 'POST',
		header: { 'content-type': 'application/json', authorization: 'Bearer ' + a.token },
		data: { action: 'cancelDelete' }
	});
	if (!res.ok) return { ok: false, msg: '网络不通，检查一下连接后重试' };
	const body = res.data || {};
	if (res.status === 401 || body.error === 'unauthorized') {
		clearMpAuth();
		return { ok: false, unauthorized: true, msg: body.msg || '登录已过期，请重新登录' };
	}
	if (!body.ok) return { ok: false, msg: body.msg || '撤销失败，请稍后再试' };
	return { ok: true };
}

/* =========================================================================
 * 账号数据：抽卡记录 / 收藏
 * ========================================================================= */

function emptyData() {
	return {
		gachaAk: [],
		gachaAe: [],
		gachaNext: [],
		fav: { akBox: [], akChar: [], aeBox: [], aeChar: [] },
		pnlAk: null,
		markersAe: null,
		scanHistory: [],
		showcase: null
	};
}

/** 展柜本地「最后同步时间」：用来和账号里的 showcase.at 比谁更新 */
const SHOWCASE_AT_KEY = 'mpShowcaseAt';

/** 拉取账号数据（需要登录；未登录返回 { ok:false, guest:true }） */
export async function mpDataPull(auth) {
	const a = auth || currentAuth();
	if (!a || !a.token) return { ok: false, guest: true, data: emptyData() };
	const res = await mpRequest({
		url: MP_DATA_API,
		method: 'GET',
		header: { 'content-type': 'application/json', authorization: 'Bearer ' + a.token }
	});
	if (!res.ok) return { ok: false, msg: '网络不通，检查一下连接后重试', data: emptyData() };
	const body = res.data || {};
	if (res.status === 401 || body.error === 'unauthorized') {
		clearMpAuth();
		return { ok: false, unauthorized: true, msg: body.msg || '登录已过期，请重新登录', data: emptyData() };
	}
	if (!body.ok) return { ok: false, msg: body.msg || '读取账号数据失败', data: emptyData() };
	const d = body.data || {};
	const fav = d.fav || {};
	return {
		ok: true,
		at: Number(body.at) || 0,
		data: {
			gachaAk: Array.isArray(d.gachaAk) ? d.gachaAk : [],
			gachaAe: Array.isArray(d.gachaAe) ? d.gachaAe : [],
			gachaNext: Array.isArray(d.gachaNext) ? d.gachaNext : [],
			fav: {
				akBox: Array.isArray(fav.akBox) ? fav.akBox : [],
				akChar: Array.isArray(fav.akChar) ? fav.akChar : [],
				aeBox: Array.isArray(fav.aeBox) ? fav.aeBox : [],
				aeChar: Array.isArray(fav.aeChar) ? fav.aeChar : []
			},
			pnlAk: d.pnlAk && typeof d.pnlAk === 'object' ? d.pnlAk : null,
			markersAe: d.markersAe && typeof d.markersAe === 'object' ? d.markersAe : null,
			scanHistory: Array.isArray(d.scanHistory) ? d.scanHistory : [],
			showcase: d.showcase && typeof d.showcase === 'object' ? d.showcase : null
		}
	};
}

/** 上传账号数据片段（如 { gachaAk:[...] } 或 { fav:{ akBox:[...] } }） */
export async function mpDataPush(patch, auth) {
	const a = auth || currentAuth();
	if (!a || !a.token) return { ok: false, guest: true };
	const res = await mpRequest({
		url: MP_DATA_API,
		method: 'POST',
		header: { 'content-type': 'application/json', authorization: 'Bearer ' + a.token },
		data: patch || {}
	});
	if (!res.ok) return { ok: false, msg: '网络不通' };
	const body = res.data || {};
	if (res.status === 401 || body.error === 'unauthorized') {
		clearMpAuth();
		return { ok: false, unauthorized: true, msg: body.msg || '登录已过期，请重新登录' };
	}
	if (!body.ok) return { ok: false, msg: body.msg || '同步失败' };
	return { ok: true, at: Number(body.at) || Date.now() };
}

/* ---------------------------------------------------------------- 抽卡记录 */

function gachaSig(r) {
	const c = (r && r.character) || {};
	return [
		String(r && r.time || ''),
		String(r && r.boxId || ''),
		String(c.name || c.characterName || ''),
		String(r && r.eliteLevel == null ? '' : r.eliteLevel),
		r && r.isSuperMixPool ? 'mix' : '',
		r && r.isFirstInBox ? 'first' : '',
		r && r.isLastInBox ? 'last' : ''
	].join('|');
}

/**
 * 合并两端的抽卡记录：同一条记录按签名 + 出现序号去重；保留本地顺序，远端独有的补在后面。
 * 这样清空 / 换机 / 多端抽卡都不会丢记录，也不会把同一次十连里重复的干员合并掉。
 */
export function mergeGachaRecords(local, remote, cap) {
	const out = [];
	const seen = Object.create(null);
	const maxLen = Number(cap) > 0 ? Number(cap) : 100;
	const put = (arr, first) => {
		const counts = Object.create(null);
		(arr || []).forEach((r) => {
			if (!r || typeof r !== 'object') return;
			const sig = gachaSig(r);
			const n = (counts[sig] = (counts[sig] || 0) + 1);
			const id = sig + '#' + n;
			if (seen[id]) return;
			seen[id] = 1;
			out.push(r);
		});
	};
	put(local);
	put(remote);
	// 本地的是最新在前，远端补进来的只保留总数不超上限
	return out.slice(0, maxLen);
}

function gachaField(kind) {
	if (kind === 'ae') return 'gachaAe';
	if (kind === 'gn') return 'gachaNext';
	return 'gachaAk';
}

/**
 * 登录状态下把本地抽卡记录与账号合并：本地为空则直接恢复账号记录；两边都有则取并集并回写。
 * @param {'ak'|'ae'|'gn'} kind
 * @param {Array} localList 本地记录（新的在前）
 * @returns {Promise<{ok:boolean, guest?:boolean, list?:Array, changed?:boolean}>}
 */
export async function syncGachaWithAccount(kind, localList) {
	const auth = currentAuth();
	if (!auth) return { ok: false, guest: true, list: localList || [] };
	const field = gachaField(kind);
	const cap = kind === 'gn' ? 300 : 100;
	const local = Array.isArray(localList) ? localList : [];
	const pull = await mpDataPull(auth);
	if (!pull.ok) return { ok: false, msg: pull.msg, list: local };
	const remote = pull.data[field] || [];
	const merged = mergeGachaRecords(local, remote, cap);
	const changed = merged.length !== local.length;
	if (merged.length !== remote.length) {
		await mpDataPush({ [field]: merged }, auth);
	}
	return { ok: true, list: merged, changed };
}

/** 抽卡记录有变动（新增 / 清空）后推给账号（未登录直接跳过） */
export async function pushGachaToAccount(kind, list) {
	if (!currentAuth()) return { ok: false, guest: true };
	return mpDataPush({ [gachaField(kind)]: Array.isArray(list) ? list : [] });
}

/* ---------------------------------------------------------------- 收藏 */

function unionStrings(a, b) {
	const out = [];
	const seen = Object.create(null);
	[...(a || []), ...(b || [])].forEach((x) => {
		const s = String(x == null ? '' : x);
		if (!s || seen[s]) return;
		seen[s] = 1;
		out.push(s);
	});
	return out;
}

/**
 * 同步一个应用（ak / ae）的收藏到账号：并集合并，本地写回；
 * 远端缺少的项会补推上去。
 * @param {'ak'|'ae'} app
 */
export async function syncFavoritesWithAccount(app, boxIds, charNames) {
	const auth = currentAuth();
	const lb = Array.isArray(boxIds) ? boxIds.slice() : [];
	const lc = Array.isArray(charNames) ? charNames.slice() : [];
	if (!auth) return { ok: false, guest: true, boxIds: lb, charNames: lc };
	const pull = await mpDataPull(auth);
	if (!pull.ok) return { ok: false, msg: pull.msg, boxIds: lb, charNames: lc };
	const fav = pull.data.fav;
	const rk = app === 'ae' ? 'aeBox' : 'akBox';
	const rc = app === 'ae' ? 'aeChar' : 'akChar';
	const mergedBox = unionStrings(lb, fav[rk]);
	const mergedChar = unionStrings(lc, fav[rc]);
	const changed = mergedBox.length !== lb.length || mergedChar.length !== lc.length;
	if (mergedBox.length !== fav[rk].length || mergedChar.length !== fav[rc].length) {
		await mpDataPush({ fav: { [rk]: mergedBox, [rc]: mergedChar } }, auth);
	}
	return { ok: true, boxIds: mergedBox, charNames: mergedChar, changed };
}

/** 收藏变动后推给账号（全量覆盖该应用的收藏字段；未登录跳过） */
export async function pushFavoritesToAccount(app, boxIds, charNames) {
	if (!currentAuth()) return { ok: false, guest: true };
	const rk = app === 'ae' ? 'aeBox' : 'akBox';
	const rc = app === 'ae' ? 'aeChar' : 'akChar';
	return mpDataPush({ fav: { [rk]: Array.isArray(boxIds) ? boxIds : [], [rc]: Array.isArray(charNames) ? charNames : [] } });
}

/* ---------------------------------------------------------------- 扫码历史 */

/**
 * 合并扫码历史：按条码去重（同一条码保留 time 较新的），按时间倒序，最多 20 条。
 */
export function mergeScanHistory(local, remote) {
	const idx = Object.create(null);
	const out = [];
	const put = (arr) => {
		(arr || []).forEach((it) => {
			if (!it || !it.barcode) return;
			const k = String(it.barcode);
			if (!(k in idx)) {
				idx[k] = out.length;
				out.push(it);
				return;
			}
			const old = out[idx[k]];
			if ((Number(it.time) || 0) > (Number(old.time) || 0)) out[idx[k]] = it;
		});
	};
	put(local);
	put(remote);
	out.sort((a, b) => (Number(b.time) || 0) - (Number(a.time) || 0));
	return out.slice(0, 20);
}

/** 登录状态下把本地扫码历史与账号合并（未登录直接返回原列表） */
export async function syncScanHistoryWithAccount(localList) {
	const auth = currentAuth();
	const local = Array.isArray(localList) ? localList.slice(0, 20) : [];
	if (!auth) return { ok: false, guest: true, list: local };
	const pull = await mpDataPull(auth);
	if (!pull.ok) return { ok: false, msg: pull.msg, list: local };
	const remote = pull.data.scanHistory || [];
	const merged = mergeScanHistory(local, remote);
	const changed = merged.length !== local.length;
	if (merged.length !== remote.length) {
		await mpDataPush({ scanHistory: merged }, auth);
	}
	return { ok: true, list: merged, changed };
}

/** 扫码历史有变动后推给账号（未登录跳过） */
export async function pushScanHistoryToAccount(list) {
	if (!currentAuth()) return { ok: false, guest: true };
	return mpDataPush({ scanHistory: Array.isArray(list) ? list.slice(0, 20) : [] });
}

/* ------------------------------------------------- 抽卡盈亏 + 盒开始/结束标记 */

function objBoolMap(raw) {
	const out = {};
	if (!raw || typeof raw !== 'object') return out;
	Object.keys(raw).forEach((k) => {
		if (raw[k]) out[k] = true;
	});
	return out;
}

export function normMarkers(m) {
	const x = m && typeof m === 'object' ? m : {};
	return {
		startMarkers: objBoolMap(x.startMarkers),
		endMarkers: objBoolMap(x.endMarkers)
	};
}

function normPnl(p) {
	const x = p && typeof p === 'object' ? p : {};
	const t = x.total && typeof x.total === 'object' ? x.total : {};
	const d = x.daily && typeof x.daily === 'object' ? x.daily : {};
	return {
		total: { cost: Number(t.cost) || 0, gain: Number(t.gain) || 0, count: Number(t.count) || 0 },
		daily: {
			date: String(d.date || ''),
			balance: typeof d.balance === 'number' && isFinite(d.balance) ? d.balance : 1000,
			today: Number(d.today) || 0,
			drawCount: Number(d.drawCount) || 0
		},
		markers: normMarkers(x.markers)
	};
}

function unionMarkerMap(a, b) {
	const out = Object.assign({}, a || {});
	Object.keys(b || {}).forEach((k) => {
		if (b[k]) out[k] = true;
	});
	return out;
}

function sameMarkerMap(a, b) {
	const ka = Object.keys(a || {});
	const kb = Object.keys(b || {});
	if (ka.length !== kb.length) return false;
	for (let i = 0; i < ka.length; i++) {
		if (!(ka[i] in (b || {}))) return false;
	}
	return true;
}

function sameMarkers(a, b) {
	return sameMarkerMap(a.startMarkers, b.startMarkers) && sameMarkerMap(a.endMarkers, b.endMarkers);
}

/** 合并盈亏：累计三项取较大值；今日记录取日期更新的一份；盒标记取并集 */
export function mergePnl(local, remote) {
	const l = normPnl(local);
	const r = normPnl(remote);
	const total = {
		cost: Math.max(l.total.cost, r.total.cost),
		gain: Math.max(l.total.gain, r.total.gain),
		count: Math.max(l.total.count, r.total.count)
	};
	const markers = {
		startMarkers: unionMarkerMap(l.markers.startMarkers, r.markers.startMarkers),
		endMarkers: unionMarkerMap(l.markers.endMarkers, r.markers.endMarkers)
	};
	let daily;
	if (!r.daily.date) daily = l.daily;
	else if (!l.daily.date) daily = r.daily;
	else if (r.daily.date > l.daily.date) daily = r.daily;
	else if (r.daily.date < l.daily.date) daily = l.daily;
	else daily = r.daily.drawCount > l.daily.drawCount ? r.daily : l.daily;
	return { total, daily, markers };
}

function samePnl(a, b) {
	const x = normPnl(a);
	const y = normPnl(b);
	return x.total.cost === y.total.cost && x.total.gain === y.total.gain && x.total.count === y.total.count
		&& x.daily.date === y.daily.date && x.daily.balance === y.daily.balance
		&& x.daily.today === y.daily.today && x.daily.drawCount === y.daily.drawCount
		&& sameMarkers(x.markers, y.markers);
}

function pnlHasContent(p) {
	const x = normPnl(p);
	return x.total.cost > 0 || x.total.gain > 0 || x.total.count > 0
		|| x.daily.today !== 0 || x.daily.drawCount > 0
		|| Object.keys(x.markers.startMarkers).length > 0 || Object.keys(x.markers.endMarkers).length > 0;
}

function markersHasContent(m) {
	const x = normMarkers(m);
	return Object.keys(x.startMarkers).length > 0 || Object.keys(x.endMarkers).length > 0;
}

/**
 * 与账号合并抽卡盈亏 / 盒标记。
 * @param {'ak'|'ae'} app ak=通行证（盈亏+标记，字段 pnlAk）；ae=终末地（只有标记，字段 markersAe）
 * @param {object} snap ak: { total, daily, markers }；ae: { markers }
 */
export async function syncPnlWithAccount(app, snap) {
	const auth = currentAuth();
	if (app === 'ae') {
		const local = { markers: normMarkers(snap && snap.markers) };
		if (!auth) return { ok: false, guest: true, value: local };
		const pull = await mpDataPull(auth);
		if (!pull.ok) return { ok: false, msg: pull.msg, value: local };
		const remote = pull.data.markersAe ? normMarkers(pull.data.markersAe) : null;
		if (!remote) {
			if (markersHasContent(local.markers)) await mpDataPush({ markersAe: local.markers }, auth);
			return { ok: true, changed: false, value: local };
		}
		const merged = {
			startMarkers: unionMarkerMap(local.markers.startMarkers, remote.startMarkers),
			endMarkers: unionMarkerMap(local.markers.endMarkers, remote.endMarkers)
		};
		const changed = !sameMarkers(local.markers, merged);
		if (!sameMarkers(remote, merged)) await mpDataPush({ markersAe: merged }, auth);
		return { ok: true, changed, value: { markers: merged } };
	}
	const local = normPnl(snap);
	if (!auth) return { ok: false, guest: true, value: local };
	const pull = await mpDataPull(auth);
	if (!pull.ok) return { ok: false, msg: pull.msg, value: local };
	const remote = pull.data.pnlAk ? normPnl(pull.data.pnlAk) : null;
	if (!remote) {
		if (pnlHasContent(local)) await mpDataPush({ pnlAk: local }, auth);
		return { ok: true, changed: false, value: local };
	}
	const merged = mergePnl(local, remote);
	const changed = !samePnl(local, merged);
	if (!samePnl(remote, merged)) await mpDataPush({ pnlAk: merged }, auth);
	return { ok: true, changed, value: merged };
}

/** 盈亏 / 盒标记变动后推给账号（未登录跳过） */
export async function pushPnlToAccount(app, snap) {
	if (!currentAuth()) return { ok: false, guest: true };
	if (app === 'ae') return mpDataPush({ markersAe: normMarkers(snap && snap.markers) });
	return mpDataPush({ pnlAk: normPnl(snap) });
}

/* ---------------------------------------------------------------- 卡展柜 */

function normShowcase(s) {
	const x = s && typeof s === 'object' ? s : {};
	return {
		owned: x.owned && typeof x.owned === 'object' && !Array.isArray(x.owned) ? x.owned : {},
		wanted: Array.isArray(x.wanted) ? x.wanted.slice() : [],
		trade: x.trade && typeof x.trade === 'object' && !Array.isArray(x.trade) ? x.trade : {},
		ach: Array.isArray(x.ach) ? x.ach.slice() : [],
		at: Number(x.at) || 0
	};
}

function showcaseHasContent(s) {
	return Object.keys(s.owned).length > 0 || Object.keys(s.trade).length > 0
		|| s.wanted.length > 0 || s.ach.length > 0;
}

function unionObj(local, remote) {
	const out = Object.assign({}, local || {});
	Object.keys(remote || {}).forEach((k) => {
		if (!(k in out) || out[k] == null) out[k] = remote[k];
	});
	return out;
}

function unionShowcase(local, remote) {
	return {
		owned: unionObj(local.owned, remote.owned),
		wanted: unionStrings(local.wanted, remote.wanted),
		trade: unionObj(local.trade, remote.trade),
		ach: unionStrings(local.ach, remote.ach),
		at: 0
	};
}

/**
 * 展柜（持有角色 / 出物 / 想要 / 成就）与账号同步。
 * 以「最后修改时间 at」为准：账号的更新就恢复账号的（本机被远端覆盖），本地更新就推本地；
 * 本机第一次同步（没记录过 at）且本地已有内容时做并集，避免第一次登录丢东西。
 * @param {{owned:object, wanted:Array, trade:object, ach:Array}} snapshot
 * @returns {Promise<{ok:boolean, guest?:boolean, changed?:boolean, data?:object}>}
 */
export async function syncShowcaseWithAccount(snapshot) {
	const local = normShowcase(snapshot);
	const auth = currentAuth();
	if (!auth) return { ok: false, guest: true, changed: false, data: local };
	const localAt = Number(uni.getStorageSync(SHOWCASE_AT_KEY)) || 0;
	const pull = await mpDataPull(auth);
	if (!pull.ok) return { ok: false, msg: pull.msg, changed: false, data: local };
	const remote = pull.data.showcase ? normShowcase(pull.data.showcase) : null;

	if (!remote || !remote.at) {
		// 账号里还没有展柜：把本机已有的推上去
		if (showcaseHasContent(local)) {
			const at = Date.now();
			await mpDataPush({ showcase: Object.assign({}, local, { at }) }, auth);
			uni.setStorageSync(SHOWCASE_AT_KEY, at);
		}
		return { ok: true, changed: false, data: local };
	}
	if (!localAt && showcaseHasContent(local)) {
		const merged = unionShowcase(local, remote);
		merged.at = Math.max(Date.now(), remote.at + 1);
		await mpDataPush({ showcase: merged }, auth);
		uni.setStorageSync(SHOWCASE_AT_KEY, merged.at);
		return { ok: true, changed: true, data: merged };
	}
	if (remote.at > localAt) {
		uni.setStorageSync(SHOWCASE_AT_KEY, remote.at);
		return { ok: true, changed: true, data: remote };
	}
	if (localAt > remote.at) {
		await mpDataPush({ showcase: Object.assign({}, local, { at: localAt }) }, auth);
		return { ok: true, changed: false, data: local };
	}
	return { ok: true, changed: false, data: local };
}

/** 展柜变动（点亮 / 出物 / 想要 / 成就 / 清空）后推给账号；未登录跳过 */
export async function pushShowcaseToAccount(snapshot) {
	if (!currentAuth()) return { ok: false, guest: true };
	const at = Date.now();
	const data = Object.assign({}, normShowcase(snapshot), { at });
	uni.setStorageSync(SHOWCASE_AT_KEY, at);
	return mpDataPush({ showcase: data });
}

export default {
	MP_PROFILE_API,
	MP_DATA_API,
	DELETE_GRACE_DAYS,
	currentAuth,
	isMpLoggedIn,
	mpLoginWithWx,
	mpAccountStatus,
	mpAccountDelete,
	mpAccountCancelDelete,
	mpDataPull,
	mpDataPush,
	mergeGachaRecords,
	syncGachaWithAccount,
	pushGachaToAccount,
	syncFavoritesWithAccount,
	pushFavoritesToAccount,
	mergeScanHistory,
	syncScanHistoryWithAccount,
	pushScanHistoryToAccount,
	normMarkers,
	mergePnl,
	syncPnlWithAccount,
	pushPnlToAccount,
	syncShowcaseWithAccount,
	pushShowcaseToAccount
};
