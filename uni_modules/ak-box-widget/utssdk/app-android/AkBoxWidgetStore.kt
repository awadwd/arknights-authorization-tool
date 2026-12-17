package uts.sdk.modules.akBoxWidget

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/** 干员：头像地址 + 名称 + 精一/一对状态 */
internal data class AkCharacter(
    val name: String,
    val url: String,
    /** single = 只有精一（没有一对）；pair = 精一+精二（有一对）；空 = 不显示徽标 */
    val state: String = ""
)

/**
 * 单盒信息。
 *
 * 列表模式只用 id / title / sub / badge；
 * 卡片模式额外用到 release / replicate / size / price 与 characters。
 */
internal data class AkWidgetItem(
    val id: String,
    val title: String,
    val sub: String,
    val badge: String,
    val release: String = "",
    val replicate: String = "",
    val price: String = "",
    val size: String = "",
    val characters: List<AkCharacter> = emptyList()
)

/** 小组件完整数据 */
internal data class AkWidgetData(
    val updated: Long,
    val total: Int,
    val header: String,
    val items: List<AkWidgetItem>,
    val fallbackAt: Long = 0L
) {
    companion object {
        fun empty(): AkWidgetData = AkWidgetData(0L, 0, "盒号列表", emptyList())
    }
}

/**
 * 小组件数据仓库。
 *
 * 数据流：App(JS) --syncKotlin--> SharedPreferences --读--> Provider/Factory 渲染
 *
 * 写入统一用 commit()（同步落盘）。若将来把 Provider 或 Service 配置到
 * 独立进程，也要用 commit() 才能保证立刻可见。
 *
 * 除了共享的一份 payload，这里还保存「每个小组件实例」的独立状态：
 * 当前翻到第几盒、当前是卡片还是列表。系统允许多个小组件实例并存，
 * 共用一份状态会互相踩，所以按 appWidgetId 分键存。
 */
internal object AkBoxWidgetStore {

    private const val PREFS = "ak_box_widget"
    private const val KEY_PAYLOAD = "payload"
    private const val KEY_FALLBACK_AT = "fallback_at"
    private const val KEY_INDEX = "index_"
    private const val KEY_MODE = "mode_"
    private const val KEY_CHAR_PAGE = "charpage_"

    const val MODE_CARD = "card"
    const val MODE_LIST = "list"
    /** 干员状态：只有精一 / 有一对（与 utils/boxWidget.js 的 state 字段对应） */
    const val CHAR_SINGLE = "single"
    const val CHAR_PAIR = "pair"

    /** 网络兜底的最小间隔，避免纯网络重复拉取整包 */
    const val FALLBACK_INTERVAL_MS = 24L * 60L * 60L * 1000L

    private fun prefs(ctx: Context): SharedPreferences =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun write(ctx: Context, json: String) {
        prefs(ctx).edit().putString(KEY_PAYLOAD, json).commit()
    }

    /**
     * 清空数据。
     * 刻意保留每个实例的翻页位置与展示模式 —— 清空数据不等于重置阅读进度。
     */
    fun clear(ctx: Context) {
        prefs(ctx).edit().remove(KEY_PAYLOAD).commit()
    }

    fun rawJson(ctx: Context): String? {
        val v = prefs(ctx).getString(KEY_PAYLOAD, null)
        return if (v.isNullOrEmpty()) null else v
    }

    fun markFallback(ctx: Context) {
        prefs(ctx).edit().putLong(KEY_FALLBACK_AT, System.currentTimeMillis()).commit()
    }

    fun lastFallback(ctx: Context): Long = prefs(ctx).getLong(KEY_FALLBACK_AT, 0L)

    fun shouldFallback(ctx: Context, hasData: Boolean): Boolean {
        if (hasData) return false
        // 无数据时立刻兜底一次；之后每 24h 才允许再试
        return System.currentTimeMillis() - lastFallback(ctx) > FALLBACK_INTERVAL_MS
    }

