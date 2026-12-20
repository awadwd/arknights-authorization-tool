// utils/feedbackSubmit.js
//
// 轻量反馈提交（条码未收录 / 问题反馈）
// ---------------------------------------------------------------------------
// 以前这几处都是跳腾讯问卷：用户要离开小程序、填一堆重复字段、作者还要另外
// 搬进数据仓库。现在统一走服务端 /api/feedback —— 工单直接落在 feedback.json，
// 后台审核通过就能开 PR 改 Box_Id.json，同时会推一条微信提醒作者。
//
// 只服务「数据/功能」类反馈；活动、广告、商务合作这些仍然走腾讯问卷。

import { SELF_HOSTED_BASE } from "./boxDataSync.js";
import { rememberTicket } from "./feedbackTickets.js";

const ENDPOINT = SELF_HOSTED_BASE + "/api/feedback";

/**
 * 提交一条反馈。
 * @param {{type:string, boxId?:string, modifyData?:object, description?:string, contact?:string}} payload
 * 提交成功时会把服务端返回的 { id, trackToken } 凭据记到本机，供「我的反馈工单」
 * 查询进度与撤回。trackToken 只在这次响应里出现，服务端只存它的哈希。
 * @returns {Promise<{ok:boolean, error?:string, id?:number, trackToken?:string}>}
 */
export function submitFeedback(payload) {
	const body = Object.assign(
		{ boxId: "", type: "", modifyData: {}, description: "", contact: "", privacyAgreed: true },
		payload || {}
	);
	return new Promise((resolve) => {
		uni.request({
			url: ENDPOINT,
			method: "POST",
			timeout: 10000,
			header: { "Content-Type": "application/json" },
			data: body,
			success: (res) => {
				let d = res.data;
				if (typeof d === "string") {
					try {
						d = JSON.parse(d);
					} catch (e) {
						d = null;
					}
				}
				if (res.statusCode === 200 && d && d.success) {
					const trackToken = typeof d.trackToken === "string" ? d.trackToken : "";
					if (d.id != null && trackToken) {
						rememberTicket({ id: d.id, token: trackToken, type: body.type, boxId: body.boxId, createTime: new Date().toISOString() });
					}
					resolve({ ok: true, id: d.id, trackToken: trackToken });
				} else {
					resolve({ ok: false, error: (d && d.error) || "提交失败" });
				}
			},
			fail: (e) => resolve({ ok: false, error: (e && e.errMsg) || "网络异常" }),
		});
	});
}

/**
 * 「条码未收录」：带用户去数据反馈页，类型预置为「条码问题」、条码预填。
 * 早先这里是一句话直接提交，用户没法补盒子名称和照片，作者拿到一条光秃秃的
 * 条码根本没法定位是哪一盒，所以改成跳表单。
 */
export function askBarcodeSubmit(barcode) {
	const bc = String(barcode || "").trim();
	uni.showModal({
		title: "条码未收录",
		content:
			"条码 " + (bc || "") + " 暂未录入数据库。\n可以补一下盒子名称和背面照片，作者补齐后就能扫到。",
		confirmText: "去补充",
		cancelText: "关闭",
		success: (res) => {
			if (!res.confirm) return;
			const url =
				"/pages/box_feedback_new/box_feedback_new?type=barcode" +
				(bc ? "&barcode=" + encodeURIComponent(bc) : "");
			uni.navigateTo({
				url: url,
				fail: () => uni.showToast({ title: "页面打开失败，请稍后再试", icon: "none" }),
			});
		},
	});
}
