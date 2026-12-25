<template>
	<view :class="['wbpage', 'theme-' + themeMode]">
		<!-- 头部：标题 + 刷新 + 分类 -->
		<view class="wb-head">
			<view class="wb-head-row">
				<view class="wb-head-titles">
					<text class="wb-title">官博消息</text>
					<text class="wb-sub">{{ subText }}</text>
				</view>
				<view class="wb-refresh" :class="{ 'is-loading': loading }" @click="refresh(true)">
					<text class="wb-refresh-text">{{ loading ? '刷新中…' : '刷新' }}</text>
				</view>
			</view>
			<view class="wb-tabs">
				<view
					v-for="t in tabs"
					:key="t.key"
					class="wb-tab"
					:class="{ active: filter === t.key }"
					@click="filter = t.key"
				>
					<text class="wb-tab-text">{{ t.label }} {{ t.count }}</text>
				</view>
			</view>
		</view>

		<!-- 状态：加载 / 失败 / 空 -->
		<view class="wb-state" v-if="loading && !cards.length">
			<view class="wb-spinner"></view>
			<text class="wb-state-t">正在读取官博消息…</text>
		</view>
		<view class="wb-state" v-else-if="err && !cards.length">
			<text class="wb-state-t">{{ err }}</text>
			<view class="wb-retry" @click="refresh(true)"><text class="wb-retry-text">重试</text></view>
		</view>
		<view class="wb-state" v-else-if="!shown.length">
			<text class="wb-state-t">{{ filter === 'all' ? '暂无官博消息' : '这个分类下暂时没有博文' }}</text>
			<text class="wb-state-s" v-if="filter === 'all'">服务端还没收到采集数据：先在微博页装上「微博采集」油猴脚本并填好采集令牌</text>
			<view class="wb-retry" v-if="filter !== 'all'" @click="filter = 'all'"><text class="wb-retry-text">看全部</text></view>
		</view>

		<!-- 博文列表 -->
		<view class="wb-list" v-else>
			<view class="wb-card" v-for="p in shown" :key="p.mid" @click="openDetail(p)">
				<view class="wb-card-head">
					<text class="wb-tag tag-top" v-if="p.isTop">置顶</text>
					<text class="wb-tag tag-new" v-if="p.isNew">上新</text>
					<text class="wb-target" v-if="p.targetText">{{ p.targetText }}</text>
					<text class="wb-count" v-if="p.countdown" :class="{ 'is-hot': p.hot }">{{ p.countdown }}</text>
				</view>
				<text class="wb-text">{{ p.text }}</text>
				<scroll-view v-if="p.pics.length" scroll-x class="wb-pics">
					<image
						v-for="(u, i) in p.pics"
						:key="i"
						class="wb-pic"
						:src="u"
						mode="aspectFill"
						lazy-load
						@click.stop="previewPic(p, i)"
					></image>
				</scroll-view>
				<view class="wb-foot">
					<text class="wb-time">{{ p.createdText }}</text>
					<view class="wb-btn copy" @click.stop="copyLink(p)">
						<text class="wb-btn-text">复制链接</text>
					</view>
					<view class="wb-btn detail" @click.stop="openDetail(p)">
						<text class="wb-btn-text">看详情</text>
						<text class="wb-arrow">›</text>
					</view>
				</view>
			</view>
		</view>

		<view class="wb-note" v-if="cards.length">
			<text class="wb-note-text">内容来自服务端采集存档（保留 120 天）。「看详情」在站内查看全文与配图，也可复制链接到微博打开并定位原博。</text>
		</view>
	</view>
</template>

<script>
import {
	fetchWeiboHome,
	peekWeiboHome,
	sortWeiboPosts,
	formatWeiboTime,
	countdownOf
} from "@/utils/weiboHome.js";

