<template>
	<view :class="['wbpage', 'theme-' + themeMode]">
		<!-- 顶部工具条：筛选时间 / 关键字搜索 / 搜索（双列瀑布流卡片风格） -->
		<view class="wb-toolbar">
			<view class="wb-toolbar-row">
				<view class="wb-filter" :class="{ active: timeRange !== 'all' }" @click="toggleTimeMenu">
					<text class="wb-filter-text">{{ timeLabel }}</text>
					<view class="wb-filter-caret"></view>
				</view>
				<view class="wb-search">
					<view class="wb-search-icon"></view>
					<input
						class="wb-search-input"
						v-model="keyword"
						placeholder="请输入关键字"
						placeholder-class="wb-search-ph"
						confirm-type="search"
						@confirm="applySearch"
					/>
					<view class="wb-search-clear" v-if="keyword" @click="clearKeyword">
						<view class="wb-clear-a"></view>
						<view class="wb-clear-b"></view>
					</view>
				</view>
				<text class="wb-search-btn" @click="applySearch">搜索</text>
			</view>

			<!-- 当前筛选条件（可一键清除） -->
			<view class="wb-chips" v-if="hasFilter">
				<view class="wb-chip" v-if="timeRange !== 'all'" @click="selectRange('all')">
					<text class="wb-chip-t">{{ timeLabel }}</text>
					<text class="wb-chip-x">×</text>
				</view>
				<view class="wb-chip" v-if="appliedKeyword" @click="clearKeyword">
					<text class="wb-chip-t">“{{ appliedKeyword }}”</text>
					<text class="wb-chip-x">×</text>
				</view>
				<text class="wb-chip-count">共 {{ filtered.length }} 条</text>
			</view>
		</view>

		<!-- 时间筛选下拉 -->
		<view class="wb-mask" v-if="timeMenuOpen" @click="timeMenuOpen = false"></view>
		<view class="wb-menu" v-if="timeMenuOpen">
			<view
				v-for="opt in rangeOptions"
				:key="opt.value"
				class="wb-menu-item"
				:class="{ active: timeRange === opt.value }"
				@click="selectRange(opt.value)"
			>
				<text class="wb-menu-text">{{ opt.label }}</text>
				<view class="wb-menu-check" v-if="timeRange === opt.value"></view>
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
		<view class="wb-state" v-else-if="!filtered.length">
			<text class="wb-state-t">{{ hasFilter ? '没有符合条件的博文' : '暂无官博消息' }}</text>
			<text class="wb-state-s" v-if="hasFilter">换个关键字，或者放宽时间范围试试</text>
			<!-- #ifdef MP-TOUTIAO -->
			<text class="wb-state-s" v-else>暂无官博消息，请稍后刷新</text>
			<!-- #endif -->
			<!-- #ifndef MP-TOUTIAO -->
			<text class="wb-state-s" v-else>服务端还没收到采集数据：先在微博页装上「微博采集」油猴脚本并填好采集令牌</text>
			<!-- #endif -->
			<view class="wb-retry" v-if="hasFilter" @click="resetAll"><text class="wb-retry-text">清除筛选</text></view>
			<view class="wb-retry" v-else @click="refresh(true)"><text class="wb-retry-text">刷新</text></view>
		</view>

		<!-- 双列瀑布流卡片 -->
		<view class="wb-masonry" v-else>
			<view class="wb-col" v-for="(col, ci) in columns" :key="ci">
				<view class="wb-card" v-for="p in col" :key="p.mid" @click="openDetail(p)">
					<view class="wb-card-head">
						<text class="wb-card-tag" v-if="p.badge">{{ p.badge }}</text>
						<text class="wb-card-title">{{ p.cardTitle }}</text>
					</view>
					<!-- 正文：收起 4 行；展开后超长正文放在限高滚动区里，避免把卡片拉成一条长柱 -->
					<scroll-view
						v-if="isExpanded(p) && isLongDesc(p)"
						scroll-y
						class="wb-desc-scroll"
					>
						<view class="wb-card-desc is-open">{{ p.desc }}</view>
					</scroll-view>
					<view
						v-else
						class="wb-card-desc"
						:class="{ 'is-open': isExpanded(p) }"
						v-if="p.desc"
					>{{ isExpanded(p) ? p.desc : p.descShort }}</view>
					<view class="wb-card-meta">
						<text class="wb-card-date">{{ p.dateText }}</text>
						<text class="wb-card-count" :class="{ hot: p.hot }" v-if="p.countdown">{{ p.countdown }}</text>
					</view>
					<!-- 收起状态只放一张图（固定高度裁切，不再被长海报撑高）+ 共 N 张 -->
					<view class="wb-card-cover is-crop" v-if="!isExpanded(p) && p.cover">
						<image class="wb-cover-img is-crop" :src="p.cover" mode="aspectFill" lazy-load @click.stop="previewPic(p, 0)"></image>
						<view class="wb-cover-more" v-if="p.pics.length > 1" @click.stop="toggleExpand(p)">
							<text class="wb-cover-more-text">共 {{ p.pics.length }} 张</text>
						</view>
					</view>
					<!-- 展开状态：单图限高裁切；多图只展开前 9 张一行三张，其余在详情页看 -->
					<block v-else-if="isExpanded(p) && p.pics && p.pics.length">
						<view class="wb-card-cover is-crop" v-if="p.pics.length === 1">
							<image class="wb-cover-img is-crop" :src="p.pics[0]" mode="aspectFill" lazy-load @click.stop="previewPic(p, 0)"></image>
						</view>
						<view class="wb-card-grid" v-else>
							<view
								class="wb-card-picbox"
								v-for="(u, ui) in p.gridPics"
								:key="ui"
								@click.stop="previewPic(p, ui)"
							>
								<image class="wb-card-pic" :src="u" mode="aspectFill" lazy-load></image>
								<view class="wb-card-picmore" v-if="ui === p.gridPics.length - 1 && p.extraPics > 0" @click.stop="openDetail(p)">
									<text class="wb-card-picmore-text">+{{ p.extraPics }}</text>
								</view>
							</view>
						</view>
					</block>
					<view class="wb-card-foot">
						<!-- #ifndef MP-TOUTIAO -->
						<view class="wb-copy" @click.stop="copyLink(p)">
							<text class="wb-copy-text">复制链接</text>
						</view>
						<!-- #endif -->
						<view class="wb-foot-right">
							<view class="wb-toggle" @click.stop="toggleExpand(p)">
								<text class="wb-toggle-text">{{ isExpanded(p) ? '收起' : '展开' }}</text>
							</view>
							<text class="wb-more" @click.stop="openDetail(p)">看详情 ›</text>
						</view>
					</view>
				</view>
			</view>
		</view>

		<view class="wb-note" v-if="cards.length">
			<!-- #ifdef MP-TOUTIAO -->
			<text class="wb-note-text">内容来自服务端采集存档（保留 120 天）。点击卡片在站内查看全文与配图。</text>
			<!-- #endif -->
			<!-- #ifndef MP-TOUTIAO -->
			<text class="wb-note-text">内容来自服务端采集存档（保留 120 天）。点击卡片在站内查看全文与配图，或复制链接到微博打开原博。</text>
			<!-- #endif -->
		</view>
	</view>
