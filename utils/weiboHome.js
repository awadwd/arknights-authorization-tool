// utils/weiboHome.js
//
// 服务端存档的微博主图 + 博文（GET /api/weibo/home）。
// 客户端策略：服务端优先 → 超时/报错/空数据 → 调用方回退既有直链链路（知晓云 / 微博直链）。
//
// 设计要点：
//   · 3.5s 硬超时：首页主图不能等太久，超时即视为不可用（不把异常率拖高）；
//   · 失败负缓存 2 分钟：避免每次 onShow 都再撞一次超时；
//   · 成功结果内存缓存 3 分钟，首页反复进出不重复发包；
//   · 轮播为空但博文有数据也视为成功（主图采集失效时，官博消息仍要能用）。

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
          if (res && res.statusCode === 200 && obj && obj.ok && Array.isArray(obj.carousel) && Array.isArray(obj.posts)) {
            const data = {
              updatedAt: Number(obj.updatedAt) || 0,
              profile: obj.profile || "https://weibo.com/u/6441489862",
              activities: normalizeActivities(obj.activities),
              carousel: obj.carousel.filter((it) => it && it.imageUrl).map((it) => ({
                id: String(it.id || ""),
                imageUrl: String(it.imageUrl || ""),
                linkUrl: String(it.linkUrl || obj.profile || ""),
                title: String(it.title || ""),
              })),
              posts: obj.posts.map((p) => {
                // 关联通行证：后台可配置多条 [{ box, category }]；老接口只有单个 passBox/passCategory
                let passLinks = (Array.isArray(p && p.passLinks) ? p.passLinks : [])
                  .map((it) => ({
                    box: String((it && it.box) || "").trim(),
                    category: String((it && it.category) || "").trim(),
                  }))
                  .filter((it) => it.box || it.category);
                if (!passLinks.length) {
                  const b = String((p && p.passBox) || "").trim();
                  const c = String((p && p.passCategory) || "").trim();
                  if (b || c) passLinks = [{ box: b, category: c }];
                }
                const firstLink = passLinks[0] || { box: "", category: "" };
                return {
                  mid: String((p && p.mid) || ""),
                  mblogid: String((p && p.mblogid) || ""),
                  text: String((p && p.text) || ""),
                  pics: Array.isArray(p && p.pics) ? p.pics.filter((u) => !!u) : [],
                  createdAt: Number(p && p.createdAt) || 0,
                  isTop: !!(p && p.isTop),
                  isNew: !!(p && p.isNew),
                  link: String((p && p.link) || ""),
                  targetTime: Number(p && p.targetTime) || 0,
                  targetLabel: String((p && p.targetLabel) || ""),
                  label: String((p && p.label) || ""),
                  passLinks,
                  passBox: firstLink.box,
                  passCategory: firstLink.category,
                  isHomeNotice: !!(p && p.isHomeNotice),
                  actStart: String((p && p.actStart) || ""),
                  actEnd: String((p && p.actEnd) || ""),
                  actLabel: String((p && p.actLabel) || ""),
                };
              }).filter((p) => p.mid && (p.text || p.pics.length)),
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
    .sort(comparePosts)
    .slice(0, limit || 3);
}

/** 列表排序：置顶优先；其次带未来时间点的；再按发布时间倒序 */
export function comparePosts(a, b) {
  const now = Date.now();
  const sa = (a && a.isTop ? 2 : 0) + (a && a.targetTime && a.targetTime > now ? 1 : 0);
  const sb = (b && b.isTop ? 2 : 0) + (b && b.targetTime && b.targetTime > now ? 1 : 0);
  if (sa !== sb) return sb - sa;
  return (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0);
}

/** 列表页用：全部博文按展示顺序排好 */
export function sortWeiboPosts(posts) {
  return (Array.isArray(posts) ? posts.slice() : []).sort(comparePosts);
}

export function findWeiboPost(posts, mid) {
  const id = String(mid || "");
  if (!id) return null;
  const arr = Array.isArray(posts) ? posts : [];
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    if (p && (String(p.mid) === id || (p.mblogid && String(p.mblogid) === id))) return p;
  }
  return null;
}

/** 从任意文本里取出 `YYYY-MM-DD HH:mm` 里的月/日 */
function monthDayOf(text) {
  const m = String(text || "").match(/(\d{1,2})\s*[月\-\/]\s*(\d{1,2})/);
  return m ? Number(m[1]) + "-" + Number(m[2]) : "";
}

function postMonthDay(p) {
  const t = Number(p && p.targetTime) || 0;
  if (t) {
    const d = new Date(t);
    return (d.getMonth() + 1) + "-" + d.getDate();
  }
  const m = String((p && p.targetLabel) || "").match(/^\d{4}-(\d{1,2})-(\d{1,2})/);
  return m ? Number(m[1]) + "-" + Number(m[2]) : "";
}