export default {
	data() {
		return {
			themeMode: "simple",
			posts: [],
			updatedAt: 0,
			loading: false,
			err: "",
			filter: "all",
			_profile: "https://weibo.com/u/6441489862"
		};
	},
	computed: {
		subText() {
			const base = "@明日方舟 官博自动采集";
			if (!this.updatedAt) return base + " · 暂无采集记录";
			return base + " · 最近采集 " + formatWeiboTime(this.updatedAt);
		},
		cards() {
			const now = Date.now();
			return this.posts.map((p) => {
				const cd = p.targetTime ? countdownOf(p.targetTime, now) : "";
				return Object.assign({}, p, {
					createdText: formatWeiboTime(p.createdAt),
					targetText: p.targetLabel || "",
					countdown: cd,
					hot: !!(p.targetTime && p.targetTime > now && p.targetTime - now <= 2 * 86400000)
				});
			});
		},
		tabs() {
			const all = this.cards;
			return [
				{ key: "all", label: "全部", count: all.length },
				{ key: "new", label: "上新", count: all.filter((p) => p.isNew).length },
				{ key: "top", label: "置顶", count: all.filter((p) => p.isTop).length },
				{ key: "timed", label: "带时间点", count: all.filter((p) => !!p.targetTime).length }
			];
		},
		shown() {
			const all = this.cards;
			if (this.filter === "new") return all.filter((p) => p.isNew);
			if (this.filter === "top") return all.filter((p) => p.isTop);
			if (this.filter === "timed") return all.filter((p) => !!p.targetTime);
			return all;
		}
	},
	onLoad() {
		this.loadThemeSetting();
		this.applyData(peekWeiboHome());
		this.refresh(false);
	},
	onShow() {
		this.loadThemeSetting();
		// 从详情页返回 / 后台切回：超过 60 秒顺手拉一次最新
		if (this._loadedAt && Date.now() - this._loadedAt > 60 * 1000) this.refresh(false);
	},
	onPullDownRefresh() {
		this.refresh(true).then(() => {
			try { uni.stopPullDownRefresh(); } catch (e) {}
		});
	},
	methods: {
		loadThemeSetting() {
			try {
				const t = uni.getStorageSync("themeMode");
				this.themeMode = t && ["simple", "ak", "ark", "jieyuan", "liquid", "liquidDark"].indexOf(t) > -1 ? t : "simple";
			} catch (e) {
				this.themeMode = "simple";
			}
		},
		applyData(wb) {
			if (!wb) return;
			this.posts = sortWeiboPosts(wb.posts);
			this.updatedAt = Number(wb.updatedAt) || 0;
			if (wb.profile) this._profile = wb.profile;
		},
		async refresh(force) {
			if (this.loading) return;
			this.loading = true;
			this.err = "";
			try {
				const wb = await fetchWeiboHome({ force: !!force });
				if (wb) {
					this.applyData(wb);
					this._loadedAt = Date.now();
				} else if (!this.posts.length) {
					this.err = "官博消息暂时读取不到，请检查网络后重试";
				} else {
					uni.showToast({ title: "刷新失败，先看上次的结果", icon: "none", duration: 1600 });
				}
			} catch (e) {
				if (!this.posts.length) this.err = "官博消息暂时读取不到，请检查网络后重试";
			} finally {
				this.loading = false;
			}
		},
		openDetail(p) {
			if (!p || !p.mid) return;
			uni.navigateTo({
				url: "/packageA/weibo-detail/weibo-detail?mid=" + encodeURIComponent(p.mid),
				fail: () => uni.showToast({ title: "博文详情打开失败，请稍后再试", icon: "none" })
			});
		},
		copyLink(p) {
			const link = (p && p.link) || "";
			if (!link) return;
			uni.setClipboardData({
				data: link,
				success: () => uni.showToast({ title: "博文链接已复制", icon: "none", duration: 1800 })
			});
		},
		previewPic(p, idx) {
			const urls = (p && p.pics) || [];
			if (!urls.length) return;
			uni.previewImage({ current: urls[idx] || urls[0], urls });
		}
	}
};
</script>

