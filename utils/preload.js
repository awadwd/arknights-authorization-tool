// utils/preload.js
//
// 模拟抽卡的资源预载
// ---------------------------------------------------------------------------
// 抽卡页有三处会「等网络」，全都在最影响手感的位置：
//
//   1. 立绘：media.prts.wiki 上的 600px PNG，一张 100~300KB。翻面那一瞬间才开始下
//      载，网速一般的话卡面先出一块灰底，半秒后才有人。预载过一次之后 image 组件
//      直接命中本地缓存，翻面是即刻的。
//   2. 音效：static/sfx/*.mp3 在包内，但 InnerAudioContext 首次 play 要现解码，
//      撕封条那一声会晚 50~150ms —— 正好卡在手势反馈上。
//   3. 卡面样式：Character_Style.json（20KB，英文名 + 阵营色），决定整张卡的颜色。
//      没预载就只能在拆卡时回源，慢一步就是一片默认灰。
//
// 所以这里做一份统一的「预载清单」，三件事各自可开关，默认全开。
// 预载范围只到「当前这一盒」的立绘（一盒最多 7 人 × 精一精二 = 14 张，约 2~3MB），
// 不是全库 818 张 —— 全量要 100MB 以上，那是在替用户烧流量。
//
// 所有接口都不抛错：预载失败最多是回到「不预载」的老体验，不能反过来把页面搞崩。
// ---------------------------------------------------------------------------

import * as sfx from './gachaSfx.js';
import { loadCharStyle, preloadStatus as styleStatus } from './charStyle.js';

const K_CFG = 'gachaPreloadCfg';       // { img: bool, audio: bool, style: bool }
const K_STATE = 'gachaPreloadState';   // 上一次预载的结果，给 UI 显示

/* 立绘并发：3 条同时在跑。再高会跟页面里正在加载的卡面抢队列，反而更慢 */
const IMG_CONCURRENCY = 3;
/* 单张图超时：prts 的 thumb 偶尔会卡住，卡住就跳过，不能拖死整个预载 */
const IMG_TIMEOUT = 12000;

const DEFAULT_CFG = { img: true, audio: true, style: true };

function readStorage(key, fallback) {
	try {
		const v = uni.getStorageSync(key);
		return v === '' || v === undefined || v === null ? fallback : v;
	} catch (e) {
		return fallback;
	}
}

function writeStorage(key, value) {
	try {
		uni.setStorageSync(key, value);
	} catch (e) {
		/* 配额满：不预载也能玩 */
	}
}

// ── 开关 ────────────────────────────────────────────────────────────────

export function getConfig() {
	const v = readStorage(K_CFG, null);
	if (!v || typeof v !== 'object') return Object.assign({}, DEFAULT_CFG);
	return {
		img: v.img === undefined ? DEFAULT_CFG.img : !!v.img,
		audio: v.audio === undefined ? DEFAULT_CFG.audio : !!v.audio,
		style: v.style === undefined ? DEFAULT_CFG.style : !!v.style
	};
}

export function setConfig(patch) {
	const cfg = Object.assign(getConfig(), patch || {});
	writeStorage(K_CFG, cfg);
	return cfg;
}

/** 三类都关掉就等于「不预载」，页面上要据此收起进度条 */
export function anyEnabled(cfg) {
	const c = cfg || getConfig();
	return !!(c.img || c.audio || c.style);
}

// ── 上一次的预载结果 ────────────────────────────────────────────────────

export function getState() {
	const v = readStorage(K_STATE, null);
	if (!v || typeof v !== 'object') return { key: '', imgs: 0, total: 0, at: 0, audio: 0, style: false };
	return {
		key: String(v.key || ''),
		imgs: Number(v.imgs) || 0,
		total: Number(v.total) || 0,
		at: Number(v.at) || 0,
		audio: Number(v.audio) || 0,
		style: !!v.style
	};
}

function saveState(patch) {
	writeStorage(K_STATE, Object.assign(getState(), patch || {}));
}

/** 这一盒的立绘上次预载过没有（换盒号就失效，因为看到的不是同一批图） */
export function artsReadyFor(key) {
	const st = getState();
	return !!key && st.key === key && st.total > 0 && st.imgs >= st.total;
}

// ── 图片 ────────────────────────────────────────────────────────────────