function extractTitleTokens(title) {
  const s = String(title || "");
  const out = [];
  const re = /[A-Za-z0-9]+(?:\.[0-9]+)*/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[0].length >= 2 && out.indexOf(m[0]) === -1) out.push(m[0]);
  }
  // 去掉通用词后的中文片段（>=2 字）
  s.split(/[\s\u3000·•,，。!！?？:：;；\/|()（）【】\[\]「」『』]+/).forEach((seg) => {
    const t = seg.replace(/上新|复刻|消息|活动|开启|预告|直播|前瞻/g, "");
    if (t.length >= 2 && out.indexOf(t) === -1) out.push(t);
  });
  return out;
}

/**
 * 给「近期消息」/「首页消息」匹配一条已采集的官博博文。
 * notice: { title, dateKey:'YYYY-MM-DD', url }
 * 匹配顺序：链接里的 mblogid → 时间点同日 → 标题关键词出现在正文里。
 */
export function matchPostForNotice(posts, notice) {
  const arr = Array.isArray(posts) ? posts : [];
  if (!arr.length || !notice) return null;
  const sorted = arr.slice().sort(comparePosts);

  // ⓪ 后台把某条博文设为首页近期消息时，直接按 mid 锁定
  if (notice.mid) {
    const byMid = sorted.find((p) => String(p.mid) === String(notice.mid) || (p.mblogid && String(p.mblogid) === String(notice.mid)));
    if (byMid) return byMid;
  }

  // ① 链接直接对应微博正文
  const url = String(notice.url || "");
  const mUrl = url.match(/weibo\.com\/(?:\d+\/|u\/\d+\/)?([A-Za-z0-9]+)\s*$/);
  if (mUrl && /weibo\.com/i.test(url)) {
    const code = mUrl[1];
    const hit = sorted.find((p) => p.mblogid && String(p.mblogid) === code);
    if (hit) return hit;
  }

  // ② 日期一致（事件当天 == 博文识别到的最晚时间点 / 正文里的日期）
  const mDate = String(notice.dateKey || "").match(/^\d{4}-(\d{1,2})-(\d{1,2})/);
  if (mDate) {
    const md = Number(mDate[1]) + "-" + Number(mDate[2]);
    const byDate = sorted.filter((p) => {
      if (postMonthDay(p) === md) return true;
      const d2 = monthDayOf(p.text);
      return d2 === md;
    });
    if (byDate.length) {
      const withTarget = byDate.find((p) => p.targetTime);
      return withTarget || byDate.find((p) => p.isNew) || byDate[0];
    }
  }

  // ③ 标题关键词（CP33 / 4.0 / 活动名）出现在正文
  const tokens = extractTitleTokens(notice.title);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.length < 2) continue;
    const hit = sorted.find((p) => (p.text || "").toLowerCase().indexOf(tok.toLowerCase()) !== -1);
    if (hit) return hit;
  }
  return null;
}

/** 发布时间：今天 HH:mm / 昨天 HH:mm / M月D日 HH:mm / YYYY年M月D日 */
export function formatWeiboTime(ts) {
  const n = Number(ts) || 0;
  if (!n) return "";
  const d = new Date(n);
  const now = new Date();
  const pad = (x) => (x < 10 ? "0" + x : "" + x);
  const hm = pad(d.getHours()) + ":" + pad(d.getMinutes());
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, now)) return "今天 " + hm;
  const yest = new Date(now.getTime() - 86400000);
  if (sameDay(d, yest)) return "昨天 " + hm;
  if (d.getFullYear() === now.getFullYear()) return (d.getMonth() + 1) + "月" + d.getDate() + "日 " + hm;
  return d.getFullYear() + "年" + (d.getMonth() + 1) + "月" + d.getDate() + "日 " + hm;
}

/** 目标时间点的倒计时文案：还有 3 天 / 还有 5 小时 / 已到点 / 已过去 2 天 */
export function countdownOf(targetTime, nowMs) {
  const t = Number(targetTime) || 0;
  if (!t) return "";
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const diff = t - now;
  const abs = Math.abs(diff);
  const DAY = 86400000, HOUR = 3600000, MIN = 60000;
  let text;
  if (abs >= DAY) text = Math.round(abs / DAY) + " 天";
  else if (abs >= HOUR) text = Math.round(abs / HOUR) + " 小时";
  else text = Math.max(1, Math.round(abs / MIN)) + " 分钟";
  if (diff > 0) return "还有 " + text;
  if (diff >= -60000) return "就是现在";
  return "已过去 " + text;
}