<style>
/* ===== 官博消息（主题变量：默认深色，浅色/皮肤见下） ===== */
.wbpage {
	--wb-bg: #0d0f12;
	--wb-fg: #eef1f6;
	--wb-sub: #8b93a3;
	--wb-card: rgba(255, 255, 255, 0.045);
	--wb-card-border: rgba(255, 255, 255, 0.09);
	--wb-card-shadow: none;
	--wb-text: #c3cad6;
	--wb-dim: #6a7484;
	--wb-accent: #e8452c;
	--wb-accent-soft: rgba(232, 69, 44, 0.16);
	--wb-chip: rgba(255, 255, 255, 0.06);
	--wb-chip-fg: #b9c1cf;
	--wb-target-fg: #cfd05a;
	--wb-target-bg: rgba(207, 208, 90, 0.14);
	min-height: 100vh;
	padding: 16px 14px 32px;
	box-sizing: border-box;
	background: var(--wb-bg);
	color: var(--wb-fg);
}
.wbpage.theme-simple,
.wbpage.theme-light {
	--wb-bg: #f5f5f5;
	--wb-fg: #1d2026;
	--wb-sub: #6b7380;
	--wb-card: #ffffff;
	--wb-card-border: rgba(20, 24, 30, 0.07);
	--wb-card-shadow: 0 2rpx 10rpx rgba(20, 24, 30, 0.05);
	--wb-text: #3f4856;
	--wb-dim: #8a8f99;
	--wb-accent: #e8452c;
	--wb-accent-soft: rgba(232, 69, 44, 0.1);
	--wb-chip: #ececec;
	--wb-chip-fg: #4f5765;
	--wb-target-fg: #8a6a12;
	--wb-target-bg: rgba(207, 190, 90, 0.24);
}
.wbpage.theme-ak {
	--wb-bg: #efefec;
	--wb-fg: #1b1d1f;
	--wb-sub: rgba(27, 29, 31, 0.62);
	--wb-card: #fdfdfb;
	--wb-card-border: rgba(27, 29, 31, 0.1);
	--wb-text: #3a3d3c;
	--wb-dim: #8d908e;
	--wb-chip: #e7e7e3;
	--wb-chip-fg: #50565a;
	--wb-target-fg: #6d6e12;
	--wb-target-bg: rgba(207, 208, 90, 0.3);
}
.wbpage.theme-ark {
	--wb-bg: #131415;
	--wb-fg: #ecebe6;
	--wb-sub: rgba(236, 235, 230, 0.62);
	--wb-card: #1b1d1e;
	--wb-card-border: rgba(236, 235, 230, 0.1);
	--wb-text: #c9c8c3;
	--wb-dim: #8b8f8c;
	--wb-chip: #232628;
	--wb-chip-fg: #c9c8c3;
	--wb-target-fg: #cfd05a;
	--wb-target-bg: rgba(207, 208, 90, 0.16);
}
.wbpage.theme-jieyuan {
	--wb-bg: #faf3e0;
	--wb-fg: #333333;
	--wb-sub: #7a6a5a;
	--wb-card: rgba(255, 255, 255, 0.9);
	--wb-card-border: rgba(226, 88, 132, 0.15);
	--wb-text: #4a4038;
	--wb-dim: #8a7a6a;
	--wb-chip: rgba(226, 88, 132, 0.08);
	--wb-chip-fg: #8a6a78;
	--wb-target-fg: #c0406e;
	--wb-target-bg: rgba(226, 88, 132, 0.12);
}
.wbpage.theme-liquid {
	--wb-bg: #e5eaf3;
	--wb-fg: #1c2333;
	--wb-sub: #5a6478;
	--wb-card: #f7f9fc;
	--wb-card-border: rgba(60, 60, 67, 0.08);
	--wb-card-shadow: 0 2rpx 10rpx rgba(31, 41, 71, 0.06);
	--wb-text: #3a4356;
	--wb-dim: #7b8496;
	--wb-chip: #e9eef7;
	--wb-chip-fg: #4a566e;
	--wb-target-fg: #3d6fd6;
	--wb-target-bg: rgba(61, 111, 214, 0.12);
}
.wbpage.theme-liquidDark {
	--wb-bg: #101219;
	--wb-fg: #eef1f6;
	--wb-sub: #8b93a3;
	--wb-card: #191d27;
	--wb-card-border: rgba(255, 255, 255, 0.08);
	--wb-text: #c2c8d4;
	--wb-dim: #7e8697;
	--wb-chip: #1f2430;
	--wb-chip-fg: #9aa2b3;
	--wb-target-fg: #cfd05a;
	--wb-target-bg: rgba(207, 208, 90, 0.16);
}

