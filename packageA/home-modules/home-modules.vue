<template>
	<view class="hm-page">
		<!-- 顶部预览：按当前 order 渲染，隐藏的模块用虚线占位并划掉 -->
		<view class="hm-preview">
			<view class="hm-preview-bar">
				<text class="hm-preview-title">首页预览</text>
				<text class="hm-preview-hint">实时</text>
			</view>
			<view class="hm-phone">
				<view class="hm-nav" v-if="navRows.length">
					<view
						v-for="r in navRows"
						:key="'p-' + r.id"
						class="hm-nav-item"
						:class="{ 'is-off': !r.show }"
						:style="{ order: r.order }"
					>
						<text class="hm-nav-text">{{ r.name }}</text>
					</view>
				</view>
				<view class="hm-body">
					<view
						v-for="r in bodyRows"
						:key="'pb-' + r.id"
						class="hm-block"
						:class="{ 'is-off': !r.show, 'is-tall': r.id === 'notice' || r.id === 'banner' }"
						:style="{ order: r.order }"
					>
						<text class="hm-block-text">{{ r.name }}</text>
					</view>
					<view class="hm-block hm-tools" :style="{ order: fixed.tools }">
						<text class="hm-block-text">工具箱</text>
					</view>
					<view class="hm-block hm-update" :style="{ order: fixed.update }">
						<text class="hm-block-text">更新数据</text>
					</view>
				</view>
			</view>
			<text class="hm-preview-note">预览只示意上下顺序，实际大小以首页为准</text>
		</view>

		<!-- 模块开关 -->
		<view class="hm-card">
			<view class="hm-card-head">
				<text class="hm-card-title">页面内容</text>
				<text class="hm-card-desc">点一行就能开关；↑ ↓ 调上下顺序</text>
			</view>

			<view
				class="hm-row"
				v-for="(r, i) in bodyRows"
				:key="r.id"
				:class="{ 'is-off': !r.show }"
				@click="toggle(r.id)"
			>
				<view class="hm-row-main">
					<view class="hm-row-top">
						<text class="hm-dot" :class="'is-' + r.id"></text>
						<text class="hm-row-name">{{ r.name }}</text>
					</view>
					<text class="hm-row-desc">{{ r.desc }}</text>
				</view>
				<view class="hm-row-ops">
					<view class="hm-mv" :class="{ 'is-disabled': i === 0 }" @click.stop="move(r.id, -1)">
						<text class="hm-mv-text">↑</text>
					</view>
					<view class="hm-mv" :class="{ 'is-disabled': i === bodyRows.length - 1 }" @click.stop="move(r.id, 1)">
						<text class="hm-mv-text">↓</text>
					</view>
					<view class="hm-sw" :class="{ 'is-on': r.show }">
						<view class="hm-sw-knob"></view>
					</view>
				</view>
			</view>

			<view class="hm-sub-label" v-if="navRows.length">
				<text class="hm-sub-text">顶部导航栏</text>
			</view>
			<view
				class="hm-row"
				v-for="(r, i) in navRows"
				:key="r.id"
				:class="{ 'is-off': !r.show }"
				@click="toggle(r.id)"
			>
				<view class="hm-row-main">
					<view class="hm-row-top">
						<text class="hm-dot" :class="'is-' + r.id"></text>
						<text class="hm-row-name">{{ r.name }}</text>
					</view>
					<text class="hm-row-desc">{{ r.desc }}</text>
				</view>
				<view class="hm-row-ops">
					<view class="hm-mv" :class="{ 'is-disabled': i === 0 }" @click.stop="move(r.id, -1)">
						<text class="hm-mv-text">↑</text>
					</view>
					<view class="hm-mv" :class="{ 'is-disabled': i === navRows.length - 1 }" @click.stop="move(r.id, 1)">
						<text class="hm-mv-text">↓</text>
					</view>
					<view class="hm-sw" :class="{ 'is-on': r.show }">
						<view class="hm-sw-knob"></view>
					</view>
				</view>
			</view>

			<text class="hm-note">工具箱里各工具的顺序，请回首页点「管理」调整。</text>
		</view>

		<!-- 近期消息版式 -->
		<view class="hm-card">
			<view class="hm-card-head">
				<text class="hm-card-title">近期消息样式</text>
				<text class="hm-card-desc">活动 / 复刻倒计时怎么摆</text>
			</view>
			<view class="hm-opts">
				<view
					class="hm-opt"
					v-for="o in recentStyles"
					:key="o.value"
					:class="{ 'is-on': recentStyle === o.value }"
					@click="pickRecent(o.value)"
				>
					<view class="hm-opt-demo" :class="'demo-' + o.value">
						<view class="demo-img"></view>
						<view class="demo-side"></view>
					</view>
					<text class="hm-opt-name">{{ o.name }}</text>
					<text class="hm-opt-desc">{{ o.desc }}</text>
				</view>
			</view>
		</view>

		<!-- 工具展示样式 -->
		<view class="hm-card">
			<view class="hm-card-head">
				<text class="hm-card-title">工具展示样式</text>
				<text class="hm-card-desc">只影响工具卡片的排列方式</text>
			</view>
			<view class="hm-opts">
				<view
					class="hm-opt"
					v-for="o in layoutOptions"
					:key="o.value"
					:class="{ 'is-on': layout === o.value }"
					@click="layout = o.value"
				>
					<view class="hm-opt-demo" :class="'demo-' + o.value">
						<view class="demo-cell" v-for="n in 4" :key="n"></view>
					</view>
					<text class="hm-opt-name">{{ o.name }}</text>
					<text class="hm-opt-desc">{{ o.desc }}</text>
				</view>
			</view>
		</view>

		<view class="hm-footer">
			<view class="hm-btn hm-btn-reset" @click="onReset">
				<text class="hm-btn-text">恢复默认</text>
			</view>
			<view class="hm-btn hm-btn-save" @click="onSave">
				<text class="hm-btn-text is-save">保存</text>
			</view>
		</view>
	</view>
