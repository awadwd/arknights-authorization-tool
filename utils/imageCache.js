// 图片持久缓存
// 解决的问题：盒号图片、干员头像这类「不常变化」的图，每次进页面都重新走网络，
//             网络差时大面积白屏。
// 做法：首次加载后把图片写进小程序用户目录，之后直接读本地文件，不再联网。
//
// 缓存目录：${USER_DATA_PATH}/akimg/
// 索引：storage['imgCacheIndex'] → { [url]: { p: 本地路径, s: 字节, t: 最近使用时间戳, h: 命中次数 } }
// 策略：容量上限 60MB / 1200 条，超限按「命中次数升序 + 时间升序」淘汰（LRU 变体）
//
// ⚠️ 需在微信公众平台「downloadFile 合法域名」中加入图片域名，否则下载会失败。
//    当前使用：https://wsrv.nl、https://bbs.hycdn.cn
//    未配置时会自动降级为直接使用远程 URL，功能不受影响，只是没有缓存加速。

const CACHE_DIR = 'akimg';
const INDEX_KEY = 'imgCacheIndex';
const MAX_BYTES = 60 * 1024 * 1024;
const MAX_ENTRIES = 1200;
// 单张图超过这个大小就不缓存（避免超大图挤占配额）
const MAX_FILE_BYTES = 3 * 1024 * 1024;
// 并发下载数
const CONCURRENCY = 3;

// 域名拉黑（v2）
// ---------------------------------------------------------------------------
// 「downloadFile 合法域名」没配的图床，每次调用都在 18ms 内直接失败（errno 600002 /
// "url not in domain list"），请求根本没发出去。一屏几十个干员头像就是几十条失败记录，
// we分析 上「网络请求发起失败率」能刷到 97%，而用户看不出任何异常（图靠 <image> 直链照样显示）。
// 所以第一次被拒就记住这个域名，之后直接走远程直链，不再徒劳发包。
const BANNED_KEY = 'imgHostBanned';
let _bannedHosts = null;

const DOMAIN_BLOCKED_RE = /not in domain|domain list|600002|url not in/i;

