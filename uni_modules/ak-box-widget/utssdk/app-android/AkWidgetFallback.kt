package uts.sdk.modules.akBoxWidget

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean

/** 排序用的一行中间数据 */
private class AkRow(
    val id: String,
    val sortKey: String,
    val title: String,
    val sub: String,
    val release: String,
    val replicate: String,
    val price: String,
    val size: String,
    val chars: List<AkCharacter>
)

/**
 * 网络兜底。
 *
 * 场景：用户装完 App 就直接把小组件拖到桌面，还没打开过 App，
 * 此时本地没有任何数据。这里直连数据源拉一次整包（约 158KB），
 * 转换成小组件需要的精简结构后落盘。
 *
 * 严格节流：只在「本地无数据」且距上次尝试超过 24 小时时才发起，
 * 正常使用（App 每次启动都会推送数据）几乎不会走到这里。
 */
internal object AkWidgetFallback {

    private val URLS = arrayOf(
        "https://cdn.jsdelivr.net/gh/awadwd/ArknightsAuthorization_Series-mirror@main/Box_Id.json",
        "https://raw.gitcode.com/huangjinzhou1/ArknightsAuthorization_Series/raw/main/Box_Id.json"
    )

    private const val MAX_ITEMS = 200
    private const val NEW_BADGE_COUNT = 3
    private const val TIMEOUT_MS = 15000

    /** 抽卡卡池：每盒扫 character1..10（与页面 getBoxCharacters 一致，比盒号卡片的 9 多一位） */
    private const val GACHA_MAX_CHARS = 10
    /** 抽卡卡池的盒数安全上限，与 utils/boxWidget.js 的 GACHA_MAX_BOXES 保持一致 */
    private const val GACHA_MAX_BOXES = 400
    /** 这些盒型整盒没有精二，只有精一（与 JS 的 NO_PAIR_BOX_TYPES 一致） */
    private val NO_PAIR_BOX_TYPES = arrayOf("ambience", "special", "whitelist")

    private val running = AtomicBoolean(false)

    fun tryFetchAsync(ctx: Context, force: Boolean) {
        if (!force && !AkBoxWidgetStore.shouldFallback(ctx, false)) return
        if (!running.compareAndSet(false, true)) return

        AkBoxWidgetStore.markFallback(ctx)
        val app = ctx.applicationContext

        Thread({
            try {
                for (u in URLS) {
                    val body = httpGet(u) ?: continue
                    val payload = convert(body)
                    if (payload != null) {
                        AkBoxWidgetStore.write(app, payload)
                        break
                    }
                }
            } catch (t: Throwable) {
                // 兜底失败不影响已有数据
            } finally {
                running.set(false)
                try {
                    AkBoxWidgetProvider.refreshAll(app)
                } catch (t: Throwable) {
                }
                // 兜底同时写了 gacha 段，所以抽卡小组件也要跟着重绘
                try {
                    AkGachaWidgetProvider.refreshAll(app)
                } catch (t: Throwable) {
                }
            }
        }, "ak-widget-fallback").start()
    }

    private fun httpGet(url: String): String? {
        var c: HttpURLConnection? = null
        try {
            val u = URL(url).openConnection() as HttpURLConnection
            c = u
            u.connectTimeout = TIMEOUT_MS
            u.readTimeout = TIMEOUT_MS
            u.instanceFollowRedirects = true
            u.requestMethod = "GET"
            u.setRequestProperty("User-Agent", "ak-box-widget")
            // 刻意不设置 Accept-Encoding：交给 HttpURLConnection 透明解压 gzip
            if (u.responseCode != 200) return null
            val text = u.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            return if (text.length < 100) null else text
        } catch (t: Throwable) {
            return null
        } finally {
            try {
                c?.disconnect()
            } catch (t: Throwable) {
            }
        }
    }

    /** "2023/5/26" -> "2023/05/26"，同时满足展示与字符串排序 */
    private fun normDate(raw: String): String {
        val s = raw.trim()
        if (s.isEmpty()) return ""
        val parts = s.split("/")
        if (parts.size < 3) return s
        val y = parts[0].trim()
        val m = parts[1].trim().padStart(2, '0')
        val d = parts[2].trim().padStart(2, '0')
        return y + "/" + m + "/" + d
    }

    /** 把上游整包转换成小组件 payload 的 JSON 字符串 */
    private fun convert(body: String): String? {
        val arr = try {
            JSONArray(body)
        } catch (t: Throwable) {
            return null
        }
        if (arr.length() == 0) return null

        val rows = ArrayList<AkRow>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val id = o.optString("Box_id", "").trim()
            if (id.isEmpty()) continue

            val release = normDate(o.optString("release_date", ""))
            val replicate = normDate(o.optString("replicate_date_01", "")).ifEmpty {
                normDate(o.optString("replicate_date", ""))
            }
            val price = o.optString("retail_price", "").trim()
            val size = o.optString("size", "").trim()

            val subParts = ArrayList<String>()
            if (release.isNotEmpty()) subParts.add("首发 " + release)
            if (price.isNotEmpty()) subParts.add(price)

            rows.add(
                AkRow(
                    id = id,
                    sortKey = if (release.isEmpty()) "0000/00/00" else release,
                    title = "盒号 " + id,
                    sub = subParts.joinToString(" · "),
                    release = release,
                    replicate = replicate,
                    price = price,
                    size = size,
                    chars = charsOf(o)
                )
            )
        }
        if (rows.isEmpty()) return null

