<template>
	<view class="cs-shim">
		<text class="cs-shim__text">正在打开通行证展柜…</text>
	</view>
</template>

<script>
/**
 * 薄壳页 · packageB 历史路径 packageB/pages/card_share/card_share
 * ---------------------------------------------------------------------------
 * 通行证展柜的完整实现（源码 244KB / 小程序产物 285KB）已迁到 package_card 分包，
 * packageB 历史路径 packageB/pages/card_share/card_share 只保留这个壳，用来兜住三类「外部写死的路径」：
 *   1. 微信「搜索直达」后台配置的 path = pages/card_share/card_share
 *   2. 历史分享卡片（老版本 onShareAppMessage 发的就是这个 path）
 *   3. 已印出去的小程序码 / 历史深链
 * 站内所有入口都已直跳 /package_card/card_share/card_share，不经过这里。
 *
 * 别在这里加业务逻辑：壳只做「把 query 原样转给分包 + redirectTo」，
 * query 拼装逻辑在 utils/shimRoute.js，由 tests/routing.pbt.mjs 压属性。
 */
import { buildRedirectUrl } from '@/utils/shimRoute.js';

const TARGET = '/package_card/card_share/card_share';

export default {
	data() {
		return {};
	},
	onLoad(options) {
		// redirectTo 而不是 navigateTo：展柜不该在返回栈里多压一层，
		// 用户按返回要回到「进壳之前」的那个页面。
		uni.redirectTo({
			url: buildRedirectUrl(TARGET, options),
			fail: () => {
				uni.showModal({
					title: '打开失败',
					content: '展柜页面加载失败，请检查网络后重试',
					showCancel: false
				});
			}
		});
	},
	onShareAppMessage() {
		return { title: '通行证展柜', path: TARGET };
	}
};
</script>

<style scoped>
.cs-shim {
	display: flex;
	align-items: center;
	justify-content: center;
	min-height: 100vh;
}
.cs-shim__text {
	font-size: 28rpx;
	color: #8a8f99;
}
</style>
