<template>
	<view :class="['wbdpage', 'theme-' + themeMode]">
		<!-- 加载中 -->
		<view class="wbd-state" v-if="loading && !post">
			<view class="wbd-spinner"></view>
			<text class="wbd-state-t">正在打开博文…</text>
		</view>

		<!-- 找不到（已过期清理 / 无网络） -->
		<view class="wbd-state" v-else-if="!post">
			<text class="wbd-state-t">{{ err || '没有找到这条博文' }}</text>
			<!-- #ifdef MP-TOUTIAO -->
			<text class="wbd-state-s">服务端只保留最近 120 天的官博博文。</text>
			<!-- #endif -->
			<!-- #ifndef MP-TOUTIAO -->
			<text class="wbd-state-s">服务端只保留最近 120 天的官博博文；也可以在微博里直接查看原博。</text>
			<!-- #endif -->
			<view class="wbd-state-actions">
				<view class="wbd-btn primary" @click="goList"><text class="wbd-btn-text">去官博消息列表</text></view>
				<!-- #ifndef MP-TOUTIAO -->
				<view class="wbd-btn ghost" @click="openProfile"><text class="wbd-btn-text">打开微博主页</text></view>
				<!-- #endif -->
			</view>
		</view>

		<!-- 博文详情 -->
		<block v-else>
			<view class="wbd-card">
				<!-- 后台标记的通行证消息：盒号 / 消息类别 逐条以气泡显示在详情顶部；点盒号看该盒详细信息 -->
				<view class="wbd-bubbles" v-if="postLinks.length">
					<view class="wbd-bubble-group" v-for="(lk, li) in postLinks" :key="li">
						<view class="wbd-bubble is-link" v-if="lk.box" @click="openBoxModal(lk.box)">
							<text class="wbd-bubble-t">{{ lk.box }}</text>
							<text class="wbd-bubble-arrow">›</text>
						</view>
						<text class="wbd-bubble is-cat" v-if="lk.category">{{ lk.category }}</text>
					</view>
				</view>
				<view class="wbd-head">
					<text class="wbd-tag tag-top" v-if="post.isTop">置顶</text>
					<text class="wbd-tag tag-new" v-if="post.isNew">上新</text>
					<text class="wbd-time">{{ createdText }}</text>
				</view>

				<!-- 博文里识别到的最晚时间点 -->
				<view class="wbd-target" v-if="post.targetTime">
					<view class="wbd-target-left">
						<text class="wbd-target-label">博文时间点</text>
						<text class="wbd-target-time">{{ post.targetLabel }}</text>
					</view>
					<text class="wbd-target-cd" :class="{ 'is-hot': hot }">{{ countdown }}</text>
				</view>

				<!-- 长文默认只显示 6 行，点「展开全文」看完整内容，避免详情页被拉成一条超长文 -->
				<view
					class="wbd-text"
					:class="{ 'is-collapsed': textIsLong && !textOpen }"
					user-select
				>{{ shownText }}</view>
				<view class="wbd-expand" v-if="textIsLong" @click="textOpen = !textOpen">
					<text class="wbd-expand-text">{{ textOpen ? '收起全文 ▴' : '展开全文 ▾' }}</text>
				</view>

				<!-- 配图默认只展示前 6 张（两行），其余点按钮展开 -->
				<view class="wbd-pics" v-if="post.pics.length">
					<view
						v-for="(u, i) in shownPics"
						:key="i"
						class="wbd-picbox"
						@click="previewPic(i)"
					>
						<image class="wbd-pic" :src="u" mode="aspectFill" lazy-load></image>
						<view
							class="wbd-picmore"
							v-if="!picsOpen && hasMorePics && i === shownPics.length - 1"
							@click.stop="picsOpen = true"
						>
							<text class="wbd-picmore-text">+{{ post.pics.length - shownPics.length }}</text>
						</view>
					</view>
				</view>
				<view class="wbd-expand" v-if="hasMorePics" @click="picsOpen = !picsOpen">
					<text class="wbd-expand-text">{{ picsOpen ? '收起配图 ▴' : '展开全部 ' + post.pics.length + ' 张配图 ▾' }}</text>
				</view>
			</view>

			<!-- 来源说明 -->
			<view class="wbd-meta">
				<!-- #ifdef MP-TOUTIAO -->
				<text class="wbd-meta-text">来源：@明日方舟 官博（自动采集存档）。</text>
				<!-- #endif -->
				<!-- #ifndef MP-TOUTIAO -->
				<text class="wbd-meta-text">来源：@明日方舟 官博（自动采集存档）。点「复制博文链接」可粘贴到微博打开并定位到这条博文。</text>
				<!-- #endif -->
			</view>

			<!-- 相关：全部官博消息入口 -->
			<view class="wbd-more" @click="goList">
				<text class="wbd-more-text">查看全部官博消息</text>
				<text class="wbd-more-arrow">›</text>
			</view>

			<view class="wbd-spacer"></view>

			<!-- 底部操作栏 -->
			<!-- #ifndef MP-TOUTIAO -->
			<view class="wbd-bar">
				<view class="wbd-bar-btn ghost" @click="openInWeibo">
					<text class="wbd-bar-text">在微博打开</text>
				</view>
				<view class="wbd-bar-btn primary" @click="copyLink">
					<text class="wbd-bar-text">复制博文链接</text>
				</view>
			</view>
			<!-- #endif -->
		</block>

		<!-- 关联通行证盒号详情模态框 -->
		<view class="wbd-modal-mask" v-if="boxModalVisible" @click="closeBoxModal">
			<view class="wbd-modal" @click.stop>
				<view class="wbd-modal-head">
					<view class="wbd-modal-title-wrap">
						<text class="wbd-modal-title">通行认证 {{ boxModalData ? boxModalData.boxId : boxModalId }}</text>
						<text class="wbd-modal-type" v-if="boxModalData">{{ boxModalData.boxTypeText }}</text>
					</view>
					<view class="wbd-modal-close" @click="closeBoxModal"><text>×</text></view>
				</view>
				<scroll-view class="wbd-modal-body" scroll-y>
					<view class="wbd-modal-state" v-if="boxModalLoading">
						<text class="wbd-modal-state-t">正在加载盒号信息…</text>
					</view>
					<view class="wbd-modal-state" v-else-if="!boxModalData">
						<text class="wbd-modal-state-t">{{ boxModalError || '未找到该盒号信息' }}</text>
						<view class="wbd-modal-btn ghost" @click="openFullBoxInfo(boxModalId)">
							<text>去完整详情页看看</text>
						</view>
					</view>
					<block v-else>
						<view class="wbd-modal-img" v-if="boxModalData.Box_ImageUrl" @click="previewBoxImage">
							<image class="wbd-modal-img-el" :src="imgSrc(boxModalData.Box_ImageUrl)" mode="aspectFit"></image>
							<text class="wbd-modal-img-tip">点击查看大图</text>
						</view>
						<view class="wbd-modal-grid">
							<view class="wbd-modal-cell">
								<text class="wbd-modal-k">发售日期</text>
								<text class="wbd-modal-v">{{ boxModalData.release_date || '暂无记录' }}</text>
							</view>
							<view class="wbd-modal-cell">
								<text class="wbd-modal-k">零售价格</text>
								<text class="wbd-modal-v">{{ boxModalData.retail_price || '暂无记录' }}</text>
							</view>
							<view class="wbd-modal-cell">
								<text class="wbd-modal-k">类型</text>
								<text class="wbd-modal-v">{{ boxModalData.typeText }}</text>
							</view>
							<view class="wbd-modal-cell">
								<text class="wbd-modal-k">尺寸</text>
								<text class="wbd-modal-v">{{ boxModalData.size || '暂无记录' }}</text>
							</view>
							<view class="wbd-modal-cell">
								<text class="wbd-modal-k">材质</text>
								<text class="wbd-modal-v">{{ boxModalData.material || '暂无记录' }}</text>
							</view>
							<view class="wbd-modal-cell wbd-modal-cell-wide">
								<text class="wbd-modal-k">复刻记录</text>
								<text class="wbd-modal-v" v-for="(rec, ri) in boxModalData.replicateRecords" :key="ri">{{ rec }}</text>
								<text class="wbd-modal-v is-dim" v-if="!boxModalData.replicateRecords.length">暂无记录</text>
							</view>
						</view>
						<view class="wbd-modal-chars" v-if="boxModalData.characters.length">
							<text class="wbd-modal-sec">盒内干员（{{ boxModalData.characters.length }} 位）</text>
							<view class="wbd-modal-char-grid">
								<view class="wbd-modal-char" v-for="(c, ci) in boxModalData.characters" :key="ci">
									<image class="wbd-modal-char-avatar" v-if="c.avatar" :src="imgSrc(c.avatar)" mode="aspectFill"></image>
									<view class="wbd-modal-char-avatar is-fallback" v-else><text>{{ c.name.slice(0, 1) }}</text></view>
									<text class="wbd-modal-char-name">{{ c.name }}</text>
								</view>
							</view>
						</view>
					</block>
				</scroll-view>
				<view class="wbd-modal-foot">
					<view class="wbd-modal-btn ghost" @click="closeBoxModal"><text>关闭</text></view>
					<view class="wbd-modal-btn primary" @click="openFullBoxInfo(boxModalId)"><text>查看完整详情 ›</text></view>
				</view>
			</view>
		</view>
	</view>