</template>

<script>
import * as homeModules from "@/utils/homeModules.js";

export default {
	data() {
		return {
			cfg: homeModules.normalize(null),
			fixed: homeModules.FIXED_ORDER,
			recentStyle: "merged",
			recentStyles: homeModules.RECENT_STYLES,
			layout: "grid",
			layoutOptions: [
				{ value: "grid", name: "宫格", desc: "两列卡片" },
				{ value: "list", name: "列表", desc: "一行一个" },
				{ value: "minimal", name: "收纳", desc: "核心 + 更多" }
			]
		};
	},
	computed: {
		// 直接产出「可直接渲染的整行对象」，模板里不再碰 cfg[id].xxx ——
		// 之前模板里直接写 cfg[m.id].order，cfg 还没加载时读到 undefined 会抛错，
		// 整个 v-for 变空，页面就成了「有标题没内容、点不了」的样子。
		bodyRows() {
			return this.rowsOf("body");
		},
		navRows() {
			return this.rowsOf("nav");
		}
	},
	onLoad() {
		this.cfg = homeModules.readConfig();
		this.recentStyle = homeModules.readRecentStyle();
		let saved = "grid";
		try {
			const v = uni.getStorageSync("homeLayout");
			if (["grid", "list", "minimal"].indexOf(v) >= 0) saved = v;
		} catch (e) {}
		this.layout = saved;
	},
	methods: {
		rowsOf(zone) {
			const cfg = this.cfg || {};
			return homeModules.HOME_MODULES.filter((m) => m.zone === zone)
				.map((m) => {
					const c = cfg[m.id] || {};
					return {
						id: m.id,
						name: m.name,
						desc: m.desc,
						show: c.show !== false,
						order: Number.isFinite(Number(c.order)) ? Number(c.order) : m.order
					};
				})
				.sort((a, b) => a.order - b.order);
		},
		toggle(id) {
			const cur = this.cfg[id] || { show: true, order: 10 };
			const next = {};
			next[id] = { show: !(cur.show !== false), order: cur.order };
			this.cfg = Object.assign({}, this.cfg, next);
		},
		move(id, dir) {
			this.cfg = homeModules.moveModule(this.cfg, id, dir);
		},
		pickRecent(v) {
			this.recentStyle = v === "card" ? "card" : "merged";
		},
		onReset() {
			uni.showModal({
				title: "恢复默认",
				content: "模块显示与位置、近期消息样式、工具展示样式都会回到默认值。",
				success: (res) => {
					if (!res.confirm) return;
					this.cfg = homeModules.resetConfig();
					this.recentStyle = "merged";
					this.layout = "grid";
				}
			});
		},
		onSave() {
			const ok = homeModules.saveConfig(this.cfg);
			homeModules.saveRecentStyle(this.recentStyle);
			try {
				uni.setStorageSync("homeLayout", this.layout);
			} catch (e) {}
			uni.showToast({ title: ok ? "已保存" : "保存失败", icon: ok ? "success" : "none" });
			if (ok) setTimeout(() => uni.navigateBack(), 500);
		}
	}
};
</script>

<style scoped>
.hm-page {
	min-height: 100vh;
	padding: 20rpx 24rpx 200rpx;
	background: #f4f5f7;
	box-sizing: border-box;
}