    // ---------------- 每个小组件实例的独立状态 ----------------

    fun getIndex(ctx: Context, widgetId: Int): Int =
        prefs(ctx).getInt(KEY_INDEX + widgetId, 0)

    /**
     * 切盒时把干员分组翻回第 1 组。
     * 否则「在 A 盒翻到第 2 组 → 切到 B 盒」会直接停在 B 盒的第 2 组，看起来像少了干员。
     */
    fun setIndex(ctx: Context, widgetId: Int, index: Int) {
        prefs(ctx).edit()
            .putInt(KEY_INDEX + widgetId, index)
            .remove(KEY_CHAR_PAGE + widgetId)
            .commit()
    }

    /**
     * 干员区分组（0 起）。
     * 只在「高度只有 2 行、第二行干员放不下」时才用得上：
     * 此时一屏只能显示 4 位，靠翻组把另外 4 位翻出来。
     */
    fun getCharPage(ctx: Context, widgetId: Int): Int =
        prefs(ctx).getInt(KEY_CHAR_PAGE + widgetId, 0)

    fun setCharPage(ctx: Context, widgetId: Int, page: Int) {
        prefs(ctx).edit().putInt(KEY_CHAR_PAGE + widgetId, page).commit()
    }

    fun getMode(ctx: Context, widgetId: Int): String =
        prefs(ctx).getString(KEY_MODE + widgetId, MODE_CARD) ?: MODE_CARD

    fun setMode(ctx: Context, widgetId: Int, mode: String) {
        prefs(ctx).edit().putString(KEY_MODE + widgetId, mode).commit()
    }

    /** 小组件被移除时清掉它的状态，避免 appWidgetId 被复用后位置错乱 */
    fun forget(ctx: Context, widgetId: Int) {
        prefs(ctx).edit()
            .remove(KEY_INDEX + widgetId)
            .remove(KEY_MODE + widgetId)
            .remove(KEY_CHAR_PAGE + widgetId)
            .commit()
    }

    // ---------------- 解析 ----------------

    /**
     * 解析 JS 推来的 JSON。
     * 所有字段都做容错，任何一个字段异常都不应导致整个小组件空白。
     */
    fun parse(json: String?): AkWidgetData {
        if (json.isNullOrEmpty()) return AkWidgetData.empty()
        val root = try {
            JSONObject(json)
        } catch (t: Throwable) {
            return AkWidgetData.empty()
        }

        val header = root.optString("header", "盒号列表")
        val total = root.optInt("total", 0)
        val updated = root.optLong("updated", 0L)

        val items = ArrayList<AkWidgetItem>()
        val arr: JSONArray? = root.optJSONArray("items")
        if (arr != null) {
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = o.optString("id", "")
                val title = o.optString("title", "")
                if (id.isEmpty() && title.isEmpty()) continue
                items.add(
                    AkWidgetItem(
                        id = id,
                        title = title,
                        sub = o.optString("sub", ""),
                        badge = o.optString("badge", ""),
                        release = o.optString("release", ""),
                        replicate = o.optString("replicate", ""),
                        price = o.optString("price", ""),
                        size = o.optString("size", ""),
                        characters = parseCharacters(o.optJSONArray("chars"))
                    )
                )
            }
        }
        return AkWidgetData(updated, total, header, items)
    }

    /** chars 既接受 [{name,url,state}] 也接受 ["名称"] 这种简化写法 */
    private fun parseCharacters(arr: JSONArray?): List<AkCharacter> {
        if (arr == null || arr.length() == 0) return emptyList()
        val out = ArrayList<AkCharacter>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i)
            val name: String
            val url: String
            var state = ""
            if (o != null) {
                name = o.optString("name", "")
                url = o.optString("url", "")
                state = o.optString("state", "")
            } else {
                name = arr.optString(i, "")
                url = ""
            }
            if (name.isEmpty() && url.isEmpty()) continue
            out.add(AkCharacter(name, url, state))
        }
        return out
    }
}
