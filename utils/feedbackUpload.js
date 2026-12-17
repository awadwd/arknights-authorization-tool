// utils/feedbackUpload.js
//
// 反馈图片上传（条码照片 / 错误截图）
// ---------------------------------------------------------------------------
// 之前「参考资料」里的图片只是本地临时路径，提交上去作者也打不开。这里统一走
// /api/feedback-image，图存到反馈仓库的 feedback-images 分支，拿回 raw 直链。

import { SELF_HOSTED_BASE } from "./boxDataSync.js";

const ENDPOINT = SELF_HOSTED_BASE + "/api/feedback-image";

/**
 * 上传一张图，返回可直接放进 feedback.photos 的 URL。
 * @param {string} filePath uni.chooseImage 拿到的临时路径
 * @returns {Promise<{ok:boolean, url?:string, error?:string}>}
 */
export function uploadFeedbackImage(filePath) {
	return new Promise((resolve) => {
		if (!filePath) {
			resolve({ ok: false, error: "没有选择图片" });
			return;
		}
		uni.uploadFile({
			url: ENDPOINT,
			filePath: filePath,
			name: "file",
			timeout: 30000,
			success: (res) => {
				let d = res.data;
				if (typeof d === "string") {
					try {
						d = JSON.parse(d);
					} catch (e) {
						d = null;
					}
				}
				if (res.statusCode === 200 && d && d.success && d.url) {
					resolve({ ok: true, url: d.url });
				} else {
					resolve({ ok: false, error: (d && d.error) || "上传失败（" + res.statusCode + "）" });
				}
			},
			fail: (e) => {
				resolve({ ok: false, error: (e && e.errMsg) || "上传失败，请检查网络" });
			},
		});
	});
}
