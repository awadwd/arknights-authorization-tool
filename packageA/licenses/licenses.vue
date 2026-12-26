<template>
	<view :class="['lic', 'theme-' + themeMode]">
		<view class="lic-head">
			<text class="lic-title">开源协议与素材来源</text>
			<text class="lic-sub">本工具是玩家自制的查询与模拟器，非官方产品。下面逐项写清我们用了谁的代码、谁的素材，以及各自的授权范围。</text>
		</view>

		<view class="lic-card" v-for="(s, i) in sections" :key="i">
			<view class="lc-head">
				<text class="lc-name">{{ s.name }}</text>
				<text class="lc-tag" :class="'tag-' + s.tone">{{ s.license }}</text>
			</view>
			<text class="lc-owner" v-if="s.owner">{{ s.owner }}</text>
			<view class="lc-body">
				<text class="lc-p" v-for="(p, pi) in s.paras" :key="pi">{{ p }}</text>
			</view>
			<!-- #ifndef MP-TOUTIAO -->
			<view class="lc-link" v-if="s.url" @click="copyLink(s.url)">
				<text class="lc-link-t">{{ s.url }}</text>
				<text class="lc-link-a">复制</text>
			</view>
			<!-- #endif -->
		</view>

		<view class="lic-foot">
			<!-- #ifdef MP-TOUTIAO -->
			<text class="lf-p">如果你认为这里的任何一处引用侵犯了你的权利，请通过「关于我们 → 问题反馈」联系我们，我们会在核实后立即处理。</text>
			<!-- #endif -->
			<!-- #ifndef MP-TOUTIAO -->
			<text class="lf-p">如果你认为这里的任何一处引用侵犯了你的权利，请通过「关于我们 → 反馈群」联系我们，我们会在核实后立即处理。</text>
			<!-- #endif -->
			<text class="lf-at">最后更新：2026-12-13</text>
		</view>
	</view>
</template>

<script>
import { IS_DOUYIN } from "@/utils/platform.js";
/* 一次性写死的静态说明，不用接口：这类文本改得慢，也不该在离线时打不开 */
const SECTIONS = [
	{
		name: '方舟通行证谷子查询工具（本项目）',
		owner: '本项目作者与贡献者',
		license: 'MIT（仅代码）',
		tone: 'own',
		paras: [
			'本项目源码公开在 GitHub（awadwd/Arknights-Authorization-Tool），除第三方素材与游戏数据外，程序代码以 MIT 协议分享：可自由使用、修改、分发，保留版权声明即可。',
			'盒号数据、卡面配色等整理成果跟随代码一并以 MIT 提供，但其中涉及的干员名、立绘、标识仍归原权利人，不在本项目的授权范围内。',
			'禁止将本工具或其衍生版本用于商业售卖、代查收费、代印接单等盈利场景。'
		],
		url: 'https://github.com/awadwd/Arknights-Authorization-Tool'
	},
	{
		name: 'AKMT Vector Studio / arknights-merch-generator',
		owner: 'CuilbNacl',
		license: 'MIT（Code Only）',
		tone: 'mit',
		paras: [
			'模拟抽卡 NEXT 的卡面版式参考了该项目的通行证模板：装饰层（左缘竖排 RHODES ISLAND 字标、分隔线、厂标、右下角 logo 与白色小块的相对位置）取自其 public/templates/pass1-front-deco.svg，转成透明 PNG 后使用。',
			'该项素材的代码部分为 MIT 协议；仓库内所有《明日方舟》相关的游戏素材、图标、logo、模板与字体，版权仍归鹰角网络等原权利人，禁止商用。',
			'感谢作者把版式与矢量资源开源，卡面才能贴着实体通行证的样子做。'
		],
		url: 'https://github.com/CuilbNacl/akmt-vector-studio'
	},
	{
		name: 'PRTS.wiki（明日方舟中文 Wiki）',
		owner: 'PRTS.wiki 及其编辑者',
		license: 'CC BY-NC-SA',
		tone: 'cc',
		paras: [
			'干员立绘、英文名、阵营归属等资料来自 PRTS.wiki，按其站点声明以 CC BY-NC-SA 协议使用：署名、非商业、相同方式共享。',
			'立绘通过 media.prts.wiki 的缩略图接口按需加载，本项目不重新分发原图，也不对图床做镜像。',
			'具体授权以 PRTS.wiki 页面底部的协议声明为准。'
		],
		url: 'https://prts.wiki/'
	},
	{
		name: '《明日方舟》/ 鹰角网络',
		owner: '上海鹰角网络科技有限公司（Hypergryph）',
		license: '版权归原权利人',
		tone: 'hyper',
		paras: [
			'《明日方舟》的角色、美术、名称、标识、通行证设计等知识产权归鹰角网络及其原版权方所有。',
			'本工具为玩家自制的非商业查询与模拟工具，与鹰角网络无任何隶属或合作关系，不代表官方立场。',
			'模拟抽卡仅为视觉娱乐，不产生任何真实商品或交易；卡面为程序按版式重绘，不是官方印刷品。'
		],
		url: ''
	},
	{
		name: '开源依赖',
		owner: '各依赖的作者',
		license: 'MIT / Apache-2.0',
		tone: 'dep',
		paras: [
			'uni-app（Apache-2.0）、Vue 3（MIT）、pinia（MIT）等框架与库，按各自协议使用。',
			'图标与字体若来自开源项目，均在其协议允许范围内使用；未特别注明的图形元素为本项目自行绘制。'
		],
		url: ''
	}
];

