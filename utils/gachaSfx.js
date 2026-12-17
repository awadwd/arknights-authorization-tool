// utils/gachaSfx.js
//
// 模拟抽卡的拆盒音效
// ---------------------------------------------------------------------------
// 音效是程序合成的（static/sfx/*.mp3，合计约 47KB），没有版权问题：
//   rip        撕开盒顶封条（拖动时随进度播放，带节流）
//   tear       封条撕断的瞬间
//   pick       从盒里拿起一包
//   pull       向上抽出通行证（whoosh）
//   reveal     翻面看卡（普通款）
//   reveal_big 翻面看卡（精二，更华丽）
//
// 播放器按名字做小池子：同一个音效连点两次不会互相掐断。
// 总开关存在 storage（gachaSfxEnabled），默认开。
// ---------------------------------------------------------------------------

const KEY = 'gachaSfxEnabled';

const FILES = {
	rip: '/static/sfx/rip.mp3',
	tear: '/static/sfx/tear.mp3',
	pick: '/static/sfx/pick.mp3',
	pull: '/static/sfx/pull.mp3',
	reveal: '/static/sfx/reveal.mp3',
	reveal_big: '/static/sfx/reveal_big.mp3'
};

// 各音效自己的音量（合成时峰值统一过，这里只做相对平衡）
const VOLUME = {
	rip: 0.5,
	tear: 0.72,
	pick: 0.45,
	pull: 0.62,
	reveal: 0.62,
	reveal_big: 0.78
};

// 同一个音效的最小间隔（毫秒）：拖动撕封条会连续触发，必须节流
const THROTTLE = {
	rip: 150,
	pick: 90,
	pull: 200,
	tear: 250,
	reveal: 200,
	reveal_big: 200
};

const POOL_MAX = 3;

const pool = {};
const lastAt = {};

export function isEnabled() {
	try {
		const v = uni.getStorageSync(KEY);
		if (v === '' || v === null || v === undefined) return true;
		return v === '1' || v === 1 || v === true || v === 'true';
	} catch (e) {
		return true;
	}
}

export function setEnabled(v) {
	try {
		uni.setStorageSync(KEY, v ? '1' : '0');
	} catch (e) {}
}

function makeCtx(name) {
	let a = null;
	try {
		a = uni.createInnerAudioContext();
		a.src = FILES[name];
		a.volume = VOLUME[name] == null ? 0.6 : VOLUME[name];
		// 播完或出错都要把标记放回去，否则池子会被占满
		a.onEnded(() => {
			a.__busy = false;
		});
		a.onError(() => {
			a.__busy = false;
		});
	} catch (e) {
		console.warn('[gachaSfx] 创建播放器失败:', name, e && e.message);
		return null;
	}
	return a;
}

function getCtx(name) {
	const arr = pool[name] || (pool[name] = []);
	for (let i = 0; i < arr.length; i++) {
		if (!arr[i].__busy) return arr[i];
	}
	if (arr.length < POOL_MAX) {
		const a = makeCtx(name);
		if (a) {
			arr.push(a);
			return a;
		}
	}
	return arr[0] || null; // 池子满员就抢第一个，宁可切断也不丢音效
}

/**
 * 播一个音效。不存在的名字直接忽略，绝不抛错影响手势。
 * @param {'rip'|'tear'|'pick'|'pull'|'reveal'|'reveal_big'} name
 */
export function play(name) {
	try {
		if (!FILES[name]) return;
		if (!isEnabled()) return;

		const now = Date.now();
		const gap = THROTTLE[name] || 80;
		if (lastAt[name] && now - lastAt[name] < gap) return;
		lastAt[name] = now;

		const a = getCtx(name);
		if (!a) return;
		a.__busy = true;
		try {
			a.stop();
		} catch (e) {}
		a.play();
	} catch (e) {
		console.warn('[gachaSfx] 播放失败:', name, e && e.message);
	}
}

/** 揭示音：精二用更华丽的那个 */
export function reveal(elite2) {
	play(elite2 ? 'reveal_big' : 'reveal');
}

/**
 * 预热：把 6 个音效的播放器提前建好，并静音触发一次播放/暂停让底层完成解码。
 * 不预热也能响，只是撕封条那一声会晚 50~150ms，正好卡在手势反馈上。
 * 串行创建 + 200ms 间隔：一口气建 6 个 InnerAudioContext 在低端安卓上会被拒。
 * @returns {number} 建起来的播放器数量
 */
export function warmup() {
	const names = Object.keys(FILES);
	let n = 0;
	names.forEach((name, i) => {
		setTimeout(() => {
			try {
				const a = getCtx(name);
				if (!a) return;
				n++;
				const vol = a.volume;
				const prevBusy = a.__busy;
				a.volume = 0;
				a.__busy = true;
				try { a.stop(); } catch (e) {}
				a.play();
				setTimeout(() => {
					try {
						a.pause();
						a.volume = vol;
						a.__busy = false;
					} catch (e) {}
				}, 120);
			} catch (e) {
				/* 预热失败不影响正常播放 */
			}
		}, i * 200);
	});
	return names.length;
}

/** 页面销毁时释放，避免后台留一堆播放器 */
export function dispose() {
	Object.keys(pool).forEach((k) => {
		(pool[k] || []).forEach((a) => {
			try {
				a.stop();
				a.destroy();
			} catch (e) {}
		});
		pool[k] = [];
	});
}

export default { play, reveal, isEnabled, setEnabled, dispose, warmup };