export default {
  fetchWeiboHome,
  peekWeiboHome,
  pickShowcasePosts,
  sortWeiboPosts,
  comparePosts,
  findWeiboPost,
  matchPostForNotice,
  formatWeiboTime,
  countdownOf,
};


// ---------------------------------------------------------------------------
// 活动时间段（首页信息栏上下滚动公告 / 日历 / 博文详情共用）
// 服务端 /api/app/home-notice、/api/weibo/home 都下发 activities 数组：
//   [{ id, source, title, desc, startDate:'YYYY-MM-DD', endDate, startLabel, endLabel,
//      status:'upcoming'|'ongoing'|'ended', mid, mblogid, link, url, pic }]
// 天数在客户端按本地自然日现算（跨天/挂后台回来不用等接口刷新）。
// ---------------------------------------------------------------------------
const ACT_DAY = 24 * 3600 * 1000;

export function normalizeActivities(list) {
  const arr = Array.isArray(list) ? list : [];
  const out = [];
  arr.forEach((it) => {
    if (!it || !it.startDate) return;
    const startDate = String(it.startDate).slice(0, 10);
    const endDate = String(it.endDate || it.startDate).slice(0, 10);
    out.push({
      id: String(it.id || startDate + "|" + endDate + "|" + String(it.title || "")),
      source: String(it.source || ""),
      title: String(it.title || "周边上新"),
      desc: String(it.desc || ""),
      startDate,
      endDate,
      startLabel: String(it.startLabel || ""),
      endLabel: String(it.endLabel || ""),
      mid: String(it.mid || ""),
      mblogid: String(it.mblogid || ""),
      link: String(it.link || ""),
      url: String(it.url || ""),
      pic: String(it.pic || ""),
      kind: String(it.kind || "activity"),
      top: !!it.top,
      isNew: !!it.isNew,
      badge: String(it.badge || ""),
      createdAt: Number(it.createdAt) || 0,
    });
  });
  return out;
}

function parseYmd(s) {
  const m = String(s || "").match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * 计算活动在 now 时刻的状态（与服务端 rangeState 同口径，按本地自然日）：
 *   status upcoming/ongoing/ended；daysToStart / daysSinceStart / daysToEnd / daysSinceEnd；
 *   visible：结束后超过 7 天不再进信息栏（博文保留）。
 */
export function activityStateOf(act, nowMs) {
  const s = parseYmd(act && act.startDate);
  if (!s) return null;
  const e = parseYmd(act && act.endDate) || s;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const DAY = ACT_DAY;
  const daysToStart = Math.round((s.getTime() - today.getTime()) / DAY);
  const daysSinceStart = Math.round((today.getTime() - s.getTime()) / DAY);
  const daysToEnd = Math.round((e.getTime() - today.getTime()) / DAY);
  const daysSinceEnd = Math.round((today.getTime() - e.getTime()) / DAY);
  let status = "ongoing";
  if (today.getTime() < s.getTime()) status = "upcoming";
  else if (today.getTime() > e.getTime()) status = "ended";
  return {
    status,
    startedToday: status === "ongoing" && daysSinceStart === 0,
    endsToday: status === "ongoing" && daysToEnd === 0,
    daysToStart,
    daysSinceStart,
    daysToEnd,
    daysSinceEnd,
    visible: status !== "ended" || daysSinceEnd <= 7,
  };
}

/** 活动状态 → 展示文案：还有 N 天开始 / 今天开始 / 已开始 N 天 / 距结束 N 天 / 今天结束 / 已结束 N 天 */
export function activityDeltaText(st) {
  if (!st) return "";
  if (st.status === "upcoming") return "还有 " + Math.max(0, st.daysToStart) + " 天开始";
  if (st.status === "ended") {
    if (st.daysSinceEnd <= 0) return "今天结束";
    return "已结束 " + st.daysSinceEnd + " 天";
  }
  const left = st.endsToday ? "今天结束" : "距结束 " + Math.max(0, st.daysToEnd) + " 天";
  if (st.startedToday) return st.endsToday ? "今天开始 · 今天结束" : "今天开始 · " + left;
  return "已开始 " + Math.max(1, st.daysSinceStart) + " 天 · " + left;
}

/** 活动日期展示：2026.12.25 - 2027.1.10 */
export function activityDateText(act) {
  const s = parseYmd(act && act.startDate);
  const e = parseYmd(act && act.endDate) || s;
  if (!s || !e) return "";
  const f = (d, withYear) => (withYear ? d.getFullYear() + "." : "") + (d.getMonth() + 1) + "." + d.getDate();
  const crossYear = s.getFullYear() !== e.getFullYear();
  return f(s, true) + " - " + f(e, crossYear);
}