</template>

<script>
import { IS_DOUYIN } from "@/utils/platform.js";
import {
	fetchWeiboHome,
	peekWeiboHome,
	sortWeiboPosts,
	countdownOf
} from "@/utils/weiboHome.js";

function pad2(n) {
	return n < 10 ? "0" + n : "" + n;
}

/** 发布时间 → YYYY-MM-DD（列表卡片日期样式） */
function dateOfPost(p) {
	let ts = Number(p && p.createdAt) || 0;
	if (!ts && p && p.targetTime) ts = Number(p.targetTime);
	if (ts) {
		const d = new Date(ts);
		if (!isNaN(d.getTime())) {
			return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
		}
	}
	const label = String((p && p.targetLabel) || "");
	const m = label.match(/^(\d{4}-\d{1,2}-\d{1,2})/);
	return m ? m[1] : "";
}

/**
 * 把一条博文拆成卡片要的字段：
 *   cardTitle：优先取 〓标题〓 里的文字（多段用 ｜ 分隔时取最后一段），否则取首句
 *   desc     ：去掉话题标签与标题后的正文
 *   badge    ：置顶 / 上新
 */
function decoratePost(p, nowMs) {
	const raw = String((p && p.text) || "").replace(/\r/g, "");
	const lines = raw.split(/\n+/).map((s) => s.trim()).filter(Boolean);
	let title = "";
	let titleIdx = -1;
	let titleRemain = "";

	for (let i = 0; i < lines.length; i++) {
		const m = lines[i].match(/〓\s*([^〓]+?)\s*〓/);
		if (m) {
			let t = m[1].replace(/\s+/g, " ").trim();
			const parts = t.split(/[｜|]/).map((x) => x.trim()).filter(Boolean);
			if (parts.length > 1 && parts[parts.length - 1].length >= 2) t = parts[parts.length - 1];
			title = t;
			titleIdx = i;
			titleRemain = lines[i].replace(/〓\s*[^〓]+?\s*〓/, "").trim();
			if (/^(上新|开启|公开|预告|资讯|情报)$/.test(titleRemain)) titleRemain = "";
			break;
		}
	}

	if (!title) {
		for (let i = 0; i < lines.length; i++) {
			const cleaned = lines[i].replace(/#[^#\s]+#?/g, " ").replace(/\s+/g, " ").trim();
			if (cleaned.length >= 2) {
				title = cleaned.length > 22 ? cleaned.slice(0, 22) + "…" : cleaned;
				titleIdx = i;
				titleRemain = "";
				break;
			}
		}
	}
	if (!title) title = p.isTop ? "置顶博文" : "官博上新";

	const rest = [];
	if (titleRemain) rest.push(titleRemain);
	for (let i = 0; i < lines.length; i++) {
		if (i === titleIdx) continue;
		const cleaned = lines[i].replace(/#[^#\s]+#?/g, " ").replace(/\s+/g, " ").trim();
		if (cleaned) rest.push(cleaned);
	}
	let desc = rest.join(" ");
	if (!desc) desc = raw.trim();

	const cd = p.targetTime ? countdownOf(p.targetTime, nowMs) : "";
	return Object.assign({}, p, {
		// 后台「人工提炼」填了标题时优先展示（如 CP33场贩）
		cardTitle: p.label || title,
		desc,
		badge: p.isTop ? "置顶" : (p.isNew ? "上新" : ""),
		dateText: dateOfPost(p),
		countdown: cd,
		hot: !!(p.targetTime && p.targetTime > nowMs && p.targetTime - nowMs <= 2 * 86400000),
		cover: (p.pics && p.pics[0]) || "",
		// 列表卡片最多展开 9 张（一行三张 × 3 行），其余用 +N 让用户去详情页看
		gridPics: ((p.pics && p.pics.length > 1) ? p.pics.slice(0, 9) : []),
		extraPics: Math.max(0, ((p.pics && p.pics.length) || 0) - 9),
		descLong: desc.length > 150 || lines.length > 9,
		// 收起态直接给截断后的短摘要（CSS line-clamp 仅作兜底，避免不生效时看起来没收起）
		descShort: desc.length > 64 ? desc.slice(0, 64).replace(/\s+$/, "") + "…" : desc,
		searchText: (title + " " + desc + " " + raw).toLowerCase()
	});
}

export default {
	data() {
		return {
			themeMode: "simple",
			posts: [],
			updatedAt: 0,
			loading: false,
			err: "",
			keyword: "",
			appliedKeyword: "",
			timeRange: "all",
			timeMenuOpen: false,
			// 卡片默认收起，点「展开」看完整正文与全部配图
			expandedMap: {},
			nowTick: Date.now(),
			rangeOptions: [
				{ value: "all", label: "全部时间" },
				{ value: "7", label: "最近 7 天" },
				{ value: "30", label: "最近 30 天" },
				{ value: "90", label: "最近 90 天" }
			],
			_profile: "https://weibo.com/u/6441489862"
		};
	},
	computed: {
		timeLabel() {
			const hit = this.rangeOptions.find((o) => o.value === this.timeRange);
			return hit ? hit.label : "筛选时间";
		},
		hasFilter() {
			return this.timeRange !== "all" || !!this.appliedKeyword;
		},
		cards() {
			const now = this.nowTick || Date.now();
			return this.posts.map((p) => decoratePost(p, now));
		},
		filtered() {
			const kw = this.appliedKeyword.trim().toLowerCase();
			const days = this.timeRange === "all" ? 0 : Number(this.timeRange) || 0;
			const minTs = days ? Date.now() - days * 86400000 : 0;
			return this.cards.filter((p) => {
				if (minTs && !(Number(p.createdAt) >= minTs)) return false;
				if (kw && p.searchText.indexOf(kw) === -1) return false;
				return true;
			});
		},
		// 简易瀑布流：按估算高度把卡片分到较短的一列，避免两列高低差太大
		columns() {
			const cols = [[], []];
			const h = [0, 0];
			this.filtered.forEach((p) => {
				const idx = h[0] <= h[1] ? 0 : 1;
				cols[idx].push(p);
				// 按默认收起状态估算（4 行正文 + 固定高度首图），展开后卡片高度被限高滚动区封顶
				const textH = Math.min((p.desc || "").length, 64) * 1.6;
				const imgH = p.cover ? 316 : 0;
				h[idx] += 120 + textH + imgH;
			});
			return cols;
		}
	},
	onLoad(options) {
		this.loadThemeSetting();
		const q = options && options.q ? decodeURIComponent(String(options.q)) : "";
		if (q) {
			this.keyword = q;
			this.appliedKeyword = q;
		}
		this.applyData(peekWeiboHome());
		this.refresh(false);
	},
	onShow() {
		this.loadThemeSetting();
		this.nowTick = Date.now();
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
			this.nowTick = Date.now();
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
		toggleTimeMenu() {
			this.timeMenuOpen = !this.timeMenuOpen;
		},
		selectRange(val) {
			this.timeRange = val;
			this.timeMenuOpen = false;
		},
		applySearch() {
			this.appliedKeyword = String(this.keyword || "").trim();
		},
		clearKeyword() {
			this.keyword = "";
			this.appliedKeyword = "";
		},
		resetAll() {
			this.timeRange = "all";
			this.keyword = "";
			this.appliedKeyword = "";
		},
		isExpanded(p) {
			return !!(p && p.mid && this.expandedMap[p.mid]);
		},
		isLongDesc(p) {
			return !!(p && p.descLong);
		},
		toggleExpand(p) {
			if (!p || !p.mid) return;
			const next = Object.assign({}, this.expandedMap);
			if (next[p.mid]) delete next[p.mid];
			else next[p.mid] = true;
			this.expandedMap = next;
		},
		openDetail(p) {
			if (!p || !p.mid) return;
			uni.navigateTo({
				url: "/packageA/weibo-detail/weibo-detail?mid=" + encodeURIComponent(p.mid),
				fail: () => uni.showToast({ title: "博文详情打开失败，请稍后再试", icon: "none" })
			});
		},
		copyLink(p) {
			if (IS_DOUYIN) return;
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
	min-height: 100vh;
	padding-bottom: 40rpx;
	box-sizing: border-box;
	background: var(--wb-bg);
	color: var(--wb-fg);
}
.wbpage.theme-simple,
.wbpage.theme-light {
	--wb-bg: #f6f6f7;
	--wb-fg: #1d2026;
	--wb-sub: #6b7380;
	--wb-card: #ffffff;
	--wb-card-border: rgba(20, 24, 30, 0.05);
	--wb-card-shadow: 0 2rpx 12rpx rgba(20, 24, 30, 0.05);
	--wb-text: #3f4856;
	--wb-dim: #8a8f99;
	--wb-accent: #e8452c;
	--wb-accent-soft: rgba(232, 69, 44, 0.1);
	--wb-chip: #eeeeef;
	--wb-chip-fg: #4f5765;
}
.wbpage.theme-ak {
	--wb-bg: #efefec;
	--wb-fg: #1b1d1f;
	--wb-sub: rgba(27, 29, 31, 0.62);
	--wb-card: #fdfdfb;
	--wb-card-border: rgba(27, 29, 31, 0.1);
	--wb-card-shadow: 0 2rpx 12rpx rgba(27, 29, 31, 0.04);
	--wb-text: #3a3d3c;
	--wb-dim: #8d908e;
	--wb-chip: #e7e7e3;
	--wb-chip-fg: #50565a;
	--wb-accent: #f6540e;
	--wb-accent-soft: rgba(246, 84, 14, 0.1);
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
	--wb-accent: #f6540e;
	--wb-accent-soft: rgba(246, 84, 14, 0.16);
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
	--wb-accent: #e25884;
	--wb-accent-soft: rgba(226, 88, 132, 0.12);
}
.wbpage.theme-liquid {
	--wb-bg: #e5eaf3;
	--wb-fg: #1c2333;
	--wb-sub: #5a6478;
	--wb-card: #f7f9fc;
	--wb-card-border: rgba(60, 60, 67, 0.08);
	--wb-card-shadow: 0 2rpx 12rpx rgba(41, 41, 71, 0.06);
	--wb-text: #3a4356;
	--wb-dim: #7b8496;
	--wb-chip: #e9eef7;
	--wb-chip-fg: #4a566e;
	--wb-accent: #3d6fd6;
	--wb-accent-soft: rgba(61, 111, 214, 0.12);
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
	--wb-accent: #6b8ff5;
	--wb-accent-soft: rgba(107, 143, 245, 0.16);
}

/* ===== 顶部工具条 ===== */
.wb-toolbar {
	position: sticky;
	top: 0;
	z-index: 30;
	padding: 18rpx 22rpx 12rpx;
	background: var(--wb-bg);
}
.wb-toolbar-row {
	display: flex;
	align-items: center;
	gap: 16rpx;
}
.wb-filter {
	flex: none;
	display: flex;
	align-items: center;
	height: 64rpx;
	padding: 0 20rpx;
	border-radius: 14rpx;
	border: 2rpx solid var(--wb-card-border);
	background: var(--wb-card);
	color: var(--wb-sub);
}
.wb-filter.active {
	border-color: var(--wb-accent);
	color: var(--wb-accent);
}
.wb-filter-text {
	font-size: 24rpx;
	font-weight: 500;
	line-height: 1;
}
.wb-filter-caret {
	width: 10rpx;
	height: 10rpx;
	border-right: 3rpx solid currentColor;
	border-bottom: 3rpx solid currentColor;
	transform: rotate(45deg);
	margin-left: 8rpx;
	margin-top: -6rpx;
}
.wb-search {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	height: 64rpx;
	padding: 0 18rpx;
	border-radius: 999rpx;
	background: var(--wb-chip);
}
.wb-search-icon {
	flex: none;
	position: relative;
	width: 22rpx;
	height: 22rpx;
	border: 3rpx solid var(--wb-sub);
	border-radius: 50%;
	margin: 0 14rpx 0 4rpx;
}
.wb-search-icon::after {
	content: "";
	position: absolute;
	right: -9rpx;
	bottom: -7rpx;
	width: 12rpx;
	height: 3rpx;
	border-radius: 2rpx;
	background: var(--wb-sub);
	transform: rotate(45deg);
}
.wb-search-input {
	flex: 1;
	min-width: 0;
	height: 64rpx;
	font-size: 26rpx;
	color: var(--wb-fg);
}
.wb-search-ph {
	color: var(--wb-dim);
	font-size: 26rpx;
}
.wb-search-clear {
	flex: none;
	width: 36rpx;
	height: 36rpx;
	margin-left: 8rpx;
	position: relative;
	border-radius: 50%;
	background: var(--wb-card-border);
}
.wb-clear-a,
.wb-clear-b {
	position: absolute;
	left: 50%;
	top: 50%;
	width: 18rpx;
	height: 3rpx;
	border-radius: 2rpx;
	background: var(--wb-sub);
}
.wb-clear-a { transform: translate(-50%, -50%) rotate(45deg); }
.wb-clear-b { transform: translate(-50%, -50%) rotate(-45deg); }
.wb-search-btn {
	flex: none;
	padding: 8rpx 4rpx;
	font-size: 27rpx;
	font-weight: 600;
	color: var(--wb-accent);
}
.wb-chips {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 12rpx;
	margin-top: 14rpx;
}
.wb-chip {
	display: flex;
	align-items: center;
	padding: 6rpx 14rpx;
	border-radius: 999rpx;
	background: var(--wb-accent-soft);
}
.wb-chip-t {
	font-size: 22rpx;
	color: var(--wb-accent);
	font-weight: 600;
}
.wb-chip-x {
	margin-left: 8rpx;
	font-size: 24rpx;
	line-height: 1;
	color: var(--wb-accent);
	opacity: 0.8;
}
.wb-chip-count {
	font-size: 22rpx;
	color: var(--wb-dim);
	margin-left: 4rpx;
}

/* ===== 时间筛选下拉 ===== */
.wb-mask {
	position: fixed;
	left: 0;
	right: 0;
	top: 0;
	bottom: 0;
	z-index: 35;
}
.wb-menu {
	position: absolute;
	left: 22rpx;
	top: 92rpx;
	z-index: 40;
	min-width: 240rpx;
	padding: 10rpx 0;
	border-radius: 18rpx;
	background: var(--wb-card);
	border: 1px solid var(--wb-card-border);
	box-shadow: 0 10rpx 32rpx rgba(0, 0, 0, 0.14);
}
.wb-menu-item {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 24rpx;
	padding: 20rpx 26rpx;
}
.wb-menu-text {
	font-size: 26rpx;
	color: var(--wb-text);
}
.wb-menu-item.active .wb-menu-text {
	color: var(--wb-accent);
	font-weight: 700;
}
.wb-menu-check {
	width: 22rpx;
	height: 12rpx;
	border-left: 4rpx solid var(--wb-accent);
	border-bottom: 4rpx solid var(--wb-accent);
	transform: rotate(-45deg);
	margin-top: -4rpx;
}

/* ===== 状态 ===== */
.wb-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 14rpx;
	padding: 120rpx 40rpx;
	text-align: center;
}
.wb-state-t {
	font-size: 28rpx;
	color: var(--wb-sub);
}
.wb-state-s {
	font-size: 23rpx;
	color: var(--wb-dim);
	line-height: 1.6;
}
.wb-retry {
	margin-top: 8rpx;
	padding: 12rpx 40rpx;
	border-radius: 999rpx;
	background: var(--wb-accent);
}
.wb-retry-text {
	font-size: 26rpx;
	color: #ffffff;
	font-weight: 600;
}
.wb-spinner {
	width: 44rpx;
	height: 44rpx;
	border-radius: 50%;
	border: 5rpx solid var(--wb-chip);
	border-top-color: var(--wb-accent);
	animation: wb-spin 0.9s linear infinite;
}
@keyframes wb-spin {
	to { transform: rotate(360deg); }
}

/* ===== 双列瀑布流卡片 ===== */
.wb-masonry {
	display: flex;
	align-items: flex-start;
	gap: 18rpx;
	padding: 6rpx 22rpx 0;
}
.wb-col {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 18rpx;
}
.wb-card {
	padding: 22rpx;
	border-radius: 20rpx;
	background: var(--wb-card);
	border: 1px solid var(--wb-card-border);
	box-shadow: var(--wb-card-shadow);
	box-sizing: border-box;
}
.wb-card-head {
	display: flex;
	align-items: flex-start;
	gap: 10rpx;
}
.wb-card-tag {
	flex: none;
	margin-top: 4rpx;
	padding: 2rpx 12rpx;
	border-radius: 8rpx;
	background: var(--wb-accent-soft);
	color: var(--wb-accent);
	font-size: 20rpx;
	line-height: 32rpx;
	font-weight: 700;
}
.wb-card-title {
	flex: 1;
	min-width: 0;
	font-size: 29rpx;
	line-height: 1.45;
	font-weight: 700;
	color: var(--wb-fg);
	word-break: break-word;
}
.wb-card-desc {
	display: -webkit-box;
	margin-top: 10rpx;
	font-size: 24rpx;
	line-height: 1.6;
	color: var(--wb-sub);
	-webkit-line-clamp: 4;
	-webkit-box-orient: vertical;
	overflow: hidden;
	white-space: pre-wrap;
	word-break: break-word;
}
.wb-card-desc.is-open {
	display: block;
	overflow: visible;
}
/* 展开后的超长正文：限高滚动，卡片不会被撑成超长柱 */
.wb-desc-scroll {
	width: 100%;
	height: 460rpx;
	margin-top: 10rpx;
}
.wb-desc-scroll .wb-card-desc {
	margin-top: 0;
}
.wb-card-meta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10rpx;
	margin-top: 12rpx;
}
.wb-card-date {
	font-size: 22rpx;
	color: var(--wb-dim);
}
.wb-card-count {
	flex: none;
	font-size: 21rpx;
	font-weight: 600;
	color: var(--wb-sub);
}
.wb-card-count.hot {
	color: var(--wb-accent);
}
.wb-card-cover {
	position: relative;
	margin-top: 16rpx;
	border-radius: 14rpx;
	overflow: hidden;
	background: var(--wb-chip);
}
/* 封面固定高度裁切：无论长海报还是方图，占据的高度都一样，列表不会突然拉长 */
.wb-card-cover.is-crop {
	height: 300rpx;
}
.wb-cover-img {
	display: block;
	width: 100%;
}
.wb-cover-img.is-crop {
	width: 100%;
	height: 100%;
}
.wb-cover-more {
	position: absolute;
	right: 12rpx;
	bottom: 12rpx;
	padding: 4rpx 16rpx;
	border-radius: 999rpx;
	background: rgba(0, 0, 0, 0.55);
}
.wb-cover-more-text {
	font-size: 20rpx;
	color: #ffffff;
	line-height: 1.4;
}
.wb-card-grid {
	display: flex;
	flex-wrap: wrap;
	gap: 8rpx;
	margin-top: 16rpx;
}
.wb-card-picbox {
	position: relative;
	width: calc((100% - 16rpx) / 3);
	height: 0;
	padding-bottom: calc((100% - 16rpx) / 3);
	border-radius: 10rpx;
	overflow: hidden;
	background: var(--wb-chip);
	flex: none;
}
.wb-card-pic {
	position: absolute;
	left: 0;
	top: 0;
	width: 100%;
	height: 100%;
}
.wb-card-picmore {
	position: absolute;
	left: 0;
	top: 0;
	right: 0;
	bottom: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	background: rgba(0, 0, 0, 0.5);
}
.wb-card-picmore-text {
	font-size: 30rpx;
	font-weight: 700;
	color: #ffffff;
}
.wb-card-foot {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	margin-top: 16rpx;
	padding-top: 14rpx;
	border-top: 1px solid var(--wb-card-border);
}
.wb-copy {
	padding: 6rpx 16rpx;
	border-radius: 999rpx;
	background: var(--wb-chip);
}
.wb-copy-text {
	font-size: 21rpx;
	color: var(--wb-chip-fg);
}
.wb-foot-right {
	display: flex;
	align-items: center;
	gap: 16rpx;
}
.wb-toggle {
	padding: 6rpx 16rpx;
	border-radius: 999rpx;
	background: var(--wb-chip);
}
.wb-toggle-text {
	font-size: 21rpx;
	color: var(--wb-chip-fg);
	font-weight: 600;
}
.wb-more {
	font-size: 23rpx;
	font-weight: 700;
	color: var(--wb-accent);
}
.wb-note {
	padding: 24rpx 28rpx 0;
}
.wb-note-text {
	font-size: 21rpx;
	line-height: 1.6;
	color: var(--wb-dim);
}
</style>