export default {
	data() {
		return {
			themeMode: 'simple',
			sections: SECTIONS
		};
	},
	onLoad() {
		try {
			const t = uni.getStorageSync('themeMode');
			if (t === 'simple' || t === 'ak' || t === 'ark' || t === 'jieyuan' || t === 'liquid' || t === 'liquidDark') {
				this.themeMode = t;
			} else if (t === 'light') {
				this.themeMode = 'simple';
			} else if (t === 'dark') {
				this.themeMode = 'dark';
			}
		} catch (e) {}
	},
	methods: {
		copyLink(url) {
			if (IS_DOUYIN || !url) return;
			try {
				uni.setClipboardData({
					data: url,
					success() { uni.showToast({ title: '链接已复制', icon: 'none' }); }
				});
			} catch (e) {
				uni.showToast({ title: '复制失败', icon: 'none' });
			}
		}
	}
};
</script>

<style>
.lic {
	/* 默认深色（theme-dark / 未识别主题） */
	--lic-bg: #0d0f12;
	--lic-fg: #eef1f6;
	--lic-sub: #8b93a3;
	--lic-card-bg: rgba(255, 255, 255, .045);
	--lic-card-border: rgba(255, 255, 255, .09);
	--lic-card-shadow: none;
	--lic-owner: #6a7484;
	--lic-p: #b9c1cf;
	--lic-link-bg: rgba(255, 255, 255, .04);
	--lic-link-fg: #8b93a3;
	--lic-accent: #cfd05a;
	--lic-accent-bg: rgba(207, 208, 90, .14);
	--lic-foot: #6a7484;
	--lic-at: #4c5460;
	min-height: 100vh;
	padding: 18px 16px 40px;
	box-sizing: border-box;
	background: var(--lic-bg);
	color: var(--lic-fg);
}

/* 简约（浅色） */
.lic.theme-simple,
.lic.theme-light {
	--lic-bg: #f5f5f5;
	--lic-fg: #1d2026;
	--lic-sub: #5f6a78;
	--lic-card-bg: #ffffff;
	--lic-card-border: rgba(20, 24, 30, .07);
	--lic-card-shadow: 0 1px 3px rgba(20, 24, 30, .05);
	--lic-owner: #8a8f99;
	--lic-p: #3f4856;
	--lic-link-bg: rgba(20, 24, 30, .04);
	--lic-link-fg: #6b7380;
	--lic-accent: #6d6e12;
	--lic-accent-bg: rgba(207, 208, 90, .28);
	--lic-foot: #8a8f99;
	--lic-at: #9aa0aa;
}

