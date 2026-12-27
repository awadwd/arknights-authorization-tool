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
	return { gachaAk: [], gachaAe: [], fav: { akBox: [], akChar: [], aeBox: [], aeChar: [] } };
}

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
			fav: {
				akBox: Array.isArray(fav.akBox) ? fav.akBox : [],
				akChar: Array.isArray(fav.akChar) ? fav.akChar : [],
				aeBox: Array.isArray(fav.aeBox) ? fav.aeBox : [],
				aeChar: Array.isArray(fav.aeChar) ? fav.aeChar : []
			}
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
export function mergeGachaRecords(local, remote) {
	const out = [];
	const seen = Object.create(null);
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
	// 限制 100 条：本地的是最新在前，远端补进来的只保留总数不超上限
	return out.slice(0, 100);
}

function gachaField(kind) {
	return kind === 'ae' ? 'gachaAe' : 'gachaAk';
}

/**
 * 登录状态下把本地抽卡记录与账号合并：本地为空则直接恢复账号记录；两边都有则取并集并回写。
 * @param {'ak'|'ae'} kind
 * @param {Array} localList 本地记录（新的在前）
 * @returns {Promise<{ok:boolean, guest?:boolean, list?:Array, changed?:boolean}>}
 */
export async function syncGachaWithAccount(kind, localList) {
	const auth = currentAuth();
	if (!auth) return { ok: false, guest: true, list: localList || [] };
	const field = gachaField(kind);
	const local = Array.isArray(localList) ? localList : [];
	const pull = await mpDataPull(auth);
	if (!pull.ok) return { ok: false, msg: pull.msg, list: local };
	const remote = pull.data[field] || [];
	const merged = mergeGachaRecords(local, remote);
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
	pushFavoritesToAccount
};