/* ---- 预览 ---- */
.hm-preview {
	padding: 22rpx 22rpx 16rpx;
	background: #fff;
	border-radius: 20rpx;
	box-shadow: 0 4rpx 18rpx rgba(0, 0, 0, 0.04);
}
.hm-preview-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 16rpx;
}
.hm-preview-title {
	font-size: 27rpx;
	font-weight: 600;
	color: #26282e;
}
.hm-preview-hint {
	padding: 2rpx 12rpx;
	font-size: 20rpx;
	color: #2b7bd6;
	background: rgba(43, 123, 214, 0.1);
	border-radius: 999rpx;
}
.hm-phone {
	padding: 14rpx;
	border-radius: 16rpx;
	background: #f7f8fa;
}
.hm-nav {
	display: flex;
	flex-direction: row;
	margin-bottom: 10rpx;
}
.hm-nav-item {
	display: flex;
	align-items: center;
	justify-content: center;
	flex: 1;
	height: 44rpx;
	margin-right: 8rpx;
	border-radius: 10rpx;
	background: #e9f1fd;
}
.hm-nav-item:last-child {
	margin-right: 0;
}
.hm-nav-text {
	font-size: 19rpx;
	color: #2b7bd6;
}
.hm-body {
	display: flex;
	flex-direction: column;
}
.hm-block {
	display: flex;
	align-items: center;
	justify-content: center;
	height: 48rpx;
	margin-bottom: 8rpx;
	border-radius: 10rpx;
	background: #eceef2;
}
.hm-block:last-child {
	margin-bottom: 0;
}
.hm-block.is-tall {
	height: 76rpx;
}
.hm-block.hm-tools {
	background: #e8f1ea;
}
.hm-block.hm-update {
	background: #eef0f4;
}
.hm-block-text {
	font-size: 19rpx;
	color: #5b616e;
}
.hm-block.is-off {
	background: transparent;
	border: 2rpx dashed #d6d9e0;
}
.hm-block.is-off .hm-block-text {
	color: #b7bcc7;
	text-decoration: line-through;
}
.hm-nav-item.is-off {
	background: transparent;
	border: 2rpx dashed #d6d9e0;
}
.hm-nav-item.is-off .hm-nav-text {
	color: #b7bcc7;
	text-decoration: line-through;
}
.hm-preview-note {
	display: block;
	margin-top: 12rpx;
	font-size: 19rpx;
	color: #a8adb8;
	text-align: center;
}

/* ---- 卡片 ---- */
.hm-card {
	margin-top: 20rpx;
	padding: 4rpx 24rpx 16rpx;
	background: #fff;
	border-radius: 20rpx;
	box-shadow: 0 4rpx 18rpx rgba(0, 0, 0, 0.04);
}
.hm-card-head {
	display: flex;
	flex-direction: column;
	padding: 20rpx 0 6rpx;
}
.hm-card-title {
	font-size: 28rpx;
	font-weight: 600;
	color: #26282e;
}
.hm-card-desc {
	margin-top: 4rpx;
	font-size: 21rpx;
	color: #9aa0aa;
}
.hm-sub-label {
	padding: 22rpx 0 2rpx;
	border-top: 1rpx solid #f0f1f4;
}
.hm-sub-text {
	font-size: 21rpx;
	color: #9aa0aa;
}

/* ---- 行 ---- */
.hm-row {
	display: flex;
	flex-direction: row;
	align-items: center;
	padding: 20rpx 0;
	border-bottom: 1rpx solid #f4f5f7;
}
.hm-row:last-child {
	border-bottom: none;
}
.hm-row-main {
	display: flex;
	flex-direction: column;
	flex: 1;
	min-width: 0;
}
.hm-row-top {
	display: flex;
	flex-direction: row;
	align-items: center;
}
.hm-dot {
	width: 8rpx;
	height: 8rpx;
	margin-right: 10rpx;
	border-radius: 50%;
	background: #c9ced8;
}
.hm-dot.is-recent,
.hm-dot.is-banner {
	background: #f0a02a;
}
.hm-dot.is-notice {
	background: #f5453a;
}
.hm-dot.is-tools {
	background: #46a758;
}
.hm-dot.is-status {
	background: #8b93a3;
}
.hm-row-name {
	font-size: 27rpx;
	color: #26282e;
}
.hm-row.is-off .hm-row-name {
	color: #b0b5bf;
}
.hm-row-desc {
	margin-top: 4rpx;
	margin-left: 18rpx;
	font-size: 21rpx;
	color: #a3a8b3;
}
.hm-row.is-off .hm-row-desc {
	color: #c3c8d1;
}

/* ---- 行内操作 ---- */
.hm-row-ops {
	display: flex;
	flex-direction: row;
	align-items: center;
	flex-shrink: 0;
}
.hm-mv {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 56rpx;
	height: 56rpx;
	margin-right: 8rpx;
	border-radius: 12rpx;
	background: #f2f4f8;
}
.hm-mv:active {
	background: #e6e9f0;
}
.hm-mv.is-disabled {
	opacity: 0.28;
}
.hm-mv-text {
	font-size: 24rpx;
	color: #5b616e;
}

