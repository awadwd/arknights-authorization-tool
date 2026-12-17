package uts.sdk.modules.akBoxWidget

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * 抽卡池里的一张牌 = 某盒里的一位干员 × 一个精炼等级。
 *
 * 与 App 的抽卡逻辑逐字对齐（pages/gacha_simulated/gacha_simulated.vue）：
 *   - 一盒里某位干员要么只占 1 个位置（只有精一），要么占 2 个位置（精一 + 精二）
 *   - price 取 market_price.ELITE1 / ELITE2，缺省 0；**0 = 无市价 = 免费抽**
 *   - hot = hotcharacter，用于欧非度统计
 */
internal data class AkGachaCard(
    val name: String,
    val url: String,
    /** 1 = 精一，2 = 精二 */
    val elite: Int,
    val boxId: String = "",
    val boxType: String = "",
    /** 市价（元）；0 = 无市价（免费） */
    val price: Int = 0,
    val hot: Boolean = false
)

/** 一个盒号及其全部可抽卡（已展开精一/精二） */
internal data class AkGachaBox(
    val id: String,
    val type: String,
    val cards: List<AkGachaCard>
)

/** 盈亏快照（与页面的 gacha_pnl_daily / gacha_pnl_total 对应） */
internal data class AkGachaPnl(
    /** 日重置基准日 yyyy-MM-dd */
    val date: String,
    /** 今日剩余资金，跨天重置为 1000 */
    val balance: Int,
    /** 今日累计盈亏 */
    val today: Int,
    /** 今日抽数（仅计付费抽） */
    val count: Int,
    /** 累计投入 / 回款 / 付费抽数（不随天重置） */
    val totalCost: Int,
    val totalGain: Int,
    val totalCount: Int
)

/** 单盒抽卡进度：抽牌的**顺序**（在 box.cards 里的下标）+ 已抽到第几张 */
internal data class AkGachaProgress(val order: List<Int>, val index: Int)

/**
 * 抽卡小组件的数据仓库（独立 SharedPreferences 文件 `ak_gacha_widget`）。
 *
 * 数据流：
 *   App(JS) --syncKotlin--> [gacha] 段 --savePoolFromPayload--> 本地卡池
 *   点按钮 -> 本地抽卡（写进度/结果/盈亏 + 追加回写日志）-> 重绘
 *   App(JS) --drainJournal--> 把日志合并进页面的 history / PnL / 进度
 *
 * 卡池**全量**来自 JS（含 boxType / 市价 / 热度）——因为要照搬页面的
 * 分类筛选、混池过滤与「￥25/抽、无市价免费」盈亏规则，光靠盒号 payload 派生不出这些。
 * 网络兜底（AkWidgetFallback，即 App 从未打开过就把组件拖到桌面）会直接从
 * 上游整包按同一口径生成同样的 gacha 段，所以两条来源的卡池结构完全一致。
 */
internal object AkGachaStore {

    private const val PREFS = "ak_gacha_widget"

    private const val KEY_POOL = "gacha_pool"
    private const val KEY_POOL_SIG = "gacha_sig"
    private const val KEY_RESULT = "result_"
    private const val KEY_MODE = "mode_"
    private const val KEY_BOX_INDEX = "boxidx_"

    private const val KEY_JOURNAL = "journal"
    private const val KEY_JOURNAL_ID = "journal_id"

    private const val KEY_PNL_DATE = "pnl_date"
    private const val KEY_PNL_BALANCE = "pnl_balance"
    private const val KEY_PNL_TODAY = "pnl_today"
    private const val KEY_PNL_COUNT = "pnl_count"
    private const val KEY_PNL_TCOST = "pnl_tcost"
    private const val KEY_PNL_TGAIN = "pnl_tgain"
    private const val KEY_PNL_TCOUNT = "pnl_tcount"

    /** 默认日资金，与页面 pnlBalance 初值一致 */
    const val DAILY_BALANCE = 1000
    /** 每抽成本，仅当卡有市价时收取 */
    const val DRAW_COST = 25

    const val MODE_BOX = "box"
    const val MODE_MIX = "mix"

    private const val PROGRESS_PREFIX = "progress_"

    private fun prefs(ctx: Context): SharedPreferences =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    // ---------------- 卡池 ----------------