</template>

<script>
import { fetchWeiboHome, peekWeiboHome, findWeiboPost, formatWeiboTime, countdownOf } from "@/utils/weiboHome.js";
import { openLink } from "@/utils/openLink.js";
import { IS_DOUYIN } from "@/utils/platform.js";
import { loadBoxes, peekBoxes } from "@/utils/boxLoader.js";

export default {
	data() {
		return {
			themeMode: "simple",
			mid: "",
			post: null,
			loading: true,
			err: "",
			// 长文 / 多图默认收起，点按钮再展开
			TEXT_COLLAPSE_CHARS: 120,
			textOpen: false,
			picsOpen: false,
			// 关联通行证盒号详情模态框
			boxModalVisible: false,
			boxModalLoading: false,
			boxModalError: "",
			boxModalId: "",
			boxModalData: null
		};
	},
	computed: {
		// 后台为这条博文配置的关联通行证（支持多条）：[{ box, category }]
		postLinks() {
			const p = this.post || {};
			let links = (Array.isArray(p.passLinks) ? p.passLinks : [])
				.map((it) => ({
					box: String((it && it.box) || "").trim(),
					category: String((it && it.category) || "").trim()
				}))
				.filter((it) => it.box || it.category);
			if (!links.length) {
				const b = String(p.passBox || "").trim();
				const c = String(p.passCategory || "").trim();
				if (b || c) links = [{ box: b, category: c }];
			}
			return links;
		},
		createdText() {
			return this.post ? "发布于 " + formatWeiboTime(this.post.createdAt) : "";
		},
		countdown() {
			return this.post && this.post.targetTime ? countdownOf(this.post.targetTime) : "";
		},
		hot() {
			const t = this.post && this.post.targetTime;
			return !!(t && t > Date.now() && t - Date.now() <= 2 * 86400000);
		},
		textIsLong() {
			return !!(this.post && String(this.post.text || "").length > this.TEXT_COLLAPSE_CHARS);
		},
		// 收起时直接截断文本（不单靠 CSS line-clamp，避免部分基础库不生效看起来像没收起）
		shownText() {
			const t = String((this.post && this.post.text) || "");
			if (this.textOpen || !this.textIsLong) return t;
			return t.slice(0, this.TEXT_COLLAPSE_CHARS).replace(/\s+$/, "") + "…";
		},
		hasMorePics() {
			return !!(this.post && this.post.pics && this.post.pics.length > 6);
		},
		shownPics() {
			const list = (this.post && this.post.pics) || [];
			return this.picsOpen ? list : list.slice(0, 6);
		}
	},
	onLoad(options) {
		this.loadThemeSetting();
		let mid = "";
		try {
			mid = decodeURIComponent((options && options.mid) || "");
		} catch (e) {
			mid = (options && options.mid) || "";
		}
		this.mid = mid;
		this.loadPost();
	},
	onShow() {
		this.loadThemeSetting();
	},
	onShareAppMessage() {
		const p = this.post;
		return {
			title: p ? (p.isNew ? "【上新】" : "官博消息：") + String(p.text || "").slice(0, 26) : "官博消息",
			path: "/packageA/weibo-detail/weibo-detail?mid=" + encodeURIComponent(this.mid || "")
		};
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
		async loadPost() {
			this.loading = true;
			this.err = "";
			try {
				if (!this.mid) {
					this.err = "缺少博文编号";
					return;
				}
				// 先用内存缓存秒开（如果有），随后无论如何都强制拉一次服务端存档：
				// 后台刚保存的人工提炼 / 关联通行证 / 首页近期消息需要点开详情就立刻看到，不能被 3 分钟缓存挡住
				const cachedWb = peekWeiboHome();
				const cachedPost = cachedWb ? findWeiboPost(cachedWb.posts, this.mid) : null;
				if (cachedPost) {
					this.post = cachedPost;
					this.loading = false;
				}
				const wb = await fetchWeiboHome({ force: true });
				const post = wb ? findWeiboPost(wb.posts, this.mid) : null;
				if (post) {
					if (!this.post) {
						this.textOpen = false;
						this.picsOpen = false;
					}
					this.post = post;
					this.err = "";
				} else if (!this.post) {
					this.err = wb ? "没找到这条博文（可能已超过 120 天被清理）" : "暂时读取不到官博消息，请检查网络后重试";
				}
			} catch (e) {
				if (!this.post) this.err = "暂时读取不到官博消息，请检查网络后重试";
			} finally {
				this.loading = false;
			}
		},
		copyLink() {
			if (IS_DOUYIN) return;
			const link = (this.post && this.post.link) || "";
			if (!link) return;
			uni.setClipboardData({
				data: link,
				success: () => uni.showToast({ title: "博文链接已复制", icon: "none", duration: 1800 })
			});
		},
		openInWeibo() {
			if (IS_DOUYIN) return;
			const link = (this.post && this.post.link) || "https://weibo.com/u/6441489862";
			openLink(link, { copyTip: "博文链接已复制，去微博打开即可定位到这条博文" });
		},
		openProfile() {
			if (IS_DOUYIN) return;
			openLink("https://weibo.com/u/6441489862", { copyTip: "微博主页链接已复制，去浏览器打开" });
		},
		getBoxTypeText(boxType) {
			const typeMap = {
				whitelist: "白名单凭证",
				special: "特别通行认证",
				cooperation: "联动款",
				ambience: "音律联觉通行证",
				normal: "常规款"
			};
			return typeMap[String(boxType || "").trim()] || "常规款";
		},
		buildBoxModalData(box) {
			const characters = [];
			for (let i = 1; i <= 10; i++) {
				const c = box["character" + i];
				if (!c) continue;
				if (typeof c === "string") {
					if (c.trim()) characters.push({ name: c.trim(), avatar: "" });
				} else if (typeof c === "object") {
					const name = String(c.name || "").trim();
					if (name) characters.push({ name, avatar: c.imageUrl || c.avatar || "" });
				}
			}
			const replicateRecords = [];
			if (box.replicate_date) replicateRecords.push(String(box.replicate_date) + " 第一次复刻");
			["replicate_date_01", "replicate_date_02", "replicate_date_03", "replicate_date_04", "replicate_date_05"].forEach((k, idx) => {
				if (box[k]) replicateRecords.push(String(box[k]) + " 第" + (idx + 2) + "次复刻");
			});
			const rawType = String(box.type == null ? "" : box.type).trim().toLowerCase();
			let typeText = "暂无记录";
			if (rawType === "true" || rawType === "盲抽") typeText = "盲抽";
			else if (rawType === "false" || rawType === "单领") typeText = "单领";
			else if (rawType) typeText = String(box.type);
			return {
				boxId: String(box.Box_id || this.boxModalId),
				boxType: String(box.Box_type || ""),
				boxTypeText: this.getBoxTypeText(box.Box_type),
				Box_ImageUrl: box.Box_ImageUrl || "",
				release_date: box.release_date || "",
				retail_price: box.retail_price || "",
				size: box.size || "",
				material: box.material || "",
				typeText: typeText,
				replicateRecords: replicateRecords,
				characters: characters
			};
		},
		async openBoxModal(boxId) {
			const id = String(boxId || "").trim();
			if (!id) return;
			this.boxModalId = id;
			this.boxModalData = null;
			this.boxModalError = "";
			this.boxModalVisible = true;
			// 先用本地缓存秒开，没有再去联网拉整包数据
			let found = null;
			try {
				const cached = peekBoxes();
				if (cached && cached.length) {
					found = cached.find((b) => String((b && b.Box_id) || "").trim() === id) || null;
				}
			} catch (e) { /* 忽略缓存异常，走联网 */ }
			if (found) {
				this.boxModalData = this.buildBoxModalData(found);
				this.boxModalLoading = false;
				return;
			}
			this.boxModalLoading = true;
			try {
				const r = await loadBoxes();
				const list = (r && Array.isArray(r.data)) ? r.data : [];
				found = list.find((b) => String((b && b.Box_id) || "").trim() === id) || null;
				if (!this.boxModalVisible || this.boxModalId !== id) return;
				if (found) this.boxModalData = this.buildBoxModalData(found);
				else this.boxModalError = "没有找到盒号 " + id + " 的数据";
			} catch (e) {
				if (this.boxModalId === id) this.boxModalError = "盒号数据加载失败，请检查网络后重试";
			} finally {
				if (this.boxModalId === id) this.boxModalLoading = false;
			}
		},
		closeBoxModal() {
			this.boxModalVisible = false;
			this.boxModalData = null;
			this.boxModalError = "";
			this.boxModalLoading = false;
		},
		previewBoxImage() {
			const url = this.boxModalData && this.boxModalData.Box_ImageUrl;
			if (!url) return;
			uni.previewImage({ current: url, urls: [url] });
		},
		openFullBoxInfo(boxId) {
			const id = String(boxId || "").trim();
			if (!id) return;
			this.closeBoxModal();
			uni.navigateTo({
				url: "/pages/box_info/box_info?boxId=" + encodeURIComponent(id),
				fail: () => uni.showToast({ title: "盒号详情页打开失败", icon: "none" })
			});
		},
		previewPic(idx) {
			const urls = (this.post && this.post.pics) || [];
			if (!urls.length) return;
			uni.previewImage({ current: urls[idx] || urls[0], urls });
		},
		goList() {
			uni.navigateTo({
				url: "/packageA/weibo/weibo",
				fail: () => uni.showToast({ title: "官博消息列表打开失败", icon: "none" })
			});
		}
	}
};
</script>

