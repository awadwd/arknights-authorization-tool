<template>
	<view class="fb-page">
		<view class="fb-card">
			<view class="fb-head">
				<view class="fb-head-row">
					<text class="fb-title">问题反馈</text>
					<view class="fb-tickets-entry" @click="showMyTickets = true">
						<text class="fb-tickets-entry-t">我的反馈工单 ›</text>
					</view>
				</view>
				<text class="fb-sub">提交后会进入作者的后台审核队列，重要问题会第一时间看到</text>
			</view>

			<!-- #ifndef MP-TOUTIAO -->
			<view class="pr-notice">
				<text class="pr-notice-title">推荐有能力的博士直接提 PR</text>
				<text class="pr-notice-desc">可直接前往 GitHub 仓库提交 Pull Request，最快受理、最优先处理；有效 PR 会出现在「关于我们」的开源贡献名单内。</text>
				<view class="pr-notice-btn" @click="copyDataRepoLink">
					<text class="pr-notice-btn-t">{{ copiedRepo ? '已复制仓库链接' : '点我复制数据仓库链接' }}</text>
				</view>
			</view>
			<!-- #endif -->

			<view class="fb-item">
				<text class="fb-label">反馈类型</text>
				<picker :value="typeIndex" :range="types" @change="onTypeChange">
					<view class="fb-picker">
						<text>{{ types[typeIndex] }}</text>
						<text class="fb-arrow">▾</text>
					</view>
				</picker>
			</view>

			<view class="fb-item">
				<text class="fb-label">问题描述<text class="fb-req">*</text></text>
				<textarea
					class="fb-textarea"
					v-model="desc"
					placeholder="请描述遇到的问题：在哪个页面、点了什么、出现了什么。越具体越好定位。"
					maxlength="500"
					auto-height
				/>
				<text class="fb-count">{{ desc.length }}/500</text>
			</view>

			<view class="fb-item">
				<text class="fb-label">联系方式（选填）</text>
				<!-- #ifdef MP-TOUTIAO -->
				<input class="fb-input" v-model="contact" placeholder="邮箱或其他联系方式，方便回访" maxlength="40" />
				<!-- #endif -->
				<!-- #ifndef MP-TOUTIAO -->
				<input class="fb-input" v-model="contact" placeholder="QQ / 微信，方便回访" maxlength="40" />
				<!-- #endif -->
			</view>

			<button class="fb-submit" :disabled="!canSubmit || submitting" @click="onSubmit">
				{{ submitting ? '提交中...' : '提交反馈' }}
			</button>

			<text class="fb-tip">数据纠错（盒号信息、条码、价格）请到对应盒子的「数据反馈」提交，那里能直接生成修改单。</text>
			<text class="fb-note">提交会记录 IP 归属地与设备信息，仅用于拦截恶意刷单，不用于其他用途。</text>
		</view>

		<!-- 我的反馈工单：查看审核进展 / 撤回审核中的工单 -->
		<ak-feedback-tickets v-if="showMyTickets" theme="simple" @close="showMyTickets = false" />
	</view>
</template>

<script>
	import { submitFeedback } from "@/utils/feedbackSubmit.js";
	import { IS_DOUYIN } from "@/utils/platform.js";

	export default {
		data() {
			return {
				types: ["问题反馈", "功能建议", "其他"],
				typeIndex: 0,
				desc: "",
				contact: "",
				submitting: false,
				copiedRepo: false,
				showMyTickets: false
			};
		},
		computed: {
			canSubmit() {
				return String(this.desc || "").trim().length >= 5;
			}
		},
		methods: {
			copyDataRepoLink() {
				if (IS_DOUYIN) return;
				uni.setClipboardData({
					data: "https://github.com/awadwd/arknights-authorization-data",
					success: () => {
						this.copiedRepo = true;
						uni.showToast({ title: "数据仓库链接已复制", icon: "none" });
						setTimeout(() => { this.copiedRepo = false; }, 2500);
					},
					fail: () => {
						uni.showToast({ title: "复制失败，请手动搜索仓库名", icon: "none" });
					}
				});
			},
			onTypeChange(e) {
				this.typeIndex = Number(e.detail.value) || 0;
			},
			async onSubmit() {
				if (!this.canSubmit || this.submitting) return;
				this.submitting = true;
				const r = await submitFeedback({
					type: this.types[this.typeIndex],
					description: String(this.desc || "").trim(),
					contact: String(this.contact || "").trim()
				});
				this.submitting = false;
				if (r.ok) {
					uni.showModal({
						title: "已收到",
						content: "感谢反馈！作者会尽快处理，必要时会通过你留的联系方式回访。进度可在「我的反馈工单」查看，审核中可撤回。",
						showCancel: false,
						confirmText: "知道了",
						success: () => uni.navigateBack()
					});
				} else {
					uni.showToast({ title: r.error || "提交失败，请稍后再试", icon: "none" });
				}
			}
		}
	};
