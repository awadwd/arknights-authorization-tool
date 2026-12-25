// package_ArknightEnds/utils/endfieldData.js
//
// 终末地分包的数据源唯一入口（与主包 utils/dataSources.js + boxDataSync 的思路一致）：
//   · 数据仓库：awadwd/arknights-authorization-data-end（main）
//     （上游 GitCode huangjinzhou1/ArknightsAuthorization_Series_End 的手动/自动镜像）
//   · 所有历史代码里从知晓云 Version 表 / GitCode 拿到的 URL 一律经过 endUrlOf() 归一，
//     避免再出现「终末地页面去下主包数据」的问题。
//   · loadEndBoxes()：本地原始缓存 → jsDelivr → GitHub Raw，多源兜底 + 域名黑名单
//     + 10 分钟新鲜度，等价主包 boxLoader 的「少发包、失败不反复撞墙」策略。

export const END_DATA_REPO = "awadwd/arknights-authorization-data-end";
export const END_DATA_BRANCH = "main";

const GH_BASE = "https://raw.githubusercontent.com/" + END_DATA_REPO + "/refs/heads/" + END_DATA_BRANCH;
const JSD_BASE = "https://cdn.jsdelivr.net/gh/" + END_DATA_REPO + "@" + END_DATA_BRANCH;
const JSD_FASTLY = "https://fastly.jsdelivr.net/gh/" + END_DATA_REPO + "@" + END_DATA_BRANCH;

export const END_URLS = {
  box: [JSD_BASE + "/Box_Id.json", GH_BASE + "/Box_Id.json", JSD_FASTLY + "/Box_Id.json"],
  searchWord: [JSD_BASE + "/searchWord.json", GH_BASE + "/searchWord.json"],
  githubBox: GH_BASE + "/Box_Id.json",
  githubSearchWord: GH_BASE + "/searchWord.json"
};

export const END_BOX_URL = END_URLS.githubBox;

/** 按文件名把任意来源 URL 归一到终末地数据仓；识别不了的原样返回（人工自定义地址保留） */
export function endUrlOf(rawUrl, fallbackFile) {
  const u = String(rawUrl || "").trim();
  const fileMatch = u.match(/([A-Za-z0-9_\-]+\.json)(?:[?#].*)?$/);
  const file = fileMatch ? fileMatch[1] : fallbackFile || "";
  if (u && u.indexOf(END_DATA_REPO) !== -1) return u;
  if (file === "Box_Id.json") return END_URLS.githubBox;
  if (file === "searchWord.json") return END_URLS.githubSearchWord;
  if (!u) return "";
  // 只替换仓库段，保留用户其它定制
  return u
    .replace(/awadwd\/arknights-authorization-data(?!-end)/g, END_DATA_REPO)
    .replace(/huangjinzhou1\/ArknightsAuthorization_Series_End/g, END_DATA_REPO);
}

const CACHE_KEY = "aeBoxRawCacheV1";   // { at, data }
const BAN_KEY = "aeReqHostBanned";     // { host: ts }
const FRESH_MS = 10 * 60 * 1000;
const BAN_MS = 7 * 24 * 60 * 60 * 1000;
const BLOCKED_RE = /not in domain|domain list|600002|url not in/i;

function hostOf(u) {
  const m = String(u || "").match(/^https?:\/\/([^/?#]+)/i);
  return m ? m[1].toLowerCase() : "";
}
function bannedMap() {
  try { const v = uni.getStorageSync(BAN_KEY); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; }
}
function isBanned(u) {
  const h = hostOf(u); if (!h) return false;
  const at = bannedMap()[h];
  return !!at && Date.now() - at < BAN_MS;
}
function banHost(u) {
  const h = hostOf(u); if (!h) return;
  try { const m = bannedMap(); if (m[h]) return; m[h] = Date.now(); uni.setStorageSync(BAN_KEY, m); } catch (e) {}
}

export function peekEndBoxes() {
  try {
    const c = uni.getStorageSync(CACHE_KEY);
    const arr = c && Array.isArray(c.data) ? c.data : (Array.isArray(c) ? c : null);
    return arr && arr.length ? arr : null;
  } catch (e) { return null; }
}

export function adoptEndBoxes(data) {
  if (!Array.isArray(data) || !data.length) return;
  try { uni.setStorageSync(CACHE_KEY, { at: Date.now(), data }); } catch (e) {}
}

function reqJson(url, timeout) {
  return new Promise((resolve) => {
    uni.request({
      url, method: "GET", timeout: timeout || 12000, dataType: "text",
      success: (res) => {
        if (res.statusCode !== 200) { resolve(null); return; }
        let d = res.data;
        if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { resolve(null); return; } }
        resolve(Array.isArray(d) ? d : null);
      },
      fail: (err) => {
        const msg = String((err && (err.errMsg || err.errno)) || "");
        if (BLOCKED_RE.test(msg)) banHost(url);
        resolve(null);
      }
    });
  });
}

/** 只取本地缓存（新鲜期内），页面首帧不联网 */
export function peekFreshEndBoxes() {
  try {
    const c = uni.getStorageSync(CACHE_KEY);
    if (c && c.at && Array.isArray(c.data) && c.data.length && Date.now() - c.at < FRESH_MS) return c.data;
  } catch (e) {}
  return null;
}

/**
 * 拿终末地整包盒号数据
 * @param {{force?:boolean}} opts
 * @returns {Promise<null | {data:Array, source:string, fromCache:boolean}>}
 */
export async function loadEndBoxes(opts) {
  opts = opts || {};
  if (!opts.force) {
    const fresh = peekFreshEndBoxes();
    if (fresh) return { data: fresh, source: "本地缓存", fromCache: true };
  }
  for (let i = 0; i < END_URLS.box.length; i++) {
    const url = END_URLS.box[i];
    if (isBanned(url)) continue;
    const d = await reqJson(url, 15000);
    if (Array.isArray(d) && d.length) {
      adoptEndBoxes(d);
      return { data: d, source: i === 0 ? "jsDelivr" : "GitHub", fromCache: false };
    }
  }
  const stale = peekEndBoxes();
  return stale ? { data: stale, source: "本地旧缓存", fromCache: true } : null;
}

export default { END_DATA_REPO, END_DATA_BRANCH, END_URLS, END_BOX_URL, endUrlOf, loadEndBoxes, peekEndBoxes, adoptEndBoxes, peekFreshEndBoxes };
