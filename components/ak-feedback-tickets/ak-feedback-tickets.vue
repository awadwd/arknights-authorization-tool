<template>
	<view class="ft-mask" :class="'ft--' + themeEff" @tap="onMaskTap">
		<view class="ft-sheet" @tap.stop>
			<view class="ft-head">
				<view class="ft-head-main">
					<text class="ft-title">我的反馈工单</text>
					<text class="ft-sub">只显示本机提交过的反馈 · 凭据只保存在本机</text>
				</view>
				<view class="ft-close" @tap="close">
					<text class="ft-close-x">✕</text>
				</view>
			</view>

			<scroll-view class="ft-body" scroll-y :show-scrollbar="false">
				<view class="ft-state" v-if="loading && !tickets.length">
					<text class="ft-state-t">正在查询工单进度…</text>
				</view>

				<view class="ft-state" v-else-if="error && !tickets.length">
					<text class="ft-state-t">{{ error }}</text>
					<view class="ft-btn" @tap="refresh">
						<text class="ft-btn-t">重新查询</text>
					</view>
				</view>

				<view class="ft-state" v-else-if="loaded && !tickets.length">
					<text class="ft-empty-icon">📭</text>
					<text class="ft-state-t">本机还没有提交过反馈工单</text>
					<text class="ft-state-p">提交数据反馈 / 问题反馈后，工单进度会出现在这里；审核中还可以自行撤回。</text>
				</view>

				<view class="ft-list" v-else>
					<view class="ft-banner" v-if="error">
						<text class="ft-banner-t">{{ error }}</text>
						<text class="ft-banner-a" @tap="refresh">重试</text>
					</view>

					<view class="ft-card" v-for="t in tickets" :key="t.id">
						<view class="ft-card-top">
							<view class="ft-card-tags">
								<text class="ft-type">{{ t.type || '反馈' }}</text>
								<text class="ft-box" v-if="t.boxId">盒号 {{ t.boxId }}</text>
							</view>
							<text class="ft-status" :class="'ft-s--' + t.status">{{ t.statusText }}</text>
						</view>

						<text class="ft-desc" v-if="t.description">{{ t.description }}</text>

						<view class="ft-reason" v-if="t.status === 'rejected'">
							<text class="ft-reason-k">拒绝原因</text>
							<text class="ft-reason-v">{{ t.reason || '审核未填写原因，可在反馈渠道追问' }}</text>
						</view>

						<view class="ft-card-foot">
							<text class="ft-time">{{ t.timeText }}</text>
							<view class="ft-withdraw" v-if="t.status === 'pending'" @tap="askWithdraw(t)">
								<text class="ft-withdraw-t">{{ withdrawingId === t.id ? '撤回中…' : '撤回工单' }}</text>
							</view>
						</view>
					</view>

					<text class="ft-note">工单凭据只保存在本机，换设备或清除应用数据后无法再查旧工单；已审核的工单不能撤回。</text>
				</view>
			</scroll-view>
		</view>
	</view>
</template>