<style>
/* ===== 官博博文详情 ===== */
.wbdpage {
	--wb-bg: #0d0f12;
	--wb-fg: #eef1f6;
	--wb-sub: #8b93a3;
	--wb-card: rgba(255, 255, 255, 0.045);
	--wb-card-border: rgba(255, 255, 255, 0.09);
	--wb-text: #d2d8e2;
	--wb-dim: #6a7484;
	--wb-accent: #e8452c;
	--wb-accent-soft: rgba(232, 69, 44, 0.16);
	--wb-chip: rgba(255, 255, 255, 0.06);
	--wb-chip-fg: #b9c1cf;
	--wb-target-fg: #cfd05a;
	--wb-target-bg: rgba(207, 208, 90, 0.14);
	min-height: 100vh;
	padding: 16px 14px 0;
	box-sizing: border-box;
	background: var(--wb-bg);
	color: var(--wb-fg);
}
.wbdpage.theme-simple,
.wbdpage.theme-light {
	--wb-bg: #f5f5f5;
	--wb-fg: #1d2026;
	--wb-sub: #6b7380;
	--wb-card: #ffffff;
	--wb-card-border: rgba(20, 24, 30, 0.07);
	--wb-text: #3a404c;
	--wb-dim: #8a8f99;
	--wb-accent: #e8452c;
	--wb-accent-soft: rgba(232, 69, 44, 0.1);
	--wb-chip: #ececec;
	--wb-chip-fg: #4f5765;
	--wb-target-fg: #8a6a12;
	--wb-target-bg: rgba(207, 190, 90, 0.24);
}
.wbdpage.theme-ak {
	--wb-bg: #efefec;
	--wb-fg: #1b1d1f;
	--wb-sub: rgba(27, 29, 31, 0.62);
	--wb-card: #fdfdfb;
	--wb-card-border: rgba(27, 29, 31, 0.1);
	--wb-text: #34383a;
	--wb-dim: #8d908e;
	--wb-chip: #e7e7e3;
	--wb-chip-fg: #50565a;
	--wb-target-fg: #6d6e12;
	--wb-target-bg: rgba(207, 208, 90, 0.3);
}
.wbdpage.theme-ark {
	--wb-bg: #131415;
	--wb-fg: #ecebe6;
	--wb-sub: rgba(236, 235, 230, 0.62);
	--wb-card: #1b1d1e;
	--wb-card-border: rgba(236, 235, 230, 0.1);
	--wb-text: #d2d1cc;
	--wb-dim: #8b8f8c;
	--wb-chip: #232628;
	--wb-chip-fg: #c9c8c3;
	--wb-target-fg: #cfd05a;
	--wb-target-bg: rgba(207, 208, 90, 0.16);
}
.wbdpage.theme-jieyuan {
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
.wbdpage.theme-liquid {
	--wb-bg: #e5eaf3;
	--wb-fg: #1c2333;
	--wb-sub: #5a6478;
	--wb-card: #f7f9fc;
	--wb-card-border: rgba(60, 60, 67, 0.08);
	--wb-text: #3a4356;
	--wb-dim: #7b8496;
	--wb-chip: #e9eef7;
	--wb-chip-fg: #4a566e;
	--wb-target-fg: #3d6fd6;
	--wb-target-bg: rgba(61, 111, 214, 0.12);
}
.wbdpage.theme-liquidDark {
	--wb-bg: #101219;
	--wb-fg: #eef1f6;
	--wb-sub: #8b93a3;
	--wb-card: #191d27;
	--wb-card-border: rgba(255, 255, 255, 0.08);
	--wb-text: #c8ced9;
	--wb-dim: #7e8697;
	--wb-chip: #1f2430;
	--wb-chip-fg: #9aa2b3;
	--wb-target-fg: #cfd05a;
	--wb-target-bg: rgba(207, 208, 90, 0.16);
}

.wbd-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
	padding: 64px 22px;
	text-align: center;
}
.wbd-state-t {
	font-size: 15px;
	font-weight: 600;
	color: var(--wb-fg);
}
.wbd-state-s {
	font-size: 12px;
	line-height: 1.65;
	color: var(--wb-sub);
}
.wbd-state-actions {
	display: flex;
	gap: 10px;
	margin-top: 8px;
	flex-wrap: wrap;
	justify-content: center;
}
.wbd-spinner {
	width: 24px;
	height: 24px;
	border-radius: 50%;
	border: 3px solid var(--wb-chip);
	border-top-color: var(--wb-accent);
	animation: wbd-spin 0.9s linear infinite;
}
@keyframes wbd-spin {
	to { transform: rotate(360deg); }
}

