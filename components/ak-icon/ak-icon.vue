<template>
	<image class="ak-icon" :src="src" mode="aspectFit" :style="iconStyle" />
</template>

<script>
/**
 * 全项目统一图标组件（配合 static/icons/*.png 单色线性图标集）。
 *
 * 用法：
 *   <ak-icon name="close" size="32" />
 *   <ak-icon name="check" size="28" tone="white" />   // 深色/彩色底上用白色版
 *   <view class="ak-inline"><ak-icon name="search" size="24" /><text>点击查看大图</text></view>
 *
 * 图标集由 tools/gen_icons.cjs 生成：默认色 #5b6472，tone="white" 用 *-w.png（#fff）。
 */
export default {
	name: 'AkIcon',
	props: {
		name: { type: String, required: true },
		// 数字按 rpx，字符串原样传给 width/height（如 '32px'）
		size: { type: [Number, String], default: 32 },
		tone: { type: String, default: 'default' }
	},
	computed: {
		src() {
			return '/static/icons/' + this.name + (this.tone === 'white' ? '-w' : '') + '.png';
		},
		iconStyle() {
			let s = this.size;
			// 模板里写 size="32" 拿到的是字符串 "32"，同样按 rpx 处理；
			// 只有像 "15px" / "1.2em" / "100%" 这种带单位的字符串才原样使用
			if (typeof s === 'number') {
				s = s + 'rpx';
			} else {
				const t = String(s == null ? '' : s).trim();
				s = /^\d+(\.\d+)?$/.test(t) ? t + 'rpx' : t;
			}
			return { width: s, height: s };
		}
	}
};
</script>

<style>
.ak-icon {
	display: inline-block;
	vertical-align: middle;
	flex-shrink: 0;
}
.ak-inline {
	display: inline-flex;
	flex-direction: row;
	align-items: center;
}
.ak-inline .ak-icon {
	margin-right: 8rpx;
}
/* 图标 + 文案 的通用行布局（图标在左，文案继承外层字号/颜色） */
.ak-row {
	display: flex;
	flex-direction: row;
	align-items: center;
}
.ak-row-top {
	display: flex;
	flex-direction: row;
	align-items: flex-start;
}
.ak-row .ak-icon,
.ak-row-top .ak-icon {
	margin-right: 8rpx;
}
.ak-row-top .ak-icon {
	margin-top: 3rpx;
}
.ak-text-gap {
	margin-left: 6rpx;
}
</style>