    /**
     * 从 JS 推来的整包 payload 里取出 [gacha] 段并落盘。
     * @return 是否成功写入（false = 没有 gacha 段或解析失败，保留旧卡池）
     */
    fun savePoolFromPayload(ctx: Context, payloadJson: String): Boolean {
        val root = try {
            JSONObject(payloadJson)
        } catch (t: Throwable) {
            return false
        }
        val gacha = root.optJSONObject("gacha") ?: return false
        val arr = gacha.optJSONArray("boxes") ?: return false

        val boxes = ArrayList<AkGachaBox>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val id = o.optString("id", "")
            if (id.isEmpty()) continue
            val type = o.optString("t", "").lowercase()
            val chars = o.optJSONArray("c") ?: continue
            val cards = ArrayList<AkGachaCard>(chars.length() * 2)
            for (k in 0 until chars.length()) {
                val c = chars.optJSONObject(k) ?: continue
                val name = c.optString("n", "")
                val url = c.optString("u", "")
                // 精二头像：JS 侧已按 PRTS 规则算好，没有精二的干员为空
                val url2 = c.optString("u2", "")
                if (name.isEmpty() && url.isEmpty()) continue
                val e1 = c.optInt("e1", 0)
                val e2 = c.optInt("e2", 0)
                val hot = c.optInt("h", 0) == 1
                // s = 1 表示「只有精一」（干员自带 nolyELITE1 或整盒无精二）
                if (c.optInt("s", 0) == 1) {
                    cards.add(AkGachaCard(name, url, 1, id, type, e1, hot))
                } else {
                    cards.add(AkGachaCard(name, url, 1, id, type, e1, hot))
                    // 精二卡优先用精二头像，缺失时回退精一
                    val e2Url = if (url2.isEmpty()) url else url2
                    cards.add(AkGachaCard(name, e2Url, 2, id, type, e2, hot))
                }
            }
            if (cards.isEmpty()) continue
            boxes.add(AkGachaBox(id, type, cards))
        }
        if (boxes.isEmpty()) return false

