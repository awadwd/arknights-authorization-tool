// utils/feedbackTickets.js
//
// 「我的反馈工单」：本机凭据存取 + 查询进度 + 撤回
// ---------------------------------------------------------------------------
// 提交反馈成功后，服务端返回 { id, trackToken }。trackToken 是 256-bit 随机串，
// 明文只出现这一次；服务端 feedback.json（公开仓库）里只存它的 SHA-256 哈希。
// 之后查询进度、撤回工单都必须同时带「工单 id + trackToken」，服务端按哈希做
// 常量时间比对 —— 因此这里只可能看到用户自己在这台设备上提交过的工单，
// 拿不到、也查不了别人的反馈（不按用户名 / 联系方式检索）。
//
// 凭据有意不进「个性化设置配置码」备份（PREF_BACKUP_KEYS）：备份码可能被转发，
// 里面带上 token 等于把撤回 / 查看权一起送出去。换机或清缓存后旧工单就找不回了，
// 页面上有对应提示。
// ---------------------------------------------------------------------------

import { SELF_HOSTED_BASE } from "./boxDataSync.js";

/** 本机工单凭据列表的存储键 */
export const TICKET_STORAGE_KEY = "akFeedbackTickets";

const MAX_TICKETS = 50;
const MAX_PER_REQUEST = 40;
const ID_RE = /^[0-9]{10,20}$/;
const TOKEN_RE = /^[a-f0-9]{64}$/;

/** 与 server 端 feedbackTrack.js 的 TICKET_STATUS_TEXT 保持一致 */
export const TICKET_STATUS_TEXT = {
	pending: "审核中",
	approved_pending: "已通过，等待数据并入开发版",
	merged_dev: "已通过，数据已并入开发版",
	merged_stable: "已通过，数据已并入正式版",
	rejected: "已拒绝",
	approved_unknown: "已通过，合并进度查询中",
};

/** 单条本地凭据规整：id 为 10~20 位数字、token 为 64 位小写 hex，不合法返回 null */
export function normalizeTicketRecord(raw) {
	if (!raw || typeof raw !== "object") return null;
	const id = String(raw.id == null ? "" : raw.id).trim();
	const token = String(raw.token == null ? "" : raw.token).trim().toLowerCase();
	if (!ID_RE.test(id) || !TOKEN_RE.test(token)) return null;
	return {
		id: id,
		token: token,
		type: String(raw.type || "").slice(0, 30),
		boxId: String(raw.boxId || "").slice(0, 60),
		createTime: String(raw.createTime || "").slice(0, 40),
	};
}

/** 读取本机保存的工单凭据（按提交先后：新在前）；坏数据自动跳过 */
export function loadRememberedTickets() {
	let raw = null;
	try {
		raw = uni.getStorageSync(TICKET_STORAGE_KEY);
	} catch (e) {
		return [];
	}
	if (typeof raw === "string" && raw) {
		try {
			raw = JSON.parse(raw);
		} catch (e) {
			raw = null;
		}
	}
	if (!Array.isArray(raw)) return [];
	const out = [];
	const seen = {};
	for (const item of raw) {
		const rec = normalizeTicketRecord(item);
		if (!rec || seen[rec.id]) continue;
		seen[rec.id] = true;
		out.push(rec);
		if (out.length >= MAX_TICKETS) break;
	}
	return out;
}

function persist(list) {
	try {
		uni.setStorageSync(TICKET_STORAGE_KEY, list);
	} catch (e) {
		// 存储写入失败不阻断提交：工单已落库，只是这台设备记不住凭据
	}
}

/**
 * 记一条刚提交成功的工单凭据（没有 trackToken 的旧服务端响应会被忽略）。
 * @returns {Array} 更新后的本机列表
 */
export function rememberTicket(info) {
	const rec = normalizeTicketRecord(info);
	if (!rec) return loadRememberedTickets();
	if (!rec.createTime) rec.createTime = new Date().toISOString();
	const list = loadRememberedTickets().filter((t) => t.id !== rec.id);
	list.unshift(rec);
	persist(list.slice(0, MAX_TICKETS));
	return list.slice(0, MAX_TICKETS);
}

/** 忘掉若干条工单凭据（已撤回 / 服务端已不存在） */
export function forgetTickets(ids) {
	const set = {};
	(ids || []).forEach((id) => { set[String(id)] = true; });
	if (!Object.keys(set).length) return loadRememberedTickets();
	const list = loadRememberedTickets().filter((t) => !set[t.id]);
	persist(list);
	return list;
}

/** 取某张工单的本机凭据（不对外暴露 token，撤回在 util 内部完成） */
export function getTicketToken(id) {
	const target = String(id == null ? "" : id).trim();
	if (!target) return "";
	const hit = loadRememberedTickets().find((t) => t.id === target);
	return hit ? hit.token : "";
}