/* AK 浅色 */
.lic.theme-ak {
	--lic-bg: #efefec;
	--lic-fg: #1b1d1f;
	--lic-sub: rgba(27, 29, 31, .68);
	--lic-card-bg: #fdfdfb;
	--lic-card-border: rgba(27, 29, 31, .10);
	--lic-card-shadow: none;
	--lic-owner: #8d908e;
	--lic-p: #3a3d3c;
	--lic-link-bg: #ecece9;
	--lic-link-fg: #5d6360;
	--lic-accent: #6d6e12;
	--lic-accent-bg: rgba(207, 208, 90, .30);
	--lic-foot: #7d827f;
	--lic-at: #9a9d99;
}

/* 科技深色 */
.lic.theme-ark {
	--lic-bg: #131415;
	--lic-fg: #ecebe6;
	--lic-sub: rgba(236, 235, 230, .66);
	--lic-card-bg: #1b1d1e;
	--lic-card-border: rgba(236, 235, 230, .10);
	--lic-card-shadow: none;
	--lic-owner: #8b8f8c;
	--lic-p: #c9c8c3;
	--lic-link-bg: #232628;
	--lic-link-fg: #9a9e9a;
	--lic-accent: #cfd05a;
	--lic-accent-bg: rgba(207, 208, 90, .16);
	--lic-foot: #8b8f8c;
	--lic-at: #6f7370;
}

/* 界园 */
.lic.theme-jieyuan {
	--lic-bg: #FAF3E0;
	--lic-fg: #333333;
	--lic-sub: #7a6a5a;
	--lic-card-bg: rgba(255, 255, 255, .9);
	--lic-card-border: rgba(226, 88, 132, .15);
	--lic-card-shadow: none;
	--lic-owner: #8a7a6a;
	--lic-p: #4a4038;
	--lic-link-bg: rgba(226, 88, 132, .07);
	--lic-link-fg: #8a6a78;
	--lic-accent: #c0406e;
	--lic-accent-bg: rgba(226, 88, 132, .12);
	--lic-foot: #8a7a6a;
	--lic-at: #a09080;
}

/* 液态玻璃浅色 */
.lic.theme-liquid {
	--lic-bg: #e5eaf3;
	--lic-fg: #1c2333;
	--lic-sub: #5a6478;
	--lic-card-bg: #f7f9fc;
	--lic-card-border: rgba(60, 60, 67, .08);
	--lic-card-shadow: 0 2rpx 10rpx rgba(31, 41, 71, .06);
	--lic-owner: #7b8496;
	--lic-p: #3a4356;
	--lic-link-bg: #eef2f9;
	--lic-link-fg: #5a6478;
	--lic-accent: #3d6fd6;
	--lic-accent-bg: rgba(61, 111, 214, .12);
	--lic-foot: #6f788a;
	--lic-at: #98a0b0;
}

/* 液态玻璃深色 */
.lic.theme-liquidDark {
	--lic-bg: #101219;
	--lic-fg: #eef1f6;
	--lic-sub: #8b93a3;
	--lic-card-bg: #191d27;
	--lic-card-border: rgba(255, 255, 255, .08);
	--lic-card-shadow: none;
	--lic-owner: #7e8697;
	--lic-p: #c2c8d4;
	--lic-link-bg: #1f2430;
	--lic-link-fg: #9aa2b3;
	--lic-accent: #cfd05a;
	--lic-accent-bg: rgba(207, 208, 90, .16);
	--lic-foot: #8a93a5;
	--lic-at: #5f6674;
}

.lic-head { padding: 4px 2px 16px; }
.lic-title {
	display: block;
	font: 800 21px/1.3 "PingFang SC", system-ui, sans-serif;
	letter-spacing: -.01em;
}
.lic-sub {
	display: block;
	margin-top: 8px;
	font: 500 12px/1.75 "PingFang SC", system-ui, sans-serif;
	color: var(--lic-sub);
}

