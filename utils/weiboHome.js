// utils/weiboHome.js
//
// 服务端存档的微博主图 + 博文（GET /api/weibo/home）。
// 客户端策略：服务端优先 → 超时/报错/空数据 → 调用方回退既有直链链路（知晓云 / 微博直链）。
//
// 设计要点：
//   · 3.5s 硬超时：首页主图不能等太久，超时即视为不可用（不把异常率拖高）；
//   · 失败负缓存 2 分钟：避免每次 onShow 都再撞一次超时；
//   · 成功结果内存缓存 3 分钟，首页反复进出不重复发包。

import { SELF_HOSTED_BASE } from "./boxDataSync.js";

const ENDPOINT = SELF_HOSTED_BASE + "/api/weibo/home";
const TIMEOUT = 3500;
const OK_TTL = 3 * 60 * 1000;
const FAIL_TTL = 2 * 60 * 1000;

let _mem = null;     // { at, data }
let _failAt = 0;
let _inflight = null;

export function peekWeiboHome() {
  if (_mem && Date.now() - _mem.at < OK_TTL) return _mem.data;
  return null;
}

/**
 * @param {{force?:boolean, timeout?:number}} opts
 * @returns {Promise<null | {updatedAt:number, carousel:Array, posts:Array, profile:string}>}
 */
export function fetchWeiboHome(opts) {
  opts = opts || {};
  if (!opts.force) {
    const hit = peekWeiboHome();
    if (hit) return Promise.resolve(hit);
    if (Date.now() - _failAt < FAIL_TTL) return Promise.resolve(null);
  }
  if (_inflight) return _inflight;
  _inflight = new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      _inflight = null;
      resolve(v);
    };
    const timer = setTimeout(() => { finish(null); }, opts.timeout || TIMEOUT);
    try {
      uni.request({
        url: ENDPOINT,
        method: "GET",
        timeout: opts.timeout || TIMEOUT,
        success: (res) => {
          clearTimeout(timer);
          const d = res && res.data;
          let obj = d;
          if (typeof obj === "string") {
            try { obj = JSON.parse(obj); } catch (e) { obj = null; }
          }
          if (res && res.statusCode === 200 && obj && obj.ok && Array.isArray(obj.carousel) && obj.carousel.length) {
            const data = {
              updatedAt: Number(obj.updatedAt) || 0,
              profile: obj.profile || "https://weibo.com/u/6441489862",
              carousel: obj.carousel.filter((it) => it && it.imageUrl).map((it) => ({
                id: String(it.id || ""),
                imageUrl: String(it.imageUrl || ""),
                linkUrl: String(it.linkUrl || obj.profile || ""),
                title: String(it.title || ""),
              })),
              posts: Array.isArray(obj.posts) ? obj.posts : [],
            };
            _mem = { at: Date.now(), data };
            finish(data);
          } else {
            _failAt = Date.now();
            finish(null);
          }
        },
        fail: () => {
          clearTimeout(timer);
          _failAt = Date.now();
          finish(null);
        },
      });
    } catch (e) {
      clearTimeout(timer);
      _failAt = Date.now();
      finish(null);
    }
  });
  return _inflight;
}

/** 首页展示的「上新/置顶」博文：带【上新】或置顶的前几条 */
export function pickShowcasePosts(posts, limit) {
  const arr = Array.isArray(posts) ? posts : [];
  return arr
    .filter((p) => p && (p.isNew || p.isTop) && (p.text || (p.pics && p.pics.length)))
    .sort((a, b) => (Number(b.isTop ? 1 : 0) - Number(a.isTop ? 1 : 0)) || (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
    .slice(0, limit || 3);
}