function hostOf(url) {
  const m = String(url || '').match(/^https?:\/\/([^/?#]+)/i);
  return m ? m[1].toLowerCase() : '';
}

function bannedHosts() {
  if (_bannedHosts) return _bannedHosts;
  try {
    const raw = uni.getStorageSync(BANNED_KEY);
    _bannedHosts = raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    _bannedHosts = {};
  }
  return _bannedHosts;
}

// 拉黑不是永久的：7 天后自动放行一次，万一以后把域名加进了白名单还能自愈
const BAN_TTL = 7 * 24 * 60 * 60 * 1000;

export function isImageHostBanned(url) {
  const h = hostOf(url);
  if (!h) return false;
  const at = bannedHosts()[h];
  if (!at) return false;
  return Date.now() - at < BAN_TTL;
}

export function banImageHost(url) {
  const h = hostOf(url);
  if (!h) return;
  const map = bannedHosts();
  if (map[h]) return;
  map[h] = Date.now();
  try {
    uni.setStorageSync(BANNED_KEY, map);
  } catch (e) {
    /* 存不下就算了，下次启动重来 */
  }
  console.warn('[imageCache] 该域名无法用 downloadFile 缓存（不在合法域名/防盗链/404），后续直接走直链：' + h);
}

// ── 429 / 打不开的图床：整域冷却 ────────────────────────────────────────────
// We分析 2026-12-06：请求结果异常 1550 次、异常率 45%，全部是 429 Too Many Requests，
// 来源是 raw.gitcode.com 的盒图路径（同一个 URL 一次会话里被渲染几十次）。
// <image> 直链的请求拦不住，但可以「记仇」：同一个图床短时间内连续挂 3 张，
// 就判定它在限流，接下来 10 分钟里所有这个域的图直接给占位图，不再发请求。
// 冷却到期自动放行，不写死。
const COOL_KEY = 'imgHostCoolV2';     // { [host]: { until, n, at } }（v2：旧硬盘脏数据作废）
const COOL_WINDOW = 10 * 60 * 1000;   // 10 分钟窗口内计数
const COOL_HIT = 3;                   // 连续挂 3 张才判定整域不可用
const COOL_MS = 10 * 60 * 1000;       // 冷却时长

let _cool = null;

function coolMap() {
  if (_cool) return _cool;
  try {
    const raw = uni.getStorageSync(COOL_KEY);
    _cool = raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    _cool = {};
  }
  return _cool;
}

function saveCool() {
  try { uni.setStorageSync(COOL_KEY, coolMap()); } catch (e) {}
}

/** 这个图床现在是否处于冷却期 */
export function isImageHostCooling(url) {
  const h = hostOf(url);
  if (!h) return false;
  const rec = coolMap()[h];
  if (!rec) return false;
  if (Date.now() < (rec.until || 0)) return true;
  delete coolMap()[h];
  saveCool();
  return false;
}

/**
 * 记一次「这张图挂了」。同域 10 分钟内累计 3 次 → 整域冷却 10 分钟。
 * 单张坏图不会把整个域打死，只有成片失败才判定为限流。
 */
export function noteImageFailure(url) {
  const h = hostOf(url);
  if (!h) return;
  const map = coolMap();
  const now = Date.now();
  let rec = map[h];
  if (!rec || now - (rec.at || 0) > COOL_WINDOW) rec = { n: 0, at: now, until: 0 };
  rec.n = (rec.n || 0) + 1;
  rec.at = now;
  if (rec.n >= COOL_HIT) {
    rec.until = now + COOL_MS;
    rec.n = 0;
    console.warn('[imageCache] 该图床连续失败，冷却 10 分钟：' + h);
  }
  map[h] = rec;
  saveCool();
}

/** 作废某个图片地址的本地缓存（索引 + 本地文件），下次直接回退远程地址 */
export function forgetLocal(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const url = toDisplayUrl(rawUrl);
  const idx = readIndex();
  const hit = idx[url];
  if (!hit) return false;
  if (hit.p) {
    try {
      const fsm = getFsm();
      if (fsm && typeof fsm.unlink === 'function') fsm.unlink({ filePath: hit.p, fail: () => {} });
    } catch (e) {}
  }
  delete idx[url];
  saveIndex();
  return true;
}

/** <image> 加载失败时调用：先作废这张图的本地缓存（损坏文件不能一直挡着远程图），再记一次失败 */
export function reportImageError(url) {
  forgetLocal(url);
  noteImageFailure(url);
}

/** 主动给某个图床降温（例如 downloadFile 直接回了 429） */
export function coolImageHost(url, ms) {
  const h = hostOf(url);
  if (!h) return;
  const map = coolMap();
  map[h] = { n: 0, at: Date.now(), until: Date.now() + (ms || COOL_MS) };
  saveCool();
}

let _fsm = null;
let _dirReady = false;
let _index = null;
let _running = 0;
const _queue = [];

function getFsm() {
  if (_fsm) return _fsm;
  try {
    // #ifdef MP-WEIXIN
    _fsm = wx.getFileSystemManager();
    // #endif
  } catch (e) {
    _fsm = null;
  }
  return _fsm;
}

// 缓存根目录（仅微信小程序可用）
function getBaseDir() {
  try {
    // #ifdef MP-WEIXIN
    return wx.env.USER_DATA_PATH + '/' + CACHE_DIR;
    // #endif
  } catch (e) {}
  return '';
}

export function isSupported() {
  return !!(getFsm() && getBaseDir());
}

// FNV-1a → 16 进制，用于把 URL 变成短文件名
function hashUrl(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return ('00000000' + h.toString(16)).slice(-8);
}

// B 站图床（i0/i1/i2.hdslb.com）原图动辄几 MB（当前盒图平均 1.37MB、最大 19.4MB），
// 列表/详情展示只需要 800 宽：追加 @800w.jpg 让 CDN 缩成百 KB 级（实测 1MB → 193KB）。
// 已有 @ 后缀（如 @1182w_2324h.avif，部分机型解不了 avif）一律替换成 @800w.jpg。
// 大图预览 uni.previewImage 用原始 URL，不经过这里。
export function toDisplayUrl(url) {
  if (!url || typeof url !== 'string') return url || '';
  if (!/^https?:\/\/([a-z0-9-]+\.)*hdslb\.com\//i.test(url)) return url;
  const qIdx = url.search(/[?#]/);
  const base = qIdx >= 0 ? url.slice(0, qIdx) : url;
  const tail = qIdx >= 0 ? url.slice(qIdx) : '';
  const atIdx = base.lastIndexOf('@');
  const clean = atIdx > base.lastIndexOf('/') ? base.slice(0, atIdx) : base;
  if (!/\.(jpe?g|png|webp|gif)$/i.test(clean)) return url;
  return clean + '@800w.jpg' + tail;
}

function extOf(url) {
  const m = String(url).split('?')[0].match(/\.(png|jpe?g|webp|gif|bmp)$/i);
  return m ? '.' + m[1].toLowerCase() : '.img';
}

function readIndex() {
  if (_index) return _index;
  try {
    const raw = uni.getStorageSync(INDEX_KEY);
    _index = raw && typeof raw === 'object' ? raw : {};
  } catch (e) {
    _index = {};
  }
  return _index;
}

let _saveTimer = null;
function saveIndex() {
  // 合并写入，避免高频 setStorage
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = setTimeout(() => {
    try {
      uni.setStorageSync(INDEX_KEY, readIndex());
    } catch (e) {}
  }, 400);
}

function ensureDir() {
  return new Promise((resolve) => {
    if (_dirReady) return resolve(true);
    const fsm = getFsm();
    const dir = getBaseDir();
    if (!fsm || !dir) return resolve(false);
    fsm.mkdir({
      dirPath: dir,
      recursive: true,
      success: () => {
        _dirReady = true;
        resolve(true);
      },
      fail: () => {
        // 目录已存在也会走 fail，这里当作可用
        _dirReady = true;
        resolve(true);
      }
    });
  });
}

function exists(path) {
  return new Promise((resolve) => {
    const fsm = getFsm();
    if (!fsm || !path) return resolve(false);
    fsm.access({
      path,
      success: () => resolve(true),
      fail: () => resolve(false)
    });
  });
}

// 索引里记着 ≠ 文件还在：微信「清理缓存」/安卓系统清理只会删 USER_DATA_PATH 下的文件，
// storage 里的索引会原样留下。不校验就直接把本地路径交给 <image>，会出现整页头像
// 「加载失败」白块（iOS 缓存清理少所以看着正常）。这里同步 access 一次，失效就删索引回退远程 URL。
function localFileOk(path, expectSize) {
  const fsm = getFsm();
  if (!fsm || !path) return false;
  try {
    if (typeof fsm.statSync === 'function') {
      const st = fsm.statSync(path);
      const size = (st && st.size) || 0;
      // 0 字节 / 与索引记录大小不一致 = 写了一半或被系统清理截断，不能交给 <image>
      if (size <= 0) return false;
      if (expectSize && size !== expectSize) return false;
      return true;
    }
    if (typeof fsm.accessSync === 'function') {
      fsm.accessSync(path);
      return true;
    }
  } catch (e) {
    return false;
  }
  return true;
}

/**
 * 同步取本地缓存路径（命中即返回，未命中返回空串）
 * 命中时会累加使用次数，供淘汰策略参考
 */
export function getLocal(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  if (rawUrl.indexOf('http') !== 0 && rawUrl.indexOf('wxfile') !== 0) {
    // 已经是本地路径
    if (rawUrl.indexOf('/') === 0) return rawUrl;
  }
  const url = toDisplayUrl(rawUrl);
  const idx = readIndex();
  const hit = idx[url];
  if (!hit || !hit.p) return '';
  if (!localFileOk(hit.p, hit.s)) {
    // 文件已被清理：删掉失效索引，让调用方回退到远程地址并重新缓存
    delete idx[url];
    saveIndex();
    return '';
  }
  hit.h = (hit.h || 0) + 1;
  hit.t = Date.now();
  saveIndex();
  return hit.p;
}

/**
 * 解析：优先本地缓存，未命中返回远程 URL 并后台下载
 * @param {string} url 远程图片地址
 * @returns {string} 可直接用于 <image src> 的地址
 */
export function resolve(rawUrl) {
  if (!rawUrl) return '';
  const url = toDisplayUrl(rawUrl);
  const local = getLocal(url);
  if (local) return local;
  // 图床在冷却：只停掉后台 downloadFile 缓存，绝不能把 <image> 的 src 换成占位图。
  // 以前这里返回 empty-icon.png，冷却一触发整页盒图就全变成感叹号（点开大图走原始 URL 却正常）。
  if (!isImageHostCooling(url)) prefetch(url);
  return url;
}

/**
 * 批量解析（同步版）：返回 { [远程URL]: 可用地址 }
 */
export function resolveMap(urls) {
  const map = {};
  if (!Array.isArray(urls)) return map;
  urls.forEach((u) => {
    if (u && !map[u]) map[u] = resolve(u);
  });
  return map;
}

/**
 * 预取单张图到本地缓存
 * @returns {Promise<string>} 本地路径，失败返回空串
 */
export function prefetch(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return Promise.resolve('');
  const url = toDisplayUrl(rawUrl);
  if (url.indexOf('http') !== 0) return Promise.resolve('');
  if (!isSupported()) return Promise.resolve('');

  const idx = readIndex();
  if (idx[url] && idx[url].p) {
    if (localFileOk(idx[url].p, idx[url].s)) return Promise.resolve(idx[url].p);
    delete idx[url];
    saveIndex();
  }

  return new Promise((resolve) => {
    _queue.push({ url, resolve });
    _pump();
  });
}

function _pump() {
  while (_running < CONCURRENCY && _queue.length) {
    const job = _queue.shift();
    _running++;
    _download(job.url)
      .then((p) => job.resolve(p))
      .catch(() => job.resolve(''))
      .then(() => {
        _running--;
        _pump();
      });
  }
}

async function _download(url) {
  if (isImageHostBanned(url)) return '';
  if (isImageHostCooling(url)) return '';

  const ok = await ensureDir();
  if (!ok) return '';

  const localPath = `${getBaseDir()}/${hashUrl(url)}${extOf(url)}`;

  // 二次检查（并发下可能已被别的任务下载）
  if (await exists(localPath)) {
    const idx = readIndex();
    idx[url] = { p: localPath, s: (idx[url] && idx[url].s) || 0, t: Date.now(), h: (idx[url] && idx[url].h) || 0 };
    saveIndex();
    return localPath;
  }

  const tmp = await new Promise((resolve) => {
    uni.downloadFile({
      url,
      // 8 秒还没下完的图基本是图床在抽风，继续等只会拖长首屏
      timeout: 8000,
      success: (res) => {
        if (res.statusCode === 200) {
          resolve(res.tempFilePath);
          return;
        }
        // 429 是图床在限流：整域冷却，别接着一张张试
        if (res.statusCode === 429) {
          coolImageHost(url, COOL_MS);
        } else if (res.statusCode >= 500) {
          coolImageHost(url, 5 * 60 * 1000);
        } else {
          // 403（防盗链）/ 404 等：downloadFile 被拒不代表 <image> 直链加载不了，
          // 只停掉这个域名的后台缓存，别把整域打成冷却占位图（PC 端盒图变感叹号就是这么来的）
          banImageHost(url);
        }
        resolve('');
      },
      fail: (err) => {
        const msg = (err && (err.errMsg || err.errno)) || '';
        if (DOMAIN_BLOCKED_RE.test(String(msg))) {
          banImageHost(url);
        } else if (/timeout|timed out|time out/i.test(String(msg))) {
          // 8 秒超时属于网络抖动/大图慢，不是图床不可用：不计数、不冷却
        } else {
          noteImageFailure(url);
        }
        resolve('');
      }
    });
  });
  if (!tmp) return '';

  const fsm = getFsm();
  const size = await new Promise((resolve) => {
    fsm.stat({
      path: tmp,
      success: (s) => resolve((s.stats && s.stats.size) || 0),
      fail: () => resolve(0)
    });
  });
  // 过大不缓存
  if (size > MAX_FILE_BYTES) return '';

  try {
    await new Promise((resolve, reject) => {
      fsm.copyFile({ srcPath: tmp, destPath: localPath, success: resolve, fail: reject });
    });
  } catch (e) {
    return '';
  }

  const idx = readIndex();
  idx[url] = { p: localPath, s: size, t: Date.now(), h: 0 };
  saveIndex();
  sweep();
  return localPath;
}

/**
 * 批量预取（按需调用，建议只在关键页面首屏使用）
 */
export function prefetchAll(urls, onDone) {
  if (!Array.isArray(urls) || !urls.length) return Promise.resolve(0);
  const list = urls.filter((u) => u && typeof u === 'string' && u.indexOf('http') === 0);
  let done = 0;
  return Promise.all(
    list.map((u) =>
      prefetch(u).then((p) => {
        done++;
        if (p && typeof onDone === 'function') onDone(u, p, done, list.length);
        return p;
      })
    )
  ).then(() => done);
}

/**
 * 容量淘汰：超过上限时，优先删「命中次数少 + 最久未使用」的
 */
export function sweep() {
  if (!isSupported()) return 0;
  const idx = readIndex();
  const keys = Object.keys(idx);
  let total = 0;
  keys.forEach((k) => (total += idx[k].s || 0));

  if (total <= MAX_BYTES && keys.length <= MAX_ENTRIES) return 0;

  const sorted = keys.sort((a, b) => {
    const A = idx[a];
    const B = idx[b];
    if ((A.h || 0) !== (B.h || 0)) return (A.h || 0) - (B.h || 0);
    return (A.t || 0) - (B.t || 0);
  });

  const fsm = getFsm();
  let removed = 0;
  for (const k of sorted) {
    if (total <= MAX_BYTES * 0.8 && keys.length - removed <= MAX_ENTRIES * 0.8) break;
    const item = idx[k];
    try {
      fsm.unlink({ filePath: item.p, fail: () => {} });
    } catch (e) {}
    total -= item.s || 0;
    delete idx[k];
    removed++;
  }
  saveIndex();
  return removed;
}

/**
 * 缓存统计
 */
export function stats() {
  const idx = readIndex();
  const keys = Object.keys(idx);
  let bytes = 0;
  keys.forEach((k) => (bytes += idx[k].s || 0));
  return {
    count: keys.length,
    bytes,
    mb: (bytes / 1024 / 1024).toFixed(2),
    limitMB: (MAX_BYTES / 1024 / 1024).toFixed(0),
    supported: isSupported()
  };
}

/**
 * 清空缓存目录
 */
export function clear() {
  return new Promise((resolve) => {
    const fsm = getFsm();
    const dir = getBaseDir();
    const idx = readIndex();
    const paths = Object.keys(idx).map((k) => idx[k].p).filter(Boolean);
    let i = 0;
    const next = () => {
      if (i >= paths.length) {
        _index = {};
        try {
          uni.setStorageSync(INDEX_KEY, {});
        } catch (e) {}
        try {
          fsm.rmdir({ dirPath: dir, recursive: true, fail: () => {} });
        } catch (e) {}
        _dirReady = false;
        resolve(true);
        return;
      }
      const p = paths[i++];
      try {
        fsm.unlink({ filePath: p, success: next, fail: next });
      } catch (e) {
        next();
      }
    };
    next();
  });
}
