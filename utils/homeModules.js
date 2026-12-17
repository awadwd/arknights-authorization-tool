/**
 * 首页模块管理（设置 → 首页模块）
 *
 * 只管「首页展示哪些块、块排第几」，**不碰工具卡片的顺序**（那是 toolsConfig 的事）。
 * 移位用 CSS order 实现：给每个模块块一个 order 值，外层 home-flow 是 flex column，
 * 改 order 即时生效，不用重排模板结构。
 *
 * 模块 id 和首页里的块一一对应：
 *   notice 公告栏 / recent 近期消息 / banner 轮播图 / ends 终末地入口 / search 搜索栏 / status 数据状态栏
 * ends、search 在自定义导航栏里，order 决定左右。
 */

const K = 'homeModules';
// 近期消息的两种版式：并到 Banner 右侧（merged）/ 独立一条横卡（card）。
// 单独一个 key 存，避免和模块开关的 {show,order} 结构混在一起。
const K_RECENT_STYLE = 'homeRecentStyle';

/** 模块清单：顺序即设置页默认展示顺序；tools 不在这里（工具顺序不可调） */
export const HOME_MODULES = [
	{ id: 'notice', name: '公告栏', desc: '公告正文与滚动条', zone: 'body', order: 10 },
	{ id: 'recent', name: '近期消息', desc: '活动 · 上新/复刻倒计时', zone: 'body', order: 30 },
	{ id: 'banner', name: 'Banner 图', desc: '首页轮播图', zone: 'body', order: 20 },
	{ id: 'ends', name: '终末地入口', desc: '顶部左侧按钮', zone: 'nav', order: 40 },
	{ id: 'search', name: '搜索栏', desc: '顶部搜索入口', zone: 'nav', order: 50 },
	{ id: 'status', name: '数据状态栏', desc: '数据版本、更新与核对时间', zone: 'body', order: 80 }
];

/** 近期消息版式选项（设置页展示用） */
export const RECENT_STYLES = [
	{ value: 'merged', name: '并排', desc: '贴在 Banner 右侧留白处' },
	{ value: 'card', name: '横条', desc: '单独一条卡片，信息更大' }
];

/** 首页里不可调的固定 order：工具箱和更新按钮 */
export const FIXED_ORDER = { tools: 70, update: 75 };

function defaults() {
	const cfg = {};
	HOME_MODULES.forEach((m) => {
		cfg[m.id] = { show: true, order: m.order };
	});
	return cfg;
}

/** 读到坏数据也永远返回一份完整配置 */
export function normalize(raw) {
	const base = defaults();
	if (!raw || typeof raw !== 'object') return base;
	HOME_MODULES.forEach((m) => {
		const v = raw[m.id];
		if (!v || typeof v !== 'object') return;
		base[m.id] = {
			show: v.show !== false,
			order: Number.isFinite(Number(v.order)) ? Number(v.order) : m.order
		};
	});
	return base;
}

export function readConfig() {
	try {
		const raw = uni.getStorageSync(K);
		if (raw && typeof raw === 'object') return normalize(raw);
		if (typeof raw === 'string' && raw) return normalize(JSON.parse(raw));
	} catch (e) {}
	return defaults();
}

export function saveConfig(cfg) {
	try {
		uni.setStorageSync(K, normalize(cfg));
		return true;
	} catch (e) {
		return false;
	}
}

export function resetConfig() {
	try {
		uni.removeStorageSync(K);
	} catch (e) {}
	return defaults();
}

export function readRecentStyle() {
	try {
		const v = uni.getStorageSync(K_RECENT_STYLE);
		if (v === 'card' || v === 'merged') return v;
	} catch (e) {}
	return 'merged';
}

export function saveRecentStyle(v) {
	try {
		uni.setStorageSync(K_RECENT_STYLE, v === 'card' ? 'card' : 'merged');
		return true;
	} catch (e) {
		return false;
	}
}

export function isShown(cfg, id) {
	const c = cfg && cfg[id];
	return !c || c.show !== false;
}

export function orderOf(cfg, id) {
	const c = cfg && cfg[id];
	return c && Number.isFinite(Number(c.order)) ? Number(c.order) : 999;
}

/** 设置页「上移 / 下移」：只在该 zone 内交换 order，避免把导航栏模块排到正文里去。
 *  注意必须按「当前 order 排好序」的邻居来换，不能按 HOME_MODULES 的声明顺序：
 *  否则连点两次下移，第二次还是拿同一个邻居（已经换过一次了），看着就像按了没反应。 */
export function moveModule(cfg, id, dir) {
	const next = normalize(cfg);
	const self = HOME_MODULES.find((m) => m.id === id);
	if (!self) return next;
	const ids = HOME_MODULES.filter((m) => m.zone === self.zone)
		.sort((a, b) => next[a.id].order - next[b.id].order)
		.map((m) => m.id);
	const i = ids.indexOf(id);
	const j = i + dir;
	if (i < 0 || j < 0 || j >= ids.length) return next;
	const a = next[ids[i]].order;
	next[ids[i]].order = next[ids[j]].order;
	next[ids[j]].order = a;
	return next;
}

export default {
	HOME_MODULES, FIXED_ORDER, RECENT_STYLES,
	readConfig, saveConfig, resetConfig,
	readRecentStyle, saveRecentStyle,
	isShown, orderOf, moveModule, normalize
};
