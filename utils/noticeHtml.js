// utils/noticeHtml.js
//
// 公告富文本渲染：云端 notice / more_notice 存的是 HTML 片段
// （<p>、<strong>、<br>、<ol>/<li>、<a> 等），小程序端 <text> 只会原样显示标签。
// 这里统一转成 <rich-text> 可渲染的 HTML 字符串：
//   · 抖音端先做引流信息净化（链接 / 邮箱 / QQ群 / 微信号）
//   · 去掉脚本、内联事件、javascript: 链接等危险内容
//   · 纯文本公告（没有标签）自动转义并把换行转成 <br>
//   · 给常用标签补内联样式（rich-text 内部节点不继承页面 class 样式）

import { IS_DOUYIN } from "./platform.js";

const SAFE_TAGS = "p|div|br|strong|b|em|i|u|s|del|span|a|ol|ul|li|h[1-6]|blockquote|code|pre|img|hr|sub|sup|table|thead|tbody|tr|td|th|font";

function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** 抖音端合规净化：公告文本可能带外链 / QQ群 / 微信号等引流信息 */
export function sanitizeNoticeForDouyin(text) {
  const raw = String(text == null ? "" : text);
  if (!IS_DOUYIN) return raw;
  return raw
    .replace(/https?:\/\/[^\s，。；、）)】<"']+/gi, "")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "")
    .replace(/(反馈群|交流群|QQ群|qq群|Q群|群号|频道号|企鹅群)\s*[：:]?\s*[0-9A-Za-z]{5,}/g, "")
    .replace(/(微信|公众号|vx|VX|QQ|qq)\s*[：:]?\s*[A-Za-z0-9_-]{5,}/g, "")
    .replace(/(关注|添加|加入|搜索)\s*[「“"]?\s*(微信公众号|公众号|微信|QQ群|QQ频道|小红书|微博|抖音号)/g, "")
    .trim();
}

function stripUnsafe(html) {
  return String(html || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|form|input|textarea|select|button|meta|link)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|style|iframe|object|embed|form|input|textarea|select|button|meta|link)\b[^>]*\/?>/gi, "")
    // 只保留安全的标签：其余尖括号内容当纯文本转义掉
    .replace(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g, (m, slash, tag, attrs) => {
      const t = String(tag).toLowerCase();
      const ok = new RegExp("^(" + SAFE_TAGS + ")$", "i").test(t);
      if (!ok) return "";
      // 去掉事件属性 / javascript: / expression
      let a = String(attrs || "")
        .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
        .replace(/\sstyle\s*=\s*("[^"]*"|'[^']*')/gi, "")
        .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, "$1=$2#$2");
      return "<" + slash + t + a + ">";
    });
}

function deco(html) {
  const pStyle = ' style="margin:0 0 10px;line-height:1.7;font-size:28rpx;"';
  const liStyle = ' style="margin:0 0 6px;line-height:1.65;font-size:28rpx;"';
  return html
    .replace(/<p(\s|>)/gi, "<p" + pStyle + "$1")
    .replace(/<div(\s|>)/gi, "<div" + pStyle + "$1")
    .replace(/<li(\s|>)/gi, "<li" + liStyle + "$1")
    .replace(/<strong(\s|>)/gi, '<strong style="font-weight:700;">')
    .replace(/<b(\s|>)/gi, '<b style="font-weight:700;">')
    .replace(/<em(\s|>)/gi, "<em" + ' style="font-style:italic;">')
    .replace(/<i(\s|>)/gi, "<i" + ' style="font-style:italic;">')
    .replace(/<a(\s|>)/gi, '<a style="color:#409EFF;text-decoration:underline;word-break:break-all;"$1')
    .replace(/<img(\s[^>]*)?>/gi, (m) => {
      if (/max-width/i.test(m)) return m;
      return m.replace(/<img/i, '<img style="max-width:100%;height:auto;display:block;margin:6px 0;"');
    });
}

/**
 * 把云端公告转成 rich-text 用的 HTML。
 * @param {string} raw 原始 notice/more_notice 内容（可能是纯文本，也可能是 HTML）
 * @returns {string}
 */
export function buildNoticeHtml(raw) {
  let s = sanitizeNoticeForDouyin(raw);
  if (!s) return "";
  s = String(s).replace(/\\n/g, "\n").replace(/\r\n?/g, "\n").trim();
  const hasTag = new RegExp("<\\/?(?:" + SAFE_TAGS + ")(?:\\s|\\/|>)", "i").test(s);
  if (!hasTag) {
    // 纯文本：转义后换行变 <br>，首尾段落用 <p> 包起来方便统一行距
    const body = escapeHtml(s).replace(/\n+/g, "<br/>");
    return '<p style="margin:0;line-height:1.7;font-size:28rpx;">' + body + "</p>";
  }
  s = stripUnsafe(s);
  // 标签外的换行文本转 <br>
  s = s.replace(/\n/g, "<br/>");
  return deco(s);
}

/** 取公告的纯文本（用于滚动公告栏 / 摘要 / 空判断） */
export function noticePlainText(raw) {
  return String(raw == null ? "" : raw)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\n{2,}/g, "\n")
    .trim();
}

export default { buildNoticeHtml, noticePlainText, sanitizeNoticeForDouyin };