.lic-card {
	margin-bottom: 12px;
	padding: 14px 14px 12px;
	border-radius: 12px;
	background: var(--lic-card-bg);
	border: .5px solid var(--lic-card-border);
	box-shadow: var(--lic-card-shadow);
}

.lc-head { display: flex; align-items: flex-start; gap: 8px; }
.lc-name {
	flex: 1;
	font: 700 14px/1.45 "PingFang SC", system-ui, sans-serif;
}
.lc-tag {
	flex: 0 0 auto;
	margin-top: 1px;
	padding: 3px 7px;
	border-radius: 5px;
	font: 700 9px/1 "SF Mono", Menlo, monospace;
	letter-spacing: .04em;
	white-space: nowrap;
}
.tag-own { color: #cfd05a; background: rgba(207, 208, 90, .15); }
.tag-mit { color: #7fc8a9; background: rgba(127, 200, 169, .15); }
.tag-cc { color: #86b6f0; background: rgba(134, 182, 240, .15); }
.tag-hyper { color: #f0a486; background: rgba(240, 164, 134, .15); }
.tag-dep { color: #b3a7e6; background: rgba(179, 167, 230, .15); }
.lic.theme-simple .tag-own,
.lic.theme-light .tag-own,
.lic.theme-ak .tag-own,
.lic.theme-liquid .tag-own,
.lic.theme-jieyuan .tag-own { color: #6d6e12; background: rgba(207, 208, 90, .28); }
.lic.theme-simple .tag-mit,
.lic.theme-light .tag-mit,
.lic.theme-ak .tag-mit,
.lic.theme-liquid .tag-mit,
.lic.theme-jieyuan .tag-mit { color: #1d6b52; background: rgba(60, 170, 135, .16); }
.lic.theme-simple .tag-cc,
.lic.theme-light .tag-cc,
.lic.theme-ak .tag-cc,
.lic.theme-liquid .tag-cc,
.lic.theme-jieyuan .tag-cc { color: #1d4f80; background: rgba(70, 140, 210, .14); }
.lic.theme-simple .tag-hyper,
.lic.theme-light .tag-hyper,
.lic.theme-ak .tag-hyper,
.lic.theme-liquid .tag-hyper,
.lic.theme-jieyuan .tag-hyper { color: #9c4a2a; background: rgba(220, 130, 90, .16); }
.lic.theme-simple .tag-dep,
.lic.theme-light .tag-dep,
.lic.theme-ak .tag-dep,
.lic.theme-liquid .tag-dep,
.lic.theme-jieyuan .tag-dep { color: #4c3f8a; background: rgba(150, 135, 220, .16); }

.lc-owner {
	display: block;
	margin-top: 5px;
	font: 500 10.5px/1.4 "SF Mono", Menlo, monospace;
	color: var(--lic-owner);
}

.lc-body { margin-top: 9px; }
.lc-p {
	display: block;
	margin-top: 6px;
	font: 500 12px/1.8 "PingFang SC", system-ui, sans-serif;
	color: var(--lic-p);
}

.lc-link {
	margin-top: 10px;
	padding: 8px 10px;
	display: flex;
	align-items: center;
	gap: 8px;
	border-radius: 8px;
	background: var(--lic-link-bg);
}
.lc-link-t {
	flex: 1;
	font: 500 10.5px/1.4 "SF Mono", Menlo, monospace;
	color: var(--lic-link-fg);
	word-break: break-all;
}
.lc-link-a {
	flex: 0 0 auto;
	padding: 3px 8px;
	border-radius: 999px;
	font: 600 10px/1 "PingFang SC", system-ui, sans-serif;
	color: var(--lic-accent);
	background: var(--lic-accent-bg);
}

.lic-foot { margin-top: 18px; padding: 0 4px; }
.lf-p {
	display: block;
	font: 500 11px/1.75 "PingFang SC", system-ui, sans-serif;
	color: var(--lic-foot);
}
.lf-at {
	display: block;
	margin-top: 8px;
	font: 500 10px/1 "SF Mono", Menlo, monospace;
	color: var(--lic-at);
	letter-spacing: .06em;
}
</style>