        rows.sortWith(Comparator { a, b -> b.sortKey.compareTo(a.sortKey) })

        val root = JSONObject()
        root.put("updated", System.currentTimeMillis())
        root.put("total", rows.size)
        root.put("header", "盒号列表")

        val ja = JSONArray()
        var n = 0
        for (r in rows) {
            if (n >= MAX_ITEMS) break
            val o = JSONObject()
            o.put("id", r.id)
            o.put("title", r.title)
            o.put("sub", r.sub)
            o.put("badge", if (n < NEW_BADGE_COUNT) "NEW" else "")
            o.put("release", r.release)
            o.put("replicate", r.replicate)
            o.put("price", r.price)
            o.put("size", r.size)
            o.put("chars", charsJson(r.chars))
            ja.put(o)
            n++
        }
        root.put("items", ja)
        // 抽卡小组件的完整卡池：盒型 / 市价 / 热度决定分类筛选与「￥25/抽」盈亏，
        // 这些字段上游都有，所以兜底也能把抽卡组件喂饱。
        root.put("gacha", gachaObj(arr))
        return root.toString()
    }

    /** character1..9 -> [{name,url}]；字段缺失或结构异常一律跳过 */
    private fun charsOf(o: JSONObject): List<AkCharacter> {
        val out = ArrayList<AkCharacter>(AkWidgetRender.MAX_CHAR)
        for (i in 1..9) {
            val c = o.optJSONObject("character" + i) ?: continue
            val name = c.optString("name", "").trim()
            val url = c.optString("imageUrl", "").trim()
            if (name.isEmpty() && url.isEmpty()) continue
            out.add(AkCharacter(name, url))
            if (out.size >= AkWidgetRender.MAX_CHAR) break
        }
        return out
    }

    /**
     * 与 utils/boxWidget.js 的 readGachaBoxes() 同口径的卡池段。
     *
     * 字段名压到最短（t 盒型 / c 干员 / n 名称 / u 头像 / e1 e2 市价 / h 热门 / s 只有精一），
     * 因为这一步会把全部盒号的所有干员都带上（约 1000+ 张牌），长名会让 payload 翻倍。
     * native 侧 AkGachaStore.savePoolFromPayload 按同样字段解析。
     */
    private fun gachaObj(arr: JSONArray): JSONObject {
        val boxes = JSONArray()
        var n = 0
        for (i in 0 until arr.length()) {
            if (n >= GACHA_MAX_BOXES) break
            val o = arr.optJSONObject(i) ?: continue
            val id = o.optString("Box_id", "").trim()
            if (id.isEmpty()) continue
            val type = o.optString("Box_type", "").trim().lowercase()
            val noPairBox = NO_PAIR_BOX_TYPES.contains(type)

            val chars = JSONArray()
            var m = 0
            for (k in 1..GACHA_MAX_CHARS) {
                val c = o.optJSONObject("character" + k) ?: continue
                val name = c.optString("name", "").trim()
                val url = c.optString("imageUrl", "").trim()
                if (name.isEmpty() && url.isEmpty()) continue

                var e1 = 0
                var e2 = 0
                val mp = c.optJSONObject("market_price")
                if (mp != null) {
                    e1 = mp.optInt("ELITE1", 0)
                    e2 = mp.optInt("ELITE2", 0)
                }
                val hot = truthy(c.opt("hotcharacter"))
                // s = 1 表示「这位干员只有精一」：整盒无精二，或干员自带 nolyELITE1
                val single = noPairBox || truthy(c.opt("nolyELITE1"))

                val e = JSONObject()
                e.put("n", name)
                e.put("u", url)
                e.put("e1", e1)
                e.put("e2", e2)
                e.put("h", if (hot) 1 else 0)
                e.put("s", if (single) 1 else 0)
                chars.put(e)
                m++
            }
            if (m == 0) continue

            val b = JSONObject()
            b.put("id", id)
            b.put("t", type)
            b.put("c", chars)
            boxes.put(b)
            n++
        }
        val g = JSONObject()
        g.put("updated", System.currentTimeMillis())
        g.put("boxes", boxes)
        return g
    }

    /** 上游既可能是布尔也可能是 "true" / "1"（与 JS isTrueFlag 对齐） */
    private fun truthy(v: Any?): Boolean {
        if (v == null) return false
        if (v is Boolean) return v
        val s = v.toString().trim()
        return s == "true" || s == "1"
    }

    private fun charsJson(chars: List<AkCharacter>): JSONArray {
        val ja = JSONArray()
        for (c in chars) {
            val o = JSONObject()
            o.put("name", c.name)
            o.put("url", c.url)
            ja.put(o)
        }
        return ja
    }
}