/**
 * 逐张预热立绘：getImageInfo 会把图下载并解码，之后 image 组件用同一个 URL
 * 直接命中本地缓存，翻面时不再有空白期。
 *
 * @param {string[]} urls
 * @param {(done:number,total:number)=>void} onProgress
 * @param {{cancelled:boolean}} token 外部想中断就把它置 true
 * @returns {Promise<{ok:number,total:number}>}
 */
export function preloadArts(urls, onProgress, token) {
	const list = [];
	const seen = {};
	(urls || []).forEach((u) => {
		const s = String(u || '').trim();
		if (!s) return;
		if (seen[s]) return;
		seen[s] = 1;
		list.push(s);
	});
	const total = list.length;
	if (!total) return Promise.resolve({ ok: 0, total: 0 });

	let done = 0;
	let ok = 0;
	let cursor = 0;

	const one = (url) => new Promise((resolve) => {
		let settled = false;
		const finish = (good) => {
			if (settled) return;
			settled = true;
			done++;
			if (good) ok++;
			if (typeof onProgress === 'function') {
				try { onProgress(done, total); } catch (e) {}
			}
			resolve();
		};
		// 超时兜底：getImageInfo 在个别 CDN 上不回 fail 也不回 success
		const timer = setTimeout(() => finish(false), IMG_TIMEOUT);
		try {
			uni.getImageInfo({
				src: url,
				success() { clearTimeout(timer); finish(true); },
				fail() { clearTimeout(timer); finish(false); }
			});
		} catch (e) {
			clearTimeout(timer);
			finish(false);
		}
	});

	const worker = async () => {
		while (cursor < total) {
			if (token && token.cancelled) return;
			const i = cursor++;
			await one(list[i]);
		}
	};

	const lanes = [];
	for (let i = 0; i < Math.min(IMG_CONCURRENCY, total); i++) lanes.push(worker());

	return Promise.all(lanes).then(() => ({ ok, total }));
}

// ── 音效 ────────────────────────────────────────────────────────────────

/** 把 6 个音效的播放器提前建好并解码（静音触发一次播放），撕封条那一声才不迟到 */
export function preloadAudio() {
	try {
		return sfx.warmup();
	} catch (e) {
		return 0;
	}
}

// ── 卡面样式 ────────────────────────────────────────────────────────────

export function preloadStyle() {
	return loadCharStyle({ force: true })
		.then(() => !!styleStatus().ready)
		.catch(() => false);
}

// ── 一把梭 ──────────────────────────────────────────────────────────────

/**
 * 按当前开关跑一遍预载。
 *
 * @param {object} opts
 * @param {string[]} opts.arts   本盒需要预热的立绘 URL（调用方从卡表里取）
 * @param {string}   opts.key    这一批立绘属于哪个盒号，用来判断「本盒已预载」
 * @param {(p:{phase:string,done:number,total:number,label:string})=>void} opts.onProgress
 * @param {{cancelled:boolean}} opts.token
 */
export async function runPreload(opts) {
	const o = opts || {};
	const cfg = getConfig();
	const token = o.token || { cancelled: false };
	const report = (p) => {
		if (typeof o.onProgress === 'function') {
			try { o.onProgress(p); } catch (e) {}
		}
	};

	let imgs = 0;
	let imgsTotal = 0;
	let audio = 0;
	let style = false;

	if (cfg.style) {
		report({ phase: 'style', done: 0, total: 1, label: '卡面样式' });
		style = await preloadStyle();
		report({ phase: 'style', done: 1, total: 1, label: '卡面样式' });
	}

	if (cfg.audio) {
		report({ phase: 'audio', done: 0, total: 1, label: '音效' });
		audio = preloadAudio();
		report({ phase: 'audio', done: 1, total: 1, label: '音效' });
	}

	if (cfg.img && Array.isArray(o.arts) && o.arts.length) {
		const r = await preloadArts(o.arts, (d, t) => {
			report({ phase: 'img', done: d, total: t, label: '立绘' });
		}, token);
		imgs = r.ok;
		imgsTotal = r.total;
	}

	saveState({
		key: token.cancelled ? '' : String(o.key || ''),
		imgs,
		total: imgsTotal,
		at: Date.now(),
		audio,
		style
	});

	return { imgs, imgsTotal, audio, style, cancelled: !!token.cancelled };
}

export default {
	getConfig,
	setConfig,
	anyEnabled,
	getState,
	artsReadyFor,
	preloadArts,
	preloadAudio,
	preloadStyle,
	runPreload
};