</script>

<style scoped>
	.fb-page {
		min-height: 100vh;
		background: #f5f6f8;
		padding: 24rpx;
		box-sizing: border-box;
	}

	.fb-card {
		background: #fff;
		border-radius: 20rpx;
		padding: 32rpx 28rpx 28rpx;
		box-shadow: 0 6rpx 24rpx rgba(31, 45, 61, 0.06);
	}

	.fb-head {
		margin-bottom: 26rpx;
	}

	.fb-head-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.fb-tickets-entry {
		flex-shrink: 0;
		margin-left: 16rpx;
		padding: 10rpx 22rpx;
		border-radius: 999rpx;
		background: #f2f8ff;
		border: 1px solid rgba(64, 158, 255, 0.35);
	}

	.fb-tickets-entry-t {
		font-size: 24rpx;
		font-weight: 600;
		color: #1f6feb;
		line-height: 1.4;
	}

	.fb-title {
		display: block;
		font-size: 34rpx;
		font-weight: 700;
		color: #1f2d3d;
	}

	.fb-sub {
		display: block;
		margin-top: 8rpx;
		font-size: 24rpx;
		color: #8a94a6;
		line-height: 1.5;
	}

	.fb-item {
		margin-bottom: 26rpx;
	}

	.fb-label {
		display: block;
		font-size: 26rpx;
		color: #3d4c63;
		font-weight: 600;
		margin-bottom: 12rpx;
	}

	.fb-req {
		color: #f6540e;
		margin-left: 4rpx;
	}

	.fb-picker {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 88rpx;
		padding: 0 24rpx;
		background: #f7f8fb;
		border-radius: 14rpx;
		font-size: 28rpx;
		color: #1f2d3d;
	}

	.fb-arrow {
		color: #98a2b3;
		font-size: 22rpx;
	}

	.fb-textarea {
		width: 100%;
		min-height: 220rpx;
		padding: 20rpx 22rpx;
		background: #f7f8fb;
		border-radius: 14rpx;
		font-size: 27rpx;
		color: #1f2d3d;
		line-height: 1.6;
		box-sizing: border-box;
	}

	.fb-count {
		display: block;
		text-align: right;
		font-size: 22rpx;
		color: #b0b8c4;
		margin-top: 8rpx;
	}

	.fb-input {
		height: 88rpx;
		padding: 0 24rpx;
		background: #f7f8fb;
		border-radius: 14rpx;
		font-size: 27rpx;
		color: #1f2d3d;
	}

	.fb-submit {
		margin-top: 8rpx;
		height: 92rpx;
		line-height: 92rpx;
		border-radius: 999rpx;
		background: linear-gradient(135deg, #f97316 0%, #f6540e 100%);
		color: #fff;
		font-size: 30rpx;
		font-weight: 700;
	}

	.fb-submit[disabled] {
		opacity: 0.45;
	}

	.fb-tip {
		display: block;
		margin-top: 22rpx;
		font-size: 22rpx;
		color: #98a2b3;
		line-height: 1.6;
	}

	.fb-note {
		display: block;
		margin-top: 10rpx;
		font-size: 20rpx;
		color: #b0b8c4;
		line-height: 1.6;
	}

	.pr-notice {
		margin: 4rpx 0 26rpx;
		padding: 22rpx 24rpx;
		border-radius: 18rpx;
		background: rgba(64, 158, 255, .08);
		border: 1px solid rgba(64, 158, 255, .26);
	}
	.pr-notice-title {
		display: block;
		font-size: 28rpx;
		font-weight: 700;
		color: #1f6feb;
		line-height: 1.5;
	}
	.pr-notice-desc {
		display: block;
		margin-top: 6rpx;
		font-size: 24rpx;
		line-height: 1.65;
		color: #4a5568;
	}
	.pr-notice-btn {
		margin-top: 16rpx;
		padding: 14rpx 0;
		text-align: center;
		border-radius: 999rpx;
		background: #1f6feb;
	}
	.pr-notice-btn-t {
		font-size: 26rpx;
		font-weight: 600;
		color: #ffffff;
	}
</style>