.wb-head {
	padding: 4px 4px 12px;
}
.wb-head-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
}
.wb-head-titles {
	display: flex;
	flex-direction: column;
	min-width: 0;
}
.wb-title {
	font: 800 21px/1.3 "PingFang SC", system-ui, sans-serif;
	letter-spacing: -0.01em;
}
.wb-sub {
	margin-top: 4px;
	font-size: 12px;
	color: var(--wb-sub);
}
.wb-refresh {
	flex: none;
	padding: 6px 14px;
	border-radius: 999px;
	background: var(--wb-chip);
}
.wb-refresh.is-loading {
	opacity: 0.6;
}
.wb-refresh-text {
	font-size: 13px;
	color: var(--wb-chip-fg);
	font-weight: 600;
}
.wb-tabs {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 12px;
}
.wb-tab {
	padding: 5px 14px;
	border-radius: 999px;
	background: var(--wb-chip);
}
.wb-tab.active {
	background: var(--wb-accent);
}
.wb-tab-text {
	font-size: 12px;
	color: var(--wb-chip-fg);
	font-weight: 600;
}
.wb-tab.active .wb-tab-text {
	color: #ffffff;
}

.wb-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
	padding: 48px 20px;
	text-align: center;
}
.wb-state-t {
	font-size: 14px;
	color: var(--wb-sub);
}
.wb-state-s {
	font-size: 12px;
	color: var(--wb-dim);
	line-height: 1.6;
}
.wb-retry {
	margin-top: 4px;
	padding: 6px 20px;
	border-radius: 999px;
	background: var(--wb-accent);
}
.wb-retry-text {
	font-size: 13px;
	color: #ffffff;
	font-weight: 600;
}
.wb-spinner {
	width: 24px;
	height: 24px;
	border-radius: 50%;
	border: 3px solid var(--wb-chip);
	border-top-color: var(--wb-accent);
	animation: wb-spin 0.9s linear infinite;
}
@keyframes wb-spin {
	to { transform: rotate(360deg); }
}

.wb-list {
	display: flex;
	flex-direction: column;
	gap: 12px;
}
.wb-card {
	padding: 14px;
	border-radius: 14px;
	background: var(--wb-card);
	border: 1px solid var(--wb-card-border);
	box-shadow: var(--wb-card-shadow);
}
.wb-card-head {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px;
	margin-bottom: 8px;
}
.wb-tag {
	padding: 1px 9px;
	border-radius: 999px;
	font-size: 11px;
	line-height: 19px;
	color: #ffffff;
	font-weight: 600;
}
.tag-top { background: #303133; }
.tag-new { background: var(--wb-accent); }
.wb-target {
	padding: 1px 7px;
	border-radius: 5px;
	font-size: 11px;
	line-height: 19px;
	color: var(--wb-target-fg);
	background: var(--wb-target-bg);
}
.wb-count {
	font-size: 11px;
	line-height: 19px;
	color: var(--wb-sub);
}
.wb-count.is-hot {
	color: var(--wb-accent);
	font-weight: 700;
}
.wb-text {
	display: block;
	font-size: 14px;
	line-height: 1.68;
	color: var(--wb-text);
	white-space: pre-wrap;
	word-break: break-word;
}
.wb-pics {
	white-space: nowrap;
	margin-top: 10px;
}
.wb-pic {
	display: inline-block;
	width: 96px;
	height: 96px;
	border-radius: 8px;
	margin-right: 6px;
	background: var(--wb-chip);
}
.wb-foot {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-top: 12px;
}
.wb-time {
	margin-right: auto;
	font-size: 11px;
	color: var(--wb-dim);
}
.wb-btn {
	display: flex;
	align-items: center;
	gap: 2px;
	padding: 5px 12px;
	border-radius: 999px;
}
.wb-btn.copy {
	background: var(--wb-chip);
}
.wb-btn.copy .wb-btn-text {
	color: var(--wb-chip-fg);
}
.wb-btn.detail {
	background: var(--wb-accent-soft);
}
.wb-btn.detail .wb-btn-text,
.wb-btn.detail .wb-arrow {
	color: var(--wb-accent);
	font-weight: 700;
}
.wb-btn-text {
	font-size: 12px;
}
.wb-arrow {
	font-size: 15px;
	line-height: 1;
	margin-left: 2px;
}
.wb-note {
	padding: 16px 6px 4px;
}
.wb-note-text {
	font-size: 11px;
	line-height: 1.6;
	color: var(--wb-dim);
}
</style>