<script>
	import { queryMyTickets, withdrawTicket } from "@/utils/feedbackTickets.js";

	const KNOWN_THEMES = ["simple", "ak", "ark", "dark", "jieyuan", "liquid", "liquidDark"];

	export default {
		name: "ak-feedback-tickets",
		props: {
			// 跟随所在页面的主题（box_feedback_new 传 themeMode；无主题的页面默认浅色）
			theme: { type: String, default: "simple" }
		},
		data() {
			return {
				loading: false,
				loaded: false,
				error: "",
				tickets: [],
				withdrawingId: ""
			};
		},
		computed: {
			themeEff() {
				return KNOWN_THEMES.indexOf(this.theme) > -1 ? this.theme : "simple";
			}
		},
		created() {
			this.load();
		},
		methods: {
			close() {
				this.$emit("close");
			},
			onMaskTap() {
				this.close();
			},
			fmtTime(v) {
				const s = String(v || "");
				if (!s) return "";
				const d = new Date(s);
				if (isNaN(d.getTime())) return s.slice(0, 16);
				const p = (n) => (n < 10 ? "0" + n : "" + n);
				return (
					d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) +
					" " + p(d.getHours()) + ":" + p(d.getMinutes())
				);
			},
			decorate(list) {
				return (list || []).map((t) => Object.assign({}, t, { timeText: this.fmtTime(t.createTime) }));
			},
			async load() {
				if (this.loading) return;
				this.loading = true;
				this.error = "";
				try {
					const r = await queryMyTickets();
					if (r.ok) {
						this.tickets = this.decorate(r.tickets);
					} else {
						this.error = r.error || "查询失败，请稍后再试";
					}
				} catch (e) {
					this.error = "查询失败，请稍后再试";
				}
				this.loading = false;
				this.loaded = true;
			},
			refresh() {
				if (this.loading) return;
				this.load();
			},
			askWithdraw(t) {
				if (this.withdrawingId) return;
				uni.showModal({
					title: "撤回工单",
					content: "撤回后这条反馈将不再进入审核队列，且无法恢复。确定撤回吗？",
					confirmText: "撤回",
					confirmColor: "#e64340",
					cancelText: "再想想",
					success: (res) => {
						if (res.confirm) this.doWithdraw(t);
					}
				});
			},
			async doWithdraw(t) {
				if (this.withdrawingId) return;
				this.withdrawingId = t.id;
				let r;
				try {
					r = await withdrawTicket(t.id);
				} catch (e) {
					r = { ok: false, error: "撤回失败，请稍后再试" };
				}
				this.withdrawingId = "";
				if (r.ok) {
					this.tickets = this.tickets.filter((x) => x.id !== t.id);
					uni.showToast({ title: "工单已撤回", icon: "none" });
					return;
				}
				if (r.gone) {
					// 服务端已没有这张工单（被清理 / 凭据失效）：从列表里移除
					this.tickets = this.tickets.filter((x) => x.id !== t.id);
					uni.showModal({
						title: "无法撤回",
						content: r.error || "工单不存在或凭据已失效",
						showCancel: false,
						confirmText: "知道了"
					});
					return;
				}
				uni.showModal({
					title: "无法撤回",
					content: r.error || "撤回失败，请稍后再试",
					showCancel: false,
					confirmText: "知道了"
				});
				// 409：工单已被审核 / 处理，刷新拿到最新状态（已拒绝会带出拒绝原因）
				if (r.reload) this.refresh();
			}
		}
	};
</script>

<style scoped>
/* ---------------------------------------------------------------------------
   配色走组件私有变量（不与页面 .container 上的 --ak-* 耦合），按主题各给一份。
   --------------------------------------------------------------------------- */
.ft-mask {
	--ft-bg: #ffffff;
	--ft-surface: #f7f8fa;
	--ft-text: #1f2d3d;
	--ft-sub: #8a94a6;
	--ft-muted: #b0b8c4;
	--ft-hairline: rgba(0, 0, 0, 0.07);
	--ft-accent: #409eff;
	--ft-on-accent: #ffffff;
	--ft-ok: #3d9a50;
	--ft-ok-bg: rgba(103, 194, 58, 0.12);
	--ft-info: #2f7fd8;
	--ft-info-bg: rgba(64, 158, 255, 0.12);
	--ft-warn: #c27b12;
	--ft-warn-bg: rgba(230, 162, 60, 0.14);
	--ft-bad: #d94a4a;
	--ft-bad-bg: rgba(245, 108, 108, 0.12);
	--ft-radius: 24rpx;

	position: fixed;
	left: 0;
	right: 0;
	top: 0;
	bottom: 0;
	z-index: 10050;
	background: rgba(0, 0, 0, 0.55);
	display: flex;
	flex-direction: column;
	justify-content: flex-end;
}