        // 顺序敏感：盒号顺序决定「上一盒 / 下一盒」的翻页次序
        val json = encodeBoxes(boxes)
        prefs(ctx).edit()
            .putString(KEY_POOL, json)
            .putString(KEY_POOL_SIG, boxes.size.toString() + "|" + json.length)
            .commit()
        return true
    }

    /** 是否已经拿到完整卡池（没有则说明 App 还没同步过） */
    fun hasPool(ctx: Context): Boolean = !boxes(ctx).isEmpty()

    /**
     * 全量盒号。解析带内存缓存（按签名），避免每次重绘都反序列化上千张牌。
     */
    private var cacheSig: String = ""
    private var cacheBoxes: List<AkGachaBox> = emptyList()

    fun boxes(ctx: Context): List<AkGachaBox> {
        val p = prefs(ctx)
        val sig = p.getString(KEY_POOL_SIG, "") ?: ""
        if (sig.isNotEmpty() && sig == cacheSig && cacheBoxes.isNotEmpty()) return cacheBoxes
        val json = p.getString(KEY_POOL, null) ?: return emptyList()
        val parsed = decodeBoxes(json)
        cacheSig = sig
        cacheBoxes = parsed
        return parsed
    }

    /** 按下标取盒（会做取模，永不为空指针） */
    fun boxAt(ctx: Context, index: Int): AkGachaBox? {
        val list = boxes(ctx)
        if (list.isEmpty()) return null
        val i = ((index % list.size) + list.size) % list.size
        return list[i]
    }

    fun indexOfBox(ctx: Context, boxId: String): Int {
        if (boxId.isEmpty()) return -1
        val list = boxes(ctx)
        for (i in list.indices) if (list[i].id == boxId) return i
        return -1
    }

    /** 混池 = 全部盒号的卡（页面默认不过滤，与「超级大混池」一致） */
    fun mixPool(ctx: Context): List<AkGachaCard> {
        val list = boxes(ctx)
        if (list.isEmpty()) return emptyList()
        val out = ArrayList<AkGachaCard>(list.size * 8)
        for (b in list) out.addAll(b.cards)
        return out
    }

    /** 混池张数。只求和、不展开，给头部文案用（避免为了显示数字构建上千条对象） */
    fun mixSize(ctx: Context): Int {
        var n = 0
        for (b in boxes(ctx)) n += b.cards.size
        return n
    }

    /** 有放回随机取 n 张 */
    fun draw(pool: List<AkGachaCard>, n: Int): List<AkGachaCard> {
        if (pool.isEmpty() || n <= 0) return emptyList()
        val rnd = java.util.Random()
        val size = pool.size
        val out = ArrayList<AkGachaCard>(n)
        for (i in 0 until n) out.add(pool[rnd.nextInt(size)])
        return out
    }

    // ---------------- 单盒进度（无放回，顺序抽取） ----------------

    /**
     * 取某盒的抽卡进度；不存在则生成一份**洗好的顺序**并落盘。
     * 与页面的 `gacha_progress_<boxId>` 语义一致：池子固定 + 下标推进，
     * 抽完即自动开新盒。
     */
    fun progress(ctx: Context, boxId: String, cardCount: Int): AkGachaProgress {
        val key = PROGRESS_PREFIX + boxId
        val json = prefs(ctx).getString(key, null)
        if (!json.isNullOrEmpty()) {
            val p = decodeProgress(json)
            // 数据更新后盒内张数可能变化，数量不符就重开一盒，避免下标越界
            if (p != null && p.order.size == cardCount) return p
        }
        // 首次生成 ≈ 页面的「开盒即洗牌」：抽屉顺序随机，随后按下标推进（无放回）
        val fresh = AkGachaProgress(shuffledOrder(cardCount), 0)
        saveProgress(ctx, boxId, fresh)
        return fresh
    }

    fun saveProgress(ctx: Context, boxId: String, p: AkGachaProgress) {
        prefs(ctx).edit().putString(PROGRESS_PREFIX + boxId, encodeProgress(p)).commit()
    }

    /** 开新盒：重新洗牌并从头开始（对应页面的「开新盒」/ 抽完自动开新盒） */
    fun resetBox(ctx: Context, boxId: String, cardCount: Int): AkGachaProgress {
        val fresh = AkGachaProgress(shuffledOrder(cardCount), 0)
        saveProgress(ctx, boxId, fresh)
        return fresh
    }

    private fun shuffledOrder(n: Int): List<Int> {
        val l = ArrayList<Int>(n)
        for (i in 0 until n) l.add(i)
        val rnd = java.util.Random()
        for (i in n - 1 downTo 1) {
            val j = rnd.nextInt(i + 1)
            val t = l[i]
            l[i] = l[j]
            l[j] = t
        }
        return l
    }

    // ---------------- 每个实例的展示状态 ----------------

    fun mode(ctx: Context, widgetId: Int): String =
        prefs(ctx).getString(KEY_MODE + widgetId, MODE_BOX) ?: MODE_BOX

    fun setMode(ctx: Context, widgetId: Int, mode: String) {
        prefs(ctx).edit().putString(KEY_MODE + widgetId, mode).commit()
    }

    fun boxIndex(ctx: Context, widgetId: Int): Int =
        prefs(ctx).getInt(KEY_BOX_INDEX + widgetId, 0)

    fun setBoxIndex(ctx: Context, widgetId: Int, index: Int) {
        prefs(ctx).edit().putInt(KEY_BOX_INDEX + widgetId, index).commit()
    }

    fun getResult(ctx: Context, widgetId: Int): List<AkGachaCard> =
        decodeCards(prefs(ctx).getString(KEY_RESULT + widgetId, null))

    fun setResult(ctx: Context, widgetId: Int, cards: List<AkGachaCard>) {
        prefs(ctx).edit().putString(KEY_RESULT + widgetId, encodeCards(cards)).commit()
    }

    fun clearResult(ctx: Context, widgetId: Int) {
        prefs(ctx).edit().remove(KEY_RESULT + widgetId).commit()
    }

    /** 小组件被移除时清状态，避免 appWidgetId 复用后结果错乱 */
    fun forget(ctx: Context, widgetId: Int) {
        prefs(ctx).edit()
            .remove(KEY_RESULT + widgetId)
            .remove(KEY_MODE + widgetId)
            .remove(KEY_BOX_INDEX + widgetId)
            .commit()
    }

    // ---------------- 盈亏 ----------------

    private fun today(): String {
        return try {
            val f = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.getDefault())
            f.format(java.util.Date())
        } catch (t: Throwable) {
            ""
        }
    }

    /**
     * 读盈亏。跨天自动重置「今日」部分（余额回到 1000），累计部分保留 ——
     * 与页面 loadPnl() 的行为一致。
     */
    fun pnl(ctx: Context): AkGachaPnl {
        val p = prefs(ctx)
        val d = today()
        val stored = p.getString(KEY_PNL_DATE, "") ?: ""
        if (stored != d) {
            val reset = AkGachaPnl(
                date = d,
                balance = DAILY_BALANCE,
                today = 0,
                count = 0,
                totalCost = p.getInt(KEY_PNL_TCOST, 0),
                totalGain = p.getInt(KEY_PNL_TGAIN, 0),
                totalCount = p.getInt(KEY_PNL_TCOUNT, 0)
            )
            savePnl(ctx, reset)
            return reset
        }
        return AkGachaPnl(
            date = d,
            balance = p.getInt(KEY_PNL_BALANCE, DAILY_BALANCE),
            today = p.getInt(KEY_PNL_TODAY, 0),
            count = p.getInt(KEY_PNL_COUNT, 0),
            totalCost = p.getInt(KEY_PNL_TCOST, 0),
            totalGain = p.getInt(KEY_PNL_TGAIN, 0),
            totalCount = p.getInt(KEY_PNL_TCOUNT, 0)
        )
    }

    fun savePnl(ctx: Context, v: AkGachaPnl) {
        prefs(ctx).edit()
            .putString(KEY_PNL_DATE, v.date)
            .putInt(KEY_PNL_BALANCE, v.balance)
            .putInt(KEY_PNL_TODAY, v.today)
            .putInt(KEY_PNL_COUNT, v.count)
            .putInt(KEY_PNL_TCOST, v.totalCost)
            .putInt(KEY_PNL_TGAIN, v.totalGain)
            .putInt(KEY_PNL_TCOUNT, v.totalCount)
            .commit()
    }

    /**
     * 结算一次抽卡（单张或十连合并）。
     * 规则与页面一致：有市价才扣 ￥25，回款 = 市价，无市价免费。
     */
    fun applyDraw(ctx: Context, cost: Int, gain: Int, charged: Int): AkGachaPnl {
        val cur = pnl(ctx)
        val next = cur.copy(
            balance = cur.balance + gain - cost,
            today = cur.today + gain - cost,
            count = cur.count + charged,
            totalCost = cur.totalCost + cost,
            totalGain = cur.totalGain + gain,
            totalCount = cur.totalCount + charged
        )
        savePnl(ctx, next)
        return next
    }

    /**
     * 用 App 页面推来的官方盈亏覆盖本地镜像。
     * 「完全打通」下页面是权威来源；小组件只做乐观本地累计，
     * 下次同步会用页面的真值覆盖，从而收敛。
     */
    fun setPnlSnapshot(
        ctx: Context,
        balance: Int,
        today: Int,
        count: Int,
        tCost: Int,
        tGain: Int,
        tCnt: Int
    ) {
        savePnl(
            ctx,
            AkGachaPnl(
                date = today(),
                balance = balance,
                today = today,
                count = count,
                totalCost = tCost,
                totalGain = tGain,
                totalCount = tCnt
            )
        )
    }

    // ---------------- 回写日志（小组件抽卡 -> App 页面） ----------------

    /**
     * 追加一条抽卡记录，等 App 下次启动 / 进入抽卡页时由 JS 取走并合并。
     * 只追加、不重排；JS 合并后按 id 截断（幂等，不会重复计入）。
     */
    fun appendJournal(
        ctx: Context,
        kind: String,
        boxId: String,
        boxType: String,
        index: Int,
        drawn: List<AkGachaCard>,
        poolOrder: List<Int>?,
        cost: Int,
        gain: Int,
        charged: Int
    ) {
        val p = prefs(ctx)
        val id = p.getLong(KEY_JOURNAL_ID, 0L) + 1
        val entry = JSONObject()
        entry.put("id", id)
        entry.put("ts", System.currentTimeMillis())
        entry.put("k", kind)
        entry.put("b", boxId)
        entry.put("bt", boxType)
        entry.put("i", index)
        entry.put("dc", encodeCards(drawn))
        // poolOrder 是**本盒**的抽取顺序（box.cards 的下标序列，最多 20 个整数），
        // 不是全局卡池；每次抽卡都带上，这样 JS 无论从哪一条日志开始合并都能
        // 还原出与原生一致的池序，不会把页面的进度覆盖错。
        if (poolOrder != null) {
            val o = JSONArray()
            for (v in poolOrder) o.put(v)
            entry.put("o", o)
        }
        entry.put("cost", cost)
        entry.put("gain", gain)
        entry.put("cnt", charged)

        val cur = p.getString(KEY_JOURNAL, null)
        val arr = try {
            if (cur.isNullOrEmpty()) JSONArray() else JSONArray(cur)
        } catch (t: Throwable) {
            JSONArray()
        }
        arr.put(entry)
        p.edit()
            .putString(KEY_JOURNAL, arr.toString())
            .putLong(KEY_JOURNAL_ID, id)
            .commit()
    }

    fun journal(ctx: Context): String? = prefs(ctx).getString(KEY_JOURNAL, null)

    /** JS 合并完成后调用：清掉日志（下次 id 继续递增，不复用） */
    fun clearJournal(ctx: Context) {
        prefs(ctx).edit().remove(KEY_JOURNAL).commit()
    }

    // ---------------- 编码 ----------------

    /**
     * 卡片紧凑编码：[["名称","头像地址",精炼,盒号,盒型,市价,热门], ...]
     * 用数组而不是对象 —— 全量池子上千张牌，能省下约 40% 字符量。
     */
    fun encodeCards(cards: List<AkGachaCard>): String {
        val arr = JSONArray()
        for (c in cards) {
            val a = JSONArray()
            a.put(c.name)
            a.put(c.url)
            a.put(c.elite)
            a.put(c.boxId)
            a.put(c.boxType)
            a.put(c.price)
            a.put(if (c.hot) 1 else 0)
            arr.put(a)
        }
        return arr.toString()
    }

    private fun decodeCards(json: String?): List<AkGachaCard> {
        if (json.isNullOrEmpty()) return emptyList()
        val arr = try {
            JSONArray(json)
        } catch (t: Throwable) {
            return emptyList()
        }
        val out = ArrayList<AkGachaCard>(arr.length())
        for (i in 0 until arr.length()) {
            val a = arr.optJSONArray(i) ?: continue
            val name = a.optString(0, "")
            val url = a.optString(1, "")
            if (name.isEmpty() && url.isEmpty()) continue
            out.add(
                AkGachaCard(
                    name = name,
                    url = url,
                    elite = a.optInt(2, 1),
                    boxId = a.optString(3, ""),
                    boxType = a.optString(4, ""),
                    price = a.optInt(5, 0),
                    hot = a.optInt(6, 0) == 1
                )
            )
        }
        return out
    }

    private fun encodeBoxes(boxes: List<AkGachaBox>): String {
        val arr = JSONArray()
        for (b in boxes) {
            val o = JSONObject()
            o.put("id", b.id)
            o.put("t", b.type)
            val cards = JSONArray()
            for (c in b.cards) {
                val a = JSONArray()
                a.put(c.name)
                a.put(c.url)
                a.put(c.elite)
                a.put(c.price)
                if (c.hot) a.put(1)
                cards.put(a)
            }
            o.put("c", cards)
            arr.put(o)
        }
        return arr.toString()
    }

    private fun decodeBoxes(json: String): List<AkGachaBox> {
        val arr = try {
            JSONArray(json)
        } catch (t: Throwable) {
            return emptyList()
        }
        val out = ArrayList<AkGachaBox>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val id = o.optString("id", "")
            if (id.isEmpty()) continue
            val type = o.optString("t", "")
            val cards = o.optJSONArray("c") ?: continue
            val list = ArrayList<AkGachaCard>(cards.length())
            for (k in 0 until cards.length()) {
                val a = cards.optJSONArray(k) ?: continue
                val name = a.optString(0, "")
                val url = a.optString(1, "")
                if (name.isEmpty() && url.isEmpty()) continue
                list.add(
                    AkGachaCard(
                        name = name,
                        url = url,
                        elite = a.optInt(2, 1),
                        boxId = id,
                        boxType = type,
                        price = a.optInt(3, 0),
                        hot = a.optInt(4, 0) == 1
                    )
                )
            }
            if (list.isEmpty()) continue
            out.add(AkGachaBox(id, type, list))
        }
        return out
    }

    private fun encodeProgress(p: AkGachaProgress): String {
        val o = JSONObject()
        val arr = JSONArray()
        for (v in p.order) arr.put(v)
        o.put("o", arr)
        o.put("i", p.index)
        return o.toString()
    }

    private fun decodeProgress(json: String): AkGachaProgress? {
        return try {
            val o = JSONObject(json)
            val arr = o.optJSONArray("o") ?: return null
            val order = ArrayList<Int>(arr.length())
            for (i in 0 until arr.length()) order.add(arr.optInt(i, 0))
            AkGachaProgress(order, o.optInt("i", 0))
        } catch (t: Throwable) {
            null
        }
    }
}
