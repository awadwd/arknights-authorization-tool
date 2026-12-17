// AE（终末地）头像/图片域名兼容 + 压缩
// 经 wsrv.nl 代理时附带尺寸/格式参数，显著加快列表加载

// 小程序端必须关掉 wsrv 代理 —— 这是 2026-12-10 单日 266 次请求失败的唯一来源。
//
// We分析当日失败明细：`downloadFile  wsrv.nl  /  调用失败`（266 次，占全部失败的 75%），
// 错误码 600002「url域名不在安全域名列表」。原因很直接：downloadFile 只认后台白名单，
// 而 wsrv.nl 是第三方境外服务，不可能也不该被填进「downloadFile 合法域名」。
// 每张 bbs.hycdn.cn 的图都会先发一次注定失败的下载，18ms 就被本地拦掉，记一次失败。
//
// 关掉之后：
//   1) <image src> 直链原图 —— 小程序 image 组件不受域名白名单限制，照样能显示；
//   2) 如果 bbs.hycdn.cn 在 downloadFile 白名单里（imageCache 的注释是这么写的），
//      直链还能进 imageCache 落盘，省掉一次境外代理往返；
//   3) H5 / App 保留代理：那边没有白名单，wsrv 的 w/q/output=webp 缩放收益是真的。
let USE_PROXY = true;
// #ifdef MP-WEIXIN
USE_PROXY = false;
// #endif

const PROXY_PREFIX = 'https://wsrv.nl/?url=';

const PROXY_HOSTS = [
  'bbs.hycdn.cn',
  'hycdn.cn'
];

export function needsProxy(url) {
  if (!url || typeof url !== 'string') return false;
  return PROXY_HOSTS.some(host => url.includes(host));
}

/**
 * 把已经被代理过的 URL 还原成原图地址。
 *
 * 为什么需要：`normalizeBoxImageUrls` 的结果会被写进 storage / 本地数据缓存，
 * 老用户手里存的是 `https://wsrv.nl/?url=<原图>&w=160...`。小程序端关掉代理后，
 * 这些存量地址还是会被拿去 downloadFile，照样 600002。所以每次 normalize 之前
 * 先剥一层代理前缀，让存量数据自动"自愈"，不依赖用户清缓存。
 */
export function restoreProxiedUrl(url) {
  if (!url || typeof url !== 'string') return url;
  if (url.indexOf(PROXY_PREFIX) !== 0) return url;
  const rest = url.slice(PROXY_PREFIX.length);
  const amp = rest.indexOf('&');
  const target = amp === -1 ? rest : rest.slice(0, amp);
  try {
    return decodeURIComponent(target) || url;
  } catch (e) {
    return url;
  }
}

/**
 * @param {string} url
 * @param {{w?:number,h?:number,fit?:string,q?:number}} [opts] 代理缩放参数
 */
export function normalizeImageUrl(url, opts) {
  if (!url || typeof url !== 'string') return '';
  // 存量数据里可能已经带着 wsrv 前缀，先还原再决定要不要重新代理
  const bare = restoreProxiedUrl(url);
  if (!USE_PROXY) return bare;
  if (!needsProxy(bare)) return bare;
  if (bare.startsWith(PROXY_PREFIX)) return bare;
  let target = PROXY_PREFIX + encodeURIComponent(bare);
  if (opts) {
    if (opts.w) target += '&w=' + opts.w;
    if (opts.h) target += '&h=' + opts.h;
    if (opts.fit) target += '&fit=' + opts.fit;
    target += '&output=webp&q=' + (opts.q || 80);
  }
  return target;
}

// 干员头像：小图
export function normalizeAvatarUrl(url) {
  return normalizeImageUrl(url, { w: 160, h: 160, fit: 'cover', q: 75 });
}

// 盒官方图：中等宽度
export function normalizeBoxImageUrl(url) {
  return normalizeImageUrl(url, { w: 750, q: 80 });
}

// 批量规范化盒数据里的干员头像与盒图
export function normalizeBoxImageUrls(boxes) {
  if (!Array.isArray(boxes)) return boxes;
  return boxes.map(box => {
    if (!box || typeof box !== 'object') return box;
    let changed = false;
    const next = { ...box };
    for (let i = 1; i <= 12; i++) {
      const key = 'character' + i;
      const ch = next[key];
      if (ch && typeof ch === 'object' && ch.imageUrl) {
        const mapped = normalizeAvatarUrl(ch.imageUrl);
        if (mapped !== ch.imageUrl) {
          next[key] = { ...ch, imageUrl: mapped };
          changed = true;
        }
      }
    }
    if (next.Box_ImageUrl) {
      const mapped = normalizeBoxImageUrl(next.Box_ImageUrl);
      if (mapped !== next.Box_ImageUrl) {
        next.Box_ImageUrl = mapped;
        changed = true;
      }
    }
    return changed ? next : box;
  });
}