/* 工业浅色 */
.ft--ak {
	--ft-bg: #fdfdfb;
	--ft-surface: #f1f2ee;
	--ft-text: #1b1d1f;
	--ft-sub: rgba(27, 29, 31, 0.66);
	--ft-muted: #8d908e;
	--ft-hairline: rgba(27, 29, 31, 0.16);
	--ft-accent: #f6540e;
	--ft-on-accent: #fff8f4;
	--ft-ok: #2f7d3f;
	--ft-ok-bg: rgba(47, 125, 63, 0.12);
	--ft-info: #b23a05;
	--ft-info-bg: rgba(246, 84, 14, 0.12);
	--ft-warn: #8a5a00;
	--ft-warn-bg: rgba(170, 112, 0, 0.14);
	--ft-bad: #b3261e;
	--ft-bad-bg: rgba(179, 38, 30, 0.12);
	--ft-radius: 8rpx;
}

/* 工业深色 / 深色 / 液态深色 */
.ft--ark,
.ft--dark,
.ft--liquidDark {
	--ft-bg: #1b1d1e;
	--ft-surface: #24272a;
	--ft-text: #ecebe6;
	--ft-sub: rgba(236, 235, 230, 0.66);
	--ft-muted: #8b8f8c;
	--ft-hairline: rgba(255, 255, 255, 0.14);
	--ft-accent: #ff6a26;
	--ft-on-accent: #131415;
	--ft-ok: #7fd18e;
	--ft-ok-bg: rgba(127, 209, 142, 0.16);
	--ft-info: #8ec2ff;
	--ft-info-bg: rgba(142, 194, 255, 0.16);
	--ft-warn: #f0c36a;
	--ft-warn-bg: rgba(240, 195, 106, 0.16);
	--ft-bad: #ff8a8a;
	--ft-bad-bg: rgba(255, 138, 138, 0.16);
}

.ft--liquidDark {
	--ft-bg: #121826;
	--ft-surface: rgba(255, 255, 255, 0.06);
	--ft-hairline: rgba(255, 255, 255, 0.12);
}

/* 界园（粉绿） */
.ft--jieyuan {
	--ft-bg: #fffaf7;
	--ft-surface: #f8f0f2;
	--ft-text: #3a3033;
	--ft-sub: #9b8f92;
	--ft-muted: #c0b4b7;
	--ft-hairline: rgba(226, 88, 132, 0.16);
	--ft-accent: #e25884;
	--ft-on-accent: #ffffff;
	--ft-info: #c0406e;
	--ft-info-bg: rgba(226, 88, 132, 0.12);
}

.ft--liquid {
	--ft-bg: rgba(255, 255, 255, 0.92);
	--ft-surface: rgba(255, 255, 255, 0.6);
	--ft-hairline: rgba(64, 158, 255, 0.16);
}

.ft-sheet {
	background: var(--ft-bg);
	border-radius: var(--ft-radius) var(--ft-radius) 0 0;
	max-height: 86vh;
	display: flex;
	flex-direction: column;
	overflow: hidden;
	padding-bottom: env(safe-area-inset-bottom);
}

.ft-head {
	display: flex;
	align-items: flex-start;
	padding: 32rpx 32rpx 20rpx;
	border-bottom: 1rpx solid var(--ft-hairline);
}

.ft-head-main {
	flex: 1;
	min-width: 0;
}

.ft-title {
	display: block;
	font-size: 34rpx;
	font-weight: 700;
	color: var(--ft-text);
}

.ft-sub {
	display: block;
	margin-top: 8rpx;
	font-size: 22rpx;
	color: var(--ft-sub);
	line-height: 1.5;
}

.ft-close {
	width: 60rpx;
	height: 60rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	margin-left: 12rpx;
	flex-shrink: 0;
}

.ft-close-x {
	font-size: 32rpx;
	color: var(--ft-sub);
	line-height: 1;
}