.wbd-card {
	padding: 16px 15px;
	border-radius: 16px;
	background: var(--wb-card);
	border: 1px solid var(--wb-card-border);
}
.wbd-bubbles {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10rpx;
	margin-bottom: 16rpx;
}
.wbd-bubble-group {
	display: inline-flex;
	align-items: center;
	gap: 8rpx;
}
.wbd-bubble {
	display: inline-flex;
	align-items: center;
	gap: 4rpx;
	padding: 6rpx 20rpx;
	border-radius: 999rpx;
	background: var(--wb-chip);
	color: var(--wb-chip-fg);
	font-size: 23rpx;
	font-weight: 700;
	line-height: 1.5;
	border: 1px solid var(--wb-card-border);
}
.wbd-bubble.is-link {
	background: var(--wb-accent-soft);
	color: var(--wb-accent);
	border-color: transparent;
}
.wbd-bubble-arrow {
	font-size: 26rpx;
	line-height: 1;
	opacity: 0.75;
}
.wbd-bubble.is-cat {
	background: var(--wb-chip);
	color: var(--wb-chip-fg);
	border-color: var(--wb-card-border);
}
.wbd-head {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-bottom: 10px;
	flex-wrap: wrap;
}
.wbd-tag {
	padding: 1px 9px;
	border-radius: 999px;
	font-size: 11px;
	line-height: 19px;
	color: #ffffff;
	font-weight: 600;
}
.tag-top { background: #303133; }
.tag-new { background: var(--wb-accent); }
.wbd-time {
	margin-left: auto;
	font-size: 12px;
	color: var(--wb-dim);
}
.wbd-target {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 10px 12px;
	border-radius: 10px;
	background: var(--wb-target-bg);
	margin-bottom: 12px;
}
.wbd-target-left {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}
.wbd-target-label {
	font-size: 11px;
	color: var(--wb-sub);
}
.wbd-target-time {
	font-size: 15px;
	font-weight: 700;
	color: var(--wb-target-fg);
}
.wbd-target-cd {
	flex: none;
	font-size: 13px;
	font-weight: 700;
	color: var(--wb-sub);
}
.wbd-target-cd.is-hot {
	color: var(--wb-accent);
}
.wbd-text {
	display: block;
	font-size: 15px;
	line-height: 1.75;
	color: var(--wb-text);
	white-space: pre-wrap;
	word-break: break-word;
	user-select: text;
}
.wbd-text.is-collapsed {
	display: -webkit-box;
	-webkit-line-clamp: 6;
	-webkit-box-orient: vertical;
	overflow: hidden;
}
.wbd-expand {
	display: flex;
	justify-content: center;
	margin-top: 10px;
}
.wbd-expand-text {
	padding: 4px 16px;
	border-radius: 999px;
	background: var(--wb-accent-soft);
	color: var(--wb-accent);
	font-size: 13px;
	font-weight: 600;
	line-height: 1.6;
}
.wbd-pics {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	margin-top: 12px;
}
.wbd-picbox {
	position: relative;
	width: calc((100% - 12px) / 3);
	height: 0;
	padding-bottom: calc((100% - 12px) / 3);
	border-radius: 10rpx;
	overflow: hidden;
	background: var(--wb-chip);
	flex: none;
}
.wbd-pic {
	position: absolute;
	left: 0;
	top: 0;
	width: 100%;
	height: 100%;
}
.wbd-picmore {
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
.wbd-picmore-text {
	font-size: 18px;
	font-weight: 700;
	color: #ffffff;
}
.wbd-meta {
	padding: 10px 4px 0;
}
.wbd-meta-text {
	font-size: 11px;
	line-height: 1.6;
	color: var(--wb-dim);
}
.wbd-more {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-top: 12px;
	padding: 12px 14px;
	border-radius: 12px;
	background: var(--wb-card);
	border: 1px solid var(--wb-card-border);
}
.wbd-more-text {
	font-size: 13px;
	font-weight: 600;
	color: var(--wb-fg);
}
.wbd-more-arrow {
	font-size: 18px;
	color: var(--wb-dim);
}
.wbd-spacer {
	height: 84px;
}
.wbd-bar {
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	display: flex;
	gap: 10px;
	padding: 10px 14px calc(10px + env(safe-area-inset-bottom));
	background: var(--wb-bg);
	border-top: 1px solid var(--wb-card-border);
	z-index: 10;
}
.wbd-bar-btn {
	flex: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 10px 12px;
	border-radius: 999px;
}
.wbd-bar-btn.ghost {
	background: var(--wb-chip);
}
.wbd-bar-btn.ghost .wbd-bar-text {
	color: var(--wb-chip-fg);
}
.wbd-bar-btn.primary {
	background: var(--wb-accent);
}
.wbd-bar-btn.primary .wbd-bar-text {
	color: #ffffff;
}
.wbd-bar-text {
	font-size: 14px;
	font-weight: 700;
}
.wbd-btn {
	padding: 8px 18px;
	border-radius: 999px;
}
.wbd-btn.primary {
	background: var(--wb-accent);
}
.wbd-btn.primary .wbd-btn-text {
	color: #ffffff;
}
.wbd-btn.ghost {
	background: var(--wb-chip);
}
.wbd-btn.ghost .wbd-btn-text {
	color: var(--wb-chip-fg);
}
.wbd-btn-text {
	font-size: 13px;
	font-weight: 600;
}

/* ===== 关联通行证盒号详情模态框 ===== */
.wbd-modal-mask {
	position: fixed;
	left: 0;
	right: 0;
	top: 0;
	bottom: 0;
	z-index: 100;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 32rpx;
	box-sizing: border-box;
	background: rgba(0, 0, 0, 0.55);
}
.wbd-modal {
	width: 100%;
	max-width: 660rpx;
	max-height: 82vh;
	display: flex;
	flex-direction: column;
	border-radius: 24rpx;
	background: var(--wb-bg);
	border: 1px solid var(--wb-card-border);
	box-shadow: 0 18rpx 60rpx rgba(0, 0, 0, 0.28);
	overflow: hidden;
}
.wbd-modal-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12rpx;
	padding: 24rpx 24rpx 18rpx;
	border-bottom: 1px solid var(--wb-card-border);
}
.wbd-modal-title-wrap {
	display: flex;
	align-items: center;
	gap: 12rpx;
	min-width: 0;
	flex-wrap: wrap;
}
.wbd-modal-title {
	font-size: 32rpx;
	font-weight: 800;
	color: var(--wb-fg);
}
.wbd-modal-type {
	padding: 2rpx 14rpx;
	border-radius: 999rpx;
	font-size: 20rpx;
	font-weight: 700;
	line-height: 1.6;
	background: var(--wb-accent-soft);
	color: var(--wb-accent);
}
.wbd-modal-close {
	width: 56rpx;
	height: 56rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: var(--wb-chip);
	color: var(--wb-chip-fg);
	font-size: 36rpx;
	line-height: 1;
	flex-shrink: 0;
}
.wbd-modal-body {
	flex: 1;
	min-height: 0;
	max-height: 64vh;
	padding: 20rpx 24rpx;
	box-sizing: border-box;
}
.wbd-modal-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 18rpx;
	padding: 60rpx 0;
}
.wbd-modal-state-t {
	font-size: 26rpx;
	color: var(--wb-sub);
	text-align: center;
}
.wbd-modal-img {
	position: relative;
	height: 340rpx;
	margin-bottom: 18rpx;
	border-radius: 16rpx;
	background: var(--wb-chip);
	overflow: hidden;
}
.wbd-modal-img-el {
	width: 100%;
	height: 100%;
	display: block;
}
.wbd-modal-img-tip {
	position: absolute;
	right: 14rpx;
	bottom: 12rpx;
	padding: 2rpx 14rpx;
	border-radius: 999rpx;
	font-size: 20rpx;
	color: #ffffff;
	background: rgba(0, 0, 0, 0.45);
}
.wbd-modal-grid {
	display: flex;
	flex-wrap: wrap;
	gap: 12rpx;
	margin-bottom: 18rpx;
}
.wbd-modal-cell {
	width: calc(50% - 6rpx);
	box-sizing: border-box;
	padding: 16rpx 18rpx;
	border-radius: 14rpx;
	background: var(--wb-card);
	border: 1px solid var(--wb-card-border);
	display: flex;
	flex-direction: column;
	gap: 6rpx;
}
.wbd-modal-cell-wide {
	width: 100%;
}
.wbd-modal-k {
	font-size: 21rpx;
	color: var(--wb-sub);
	line-height: 1.4;
}
.wbd-modal-v {
	font-size: 26rpx;
	font-weight: 600;
	color: var(--wb-fg);
	line-height: 1.5;
	word-break: break-all;
}
.wbd-modal-v.is-dim {
	color: var(--wb-sub);
	font-weight: 400;
}
.wbd-modal-chars {
	margin-bottom: 12rpx;
}
.wbd-modal-sec {
	display: block;
	font-size: 24rpx;
	font-weight: 700;
	color: var(--wb-fg);
	margin-bottom: 12rpx;
}
.wbd-modal-char-grid {
	display: flex;
	flex-wrap: wrap;
	gap: 14rpx;
}
.wbd-modal-char {
	width: 108rpx;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8rpx;
}
.wbd-modal-char-avatar {
	width: 80rpx;
	height: 80rpx;
	border-radius: 50%;
	background: var(--wb-chip);
}
.wbd-modal-char-avatar.is-fallback {
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 30rpx;
	font-weight: 700;
	color: var(--wb-chip-fg);
}
.wbd-modal-char-name {
	font-size: 22rpx;
	color: var(--wb-text);
	line-height: 1.3;
	text-align: center;
	word-break: break-all;
}
.wbd-modal-foot {
	display: flex;
	gap: 12rpx;
	padding: 18rpx 24rpx calc(18rpx + env(safe-area-inset-bottom));
	border-top: 1px solid var(--wb-card-border);
}
.wbd-modal-btn {
	flex: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16rpx 12rpx;
	border-radius: 999rpx;
	font-size: 27rpx;
	font-weight: 700;
}
.wbd-modal-btn.ghost {
	background: var(--wb-chip);
	color: var(--wb-chip-fg);
}
.wbd-modal-btn.primary {
	background: var(--wb-accent);
	color: #ffffff;
}
</style>