function postJson(path, data, timeout) {
	return new Promise((resolve) => {
		uni.request({
			url: SELF_HOSTED_BASE + path,
			method: "POST",
			timeout: timeout || 15000,
			header: { "Content-Type": "application/json" },
			data: data,
			success: (res) => {
				let d = res.data;
				if (typeof d === "string") {
					try {
						d = JSON.parse(d);
					} catch (e) {
						d = null;
					}
				}
				resolve({ ok: true, statusCode: res.statusCode, data: d });
			},
			fail: (e) => {
				resolve({ ok: false, statusCode: 0, data: null, error: (e && e.errMsg) || "网络异常" });
			},
		});
	});
}

function statusTextOf(status) {
	return TICKET_STATUS_TEXT[status] || TICKET_STATUS_TEXT.pending;
}

function cleanView(raw, localMap) {
	const id = String(raw && raw.id != null ? raw.id : "").trim();
	const local = localMap[id] || {};
	const status = String((raw && raw.status) || "pending");
	return {
		id: id,
		type: String((raw && raw.type) || local.type || ""),
		boxId: String((raw && raw.boxId) || local.boxId || ""),
		createTime: String((raw && raw.createTime) || local.createTime || ""),
		description: String((raw && raw.description) || ""),
		status: status,
		statusText: String((raw && raw.statusText) || statusTextOf(status)),
		reviewTime: String((raw && raw.reviewTime) || ""),
		reason: status === "rejected" ? String((raw && raw.reason) || "") : "",
	};
}

/**
 * 向服务端查询本机所有工单的最新进度。
 * 只提交 { id, token }，返回的是服务端白名单字段（不含联系方式、来源等）。
 * @returns {Promise<{ok:boolean, tickets:Array, error?:string}>}
 */
export async function queryMyTickets() {
	const list = loadRememberedTickets();
	if (!list.length) return { ok: true, tickets: [] };

	const localMap = {};
	list.forEach((t) => { localMap[t.id] = t; });

	const views = [];
	const missing = [];
	for (let start = 0; start < list.length; start += MAX_PER_REQUEST) {
		const chunk = list.slice(start, start + MAX_PER_REQUEST);
		const res = await postJson(
			"/api/feedback-mine",
			{ tickets: chunk.map((t) => ({ id: t.id, token: t.token })) },
			20000
		);
		if (!res.ok) return { ok: false, tickets: [], error: "网络异常，请检查网络后重试" };
		const d = res.data;
		if (res.statusCode !== 200 || !d || !d.success || !Array.isArray(d.tickets)) {
			const msg = (d && d.error) || "查询失败，请稍后再试";
			return { ok: false, tickets: [], error: msg };
		}
		d.tickets.forEach((raw) => {
			const v = cleanView(raw, localMap);
			if (v.id) views.push(v);
		});
		if (Array.isArray(d.missing)) d.missing.forEach((id) => missing.push(String(id)));
	}

	// 服务端已找不到对应工单（被清理 / 撤回 / 凭据失效）：本机凭据一并清掉，免得每次白查
	if (missing.length) forgetTickets(missing);

	// 最新提交的排前面（id 是提交时的毫秒时间戳）
	views.sort((a, b) => Number(b.id) - Number(a.id));
	return { ok: true, tickets: views };
}

/**
 * 撤回一张仍处于「审核中」的工单。
 * @returns {Promise<{ok:boolean, error?:string, gone?:boolean, reload?:boolean}>}
 */
export async function withdrawTicket(id) {
	const target = String(id == null ? "" : id).trim();
	const token = getTicketToken(target);
	if (!target || !token) {
		return { ok: false, gone: true, error: "本机没有这张工单的凭据，无法撤回" };
	}
	const res = await postJson("/api/feedback-withdraw", { id: target, token: token }, 15000);
	if (!res.ok) {
		return { ok: false, error: "网络异常，请检查网络后重试" };
	}
	const d = res.data || {};
	if (res.statusCode === 200 && d.success) {
		forgetTickets([target]);
		return { ok: true };
	}
	if (res.statusCode === 404) {
		forgetTickets([target]);
		return { ok: false, gone: true, error: d.error || "工单不存在或凭据已失效" };
	}
	return {
		ok: false,
		error: d.error || "撤回失败，请稍后再试",
		// 409 = 工单已被审核 / 处理，需要刷新列表拿到最新状态
		reload: res.statusCode === 409,
	};
}

export default {
	TICKET_STATUS_TEXT,
	TICKET_STORAGE_KEY,
	normalizeTicketRecord,
	loadRememberedTickets,
	rememberTicket,
	forgetTickets,
	getTicketToken,
	queryMyTickets,
	withdrawTicket,
};