.ft-body {
	max-height: 70vh;
	padding: 20rpx 28rpx 28rpx;
	box-sizing: border-box;
}

.ft-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	padding: 60rpx 24rpx 56rpx;
}

.ft-empty-icon {
	font-size: 64rpx;
	margin-bottom: 16rpx;
}

.ft-state-t {
	font-size: 28rpx;
	color: var(--ft-text);
	text-align: center;
	line-height: 1.6;
}

.ft-state-p {
	margin-top: 12rpx;
	font-size: 24rpx;
	color: var(--ft-sub);
	line-height: 1.6;
	text-align: center;
}

.ft-btn {
	margin-top: 24rpx;
	padding: 14rpx 48rpx;
	border-radius: 999rpx;
	background: var(--ft-accent);
}

.ft-btn-t {
	font-size: 26rpx;
	font-weight: 600;
	color: var(--ft-on-accent);
}

.ft-banner {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 16rpx 20rpx;
	margin-bottom: 16rpx;
	border-radius: 14rpx;
	background: var(--ft-bad-bg);
}

.ft-banner-t {
	flex: 1;
	font-size: 24rpx;
	color: var(--ft-bad);
	line-height: 1.5;
}

.ft-banner-a {
	margin-left: 16rpx;
	font-size: 24rpx;
	font-weight: 600;
	color: var(--ft-accent);
}

.ft-card {
	background: var(--ft-surface);
	border: 1rpx solid var(--ft-hairline);
	border-radius: 18rpx;
	padding: 24rpx;
	margin-bottom: 18rpx;
}

.ft-card-top {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
}

.ft-card-tags {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
}

.ft-type {
	font-size: 27rpx;
	font-weight: 700;
	color: var(--ft-text);
	margin-right: 12rpx;
}

.ft-box {
	font-size: 23rpx;
	color: var(--ft-sub);
}

.ft-status {
	flex-shrink: 0;
	margin-left: 12rpx;
	padding: 6rpx 16rpx;
	border-radius: 999rpx;
	font-size: 22rpx;
	font-weight: 600;
	line-height: 1.4;
	white-space: nowrap;
}

.ft-s--pending {
	color: var(--ft-warn);
	background: var(--ft-warn-bg);
}

.ft-s--approved_pending,
.ft-s--merged_dev,
.ft-s--approved_unknown {
	color: var(--ft-info);
	background: var(--ft-info-bg);
}

.ft-s--merged_stable {
	color: var(--ft-ok);
	background: var(--ft-ok-bg);
}

.ft-s--rejected {
	color: var(--ft-bad);
	background: var(--ft-bad-bg);
}

.ft-desc {
	display: block;
	margin-top: 14rpx;
	font-size: 25rpx;
	color: var(--ft-text);
	line-height: 1.6;
	word-break: break-all;
}

.ft-reason {
	margin-top: 16rpx;
	padding: 16rpx 18rpx;
	border-radius: 12rpx;
	background: var(--ft-bad-bg);
}

.ft-reason-k {
	display: block;
	font-size: 22rpx;
	font-weight: 700;
	color: var(--ft-bad);
	margin-bottom: 6rpx;
}

.ft-reason-v {
	display: block;
	font-size: 24rpx;
	color: var(--ft-text);
	line-height: 1.6;
	word-break: break-all;
}

.ft-card-foot {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-top: 18rpx;
}

.ft-time {
	font-size: 22rpx;
	color: var(--ft-muted);
}

.ft-withdraw {
	padding: 10rpx 28rpx;
	border-radius: 999rpx;
	border: 1rpx solid var(--ft-bad);
}

.ft-withdraw-t {
	font-size: 24rpx;
	font-weight: 600;
	color: var(--ft-bad);
}

.ft-note {
	display: block;
	padding: 8rpx 4rpx 0;
	font-size: 21rpx;
	color: var(--ft-muted);
	line-height: 1.6;
	text-align: center;
}
</style>
