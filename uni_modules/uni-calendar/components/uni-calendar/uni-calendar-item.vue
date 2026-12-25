<template>
	<view class="uni-calendar-item__weeks-box" :class="{
		'uni-calendar-item--disable':weeks.disable,
		'uni-calendar-item--isDay':calendar.fullDate === weeks.fullDate && weeks.isDay,
		'uni-calendar-item--checked':(calendar.fullDate === weeks.fullDate && !weeks.isDay) ,
		'uni-calendar-item--before-checked':weeks.beforeMultiple,
		'uni-calendar-item--multiple': weeks.multiple,
		'uni-calendar-item--after-checked':weeks.afterMultiple,
		}"
	 @click="choiceDate(weeks)">
		<view class="uni-calendar-item__weeks-box-item">
			<text v-if="selected&&weeks.extraInfo" class="uni-calendar-item__weeks-box-circle"></text>
			<text class="uni-calendar-item__weeks-box-text" :class="{
				'uni-calendar-item--isDay-text': weeks.isDay,
				'uni-calendar-item--isDay':calendar.fullDate === weeks.fullDate && weeks.isDay,
				'uni-calendar-item--checked':calendar.fullDate === weeks.fullDate && !weeks.isDay,
				'uni-calendar-item--before-checked':weeks.beforeMultiple,
				'uni-calendar-item--multiple': weeks.multiple,
				'uni-calendar-item--after-checked':weeks.afterMultiple,
				'uni-calendar-item--disable':weeks.disable,
				}">{{weeks.date}}</text>
			<text v-if="!lunar&&!weeks.extraInfo && weeks.isDay" class="uni-calendar-item__weeks-lunar-text" :class="{
				'uni-calendar-item--isDay-text':weeks.isDay,
				'uni-calendar-item--isDay':calendar.fullDate === weeks.fullDate && weeks.isDay,
				'uni-calendar-item--checked':calendar.fullDate === weeks.fullDate && !weeks.isDay,
				'uni-calendar-item--before-checked':weeks.beforeMultiple,
				'uni-calendar-item--multiple': weeks.multiple,
				'uni-calendar-item--after-checked':weeks.afterMultiple,
				}">{{todayText}}</text>
			<text v-if="lunar&&!weeks.extraInfo" class="uni-calendar-item__weeks-lunar-text" :class="{
				'uni-calendar-item--isDay-text':weeks.isDay,
				'uni-calendar-item--isDay':calendar.fullDate === weeks.fullDate && weeks.isDay,
				'uni-calendar-item--checked':calendar.fullDate === weeks.fullDate && !weeks.isDay,
				'uni-calendar-item--before-checked':weeks.beforeMultiple,
				'uni-calendar-item--multiple': weeks.multiple,
				'uni-calendar-item--after-checked':weeks.afterMultiple,
				'uni-calendar-item--disable':weeks.disable,
				}">{{weeks.isDay ? todayText : (weeks.lunar.IDayCn === '初一'?weeks.lunar.IMonthCn:weeks.lunar.IDayCn)}}</text>
			<text v-if="weeks.extraInfo&&weeks.extraInfo.info" class="uni-calendar-item__weeks-lunar-text" :class="{
				'uni-calendar-item--extra':weeks.extraInfo.info,
				'uni-calendar-item--isDay-text':weeks.isDay,
				'uni-calendar-item--isDay':calendar.fullDate === weeks.fullDate && weeks.isDay,
				'uni-calendar-item--checked':calendar.fullDate === weeks.fullDate && !weeks.isDay,
				'uni-calendar-item--before-checked':weeks.beforeMultiple,
				'uni-calendar-item--multiple': weeks.multiple,
				'uni-calendar-item--after-checked':weeks.afterMultiple,
				'uni-calendar-item--disable':weeks.disable,
				}">{{weeks.extraInfo.info}}</text>
		</view>
	</view>
</template>

<script>
	import { initVueI18n } from './i18n.js'
	const { t } = initVueI18n()

	export default {
		emits:['change'],
		props: {
			weeks: {
				type: Object,
				default () {
					return {}
				}
			},
			calendar: {
				type: Object,
				default: () => {
					return {}
				}
			},
			selected: {
				type: Array,
				default: () => {
					return []
				}
			},
			lunar: {
				type: Boolean,
				default: false
			}
		},
		computed: {
			todayText() {
				return t("uni-calender.today")
			},
		},
		methods: {
			choiceDate(weeks) {
				this.$emit('change', weeks)
			}
		}
	}
</script>

<style lang="scss" scoped>
	/* 颜色全部走 CSS 变量（页面可按主题覆盖），选中态为圆形 */
	.uni-calendar-item__weeks-box {
		flex: 1;
		/* #ifndef APP-NVUE */
		display: flex;
		/* #endif */
		flex-direction: column;
		justify-content: center;
		align-items: center;
		padding: 8rpx 0;
		background-color: transparent;
	}

	.uni-calendar-item__weeks-box-text {
		font-size: 30rpx;
		font-weight: 500;
		color: var(--uc-text, #333333);
	}

	.uni-calendar-item__weeks-lunar-text {
		font-size: 20rpx;
		color: var(--uc-sub, #9aa0a6);
	}

	.uni-calendar-item__weeks-box-item {
		position: relative;
		/* #ifndef APP-NVUE */
		display: flex;
		/* #endif */
		flex-direction: column;
		justify-content: center;
		align-items: center;
		width: 76rpx;
		height: 76rpx;
		border-radius: 50%;
		transition: background-color 0.15s ease;
	}

	/* 打点圆点 */
	.uni-calendar-item__weeks-box-circle {
		position: absolute;
		top: 2rpx;
		right: 6rpx;
		width: 12rpx;
		height: 12rpx;
		border-radius: 50%;
		background-color: var(--uc-dot, #e43d33);
	}

	/* 有类型标签时的文字色 */
	.uni-calendar-item--extra {
		color: var(--uc-extra, var(--uc-dot, #e43d33));
		font-weight: 500;
	}

	/* 今天 */
	.uni-calendar-item--isDay .uni-calendar-item__weeks-box-item {
		background-color: var(--uc-today-bg, rgba(41, 121, 255, 0.12));
	}

	.uni-calendar-item--isDay-text {
		color: var(--uc-primary, #2979ff);
		font-weight: 700;
	}

	/* 选中（置于「今天」之后以保证优先级） */
	.uni-calendar-item--checked .uni-calendar-item__weeks-box-item,
	.uni-calendar-item--multiple .uni-calendar-item__weeks-box-item,
	.uni-calendar-item--before-checked .uni-calendar-item__weeks-box-item,
	.uni-calendar-item--after-checked .uni-calendar-item__weeks-box-item {
		background-color: var(--uc-primary, #2979ff);
	}

	.uni-calendar-item--checked .uni-calendar-item__weeks-box-text,
	.uni-calendar-item--checked .uni-calendar-item__weeks-lunar-text,
	.uni-calendar-item--multiple .uni-calendar-item__weeks-box-text,
	.uni-calendar-item--before-checked .uni-calendar-item__weeks-box-text,
	.uni-calendar-item--after-checked .uni-calendar-item__weeks-box-text {
		color: var(--uc-on-primary, #ffffff);
	}

	/* 非本月日期 */
	.uni-calendar-item--disable .uni-calendar-item__weeks-box-text,
	.uni-calendar-item__weeks-box-text.uni-calendar-item--disable,
	.uni-calendar-item--disable .uni-calendar-item__weeks-lunar-text {
		color: var(--uc-disabled, #c8c9cc);
	}
</style>