/* 自绘开关：小程序原生 switch 尺寸/配色各端不一致，这里用 view 画，点整行也能切 */
.hm-sw {
	position: relative;
	width: 84rpx;
	height: 48rpx;
	border-radius: 999rpx;
	background: #d8dce4;
	transition: background 0.2s ease;
}
.hm-sw.is-on {
	background: #35c05a;
}
.hm-sw-knob {
	position: absolute;
	top: 4rpx;
	left: 4rpx;
	width: 40rpx;
	height: 40rpx;
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 2rpx 6rpx rgba(0, 0, 0, 0.18);
	transition: left 0.2s ease;
}
.hm-sw.is-on .hm-sw-knob {
	left: 40rpx;
}

.hm-note {
	display: block;
	padding: 16rpx 0 4rpx;
	font-size: 20rpx;
	line-height: 1.5;
	color: #a3a8b3;
}

/* ---- 选项卡（近期消息样式 / 工具展示样式） ---- */
.hm-opts {
	display: flex;
	flex-direction: row;
	margin-top: 12rpx;
}
.hm-opt {
	display: flex;
	flex-direction: column;
	align-items: center;
	flex: 1;
	margin-right: 12rpx;
	padding: 16rpx 10rpx 14rpx;
	border: 2rpx solid #eceef2;
	border-radius: 16rpx;
	background: #fafbfc;
}
.hm-opt:last-child {
	margin-right: 0;
}
.hm-opt.is-on {
	border-color: #2b7bd6;
	background: rgba(43, 123, 214, 0.06);
}
.hm-opt-demo {
	display: flex;
	flex-direction: row;
	align-items: stretch;
	width: 100%;
	height: 62rpx;
	padding: 8rpx;
	box-sizing: border-box;
	border-radius: 10rpx;
	background: #eef0f4;
}
.demo-img {
	flex: 1;
	border-radius: 6rpx;
	background: #cfd6e2;
}
.demo-side {
	width: 34rpx;
	margin-left: 6rpx;
	border-radius: 6rpx;
	background: #f3b962;
}
/* 横条版：图在上面一整行，卡在下面一整行 */
.demo-card {
	flex-direction: column;
}
.demo-card .demo-img {
	flex: 1;
	width: 100%;
}
.demo-card .demo-side {
	width: 100%;
	height: 18rpx;
	margin: 6rpx 0 0;
}
/* 宫格 / 列表 / 收纳 示意 */
.demo-grid {
	flex-wrap: wrap;
	align-content: flex-start;
}
.demo-grid .demo-cell {
	flex: 0 0 46%;
	height: 20rpx;
	margin: 0 6rpx 6rpx 0;
}
.demo-cell {
	flex: 1;
	margin-right: 5rpx;
	border-radius: 5rpx;
	background: #cfd6e2;
}
.demo-cell:last-child {
	margin-right: 0;
}
.demo-list {
	flex-direction: column;
}
.demo-list .demo-cell {
	width: 100%;
	height: 10rpx;
	flex: none;
	margin: 0 0 5rpx;
}
.demo-list .demo-cell:last-child {
	margin-bottom: 0;
}
.demo-minimal .demo-cell:first-child {
	flex: 0 0 46%;
}

.hm-opt-name {
	margin-top: 10rpx;
	font-size: 24rpx;
	font-weight: 600;
	color: #26282e;
}
.hm-opt.is-on .hm-opt-name {
	color: #2b7bd6;
}
.hm-opt-desc {
	margin-top: 2rpx;
	font-size: 19rpx;
	color: #9aa0aa;
	text-align: center;
}

/* ---- 底部按钮（固定，避免长页面要滚到底） ---- */
.hm-footer {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	display: flex;
	flex-direction: row;
	/* 先给一个纯 rpx 的兜底，再加安全区（个别基础库不认 env() 时整条会失效） */
	padding: 16rpx 24rpx;
	padding-bottom: calc(16rpx + env(safe-area-inset-bottom));
	background: rgba(255, 255, 255, 0.96);
	border-top: 1rpx solid #eceef2;
}
.hm-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	flex: 1;
	height: 84rpx;
	border-radius: 14rpx;
}
.hm-btn:active {
	opacity: 0.85;
}
.hm-btn-reset {
	margin-right: 18rpx;
	background: #eef0f4;
}
.hm-btn-save {
	background: #2b7bd6;
}
.hm-btn-text {
	font-size: 28rpx;
	color: #5b616e;
}
.hm-btn-text.is-save {
	color: #fff;
	font-weight: 600;
}
</style>
