package uts.sdk.modules.akBoxWidget

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews

/**
 * 把数据装配成一个完整的小组件视图。
 *
 * 两种展示模式共用一套布局，靠 setViewVisibility 切换：
 *   card —— 单盒卡片：盒号 + 干员头像/名称 + 发售信息，底部翻页
 *   list —— 盒号列表：与旧版一致的紧凑列表
 *
 * 刻意不用 setEmptyView()：EmptyView 的可见性由 AdapterView 自己管理，
 * 和「手动切换卡片/列表」叠在一起会互相打架（列表被 GONE 后空态仍浮在上面）。
 * 这里三个容器（card / list / empty）的可见性全部自己控制，行为可预测。
 */
internal object AkWidgetViews {

    fun build(ctx: Context, widgetId: Int, data: AkWidgetData): RemoteViews {
        val root = RemoteViews(ctx.packageName, AkWidgetRes.layout(ctx, "ak_box_widget"))

        val items = data.items
        val total = items.size
        val mode = AkBoxWidgetStore.getMode(ctx, widgetId)
        val isCard = mode != AkBoxWidgetStore.MODE_LIST

        val index = if (total <= 0) 0 else {
            val raw = AkBoxWidgetStore.getIndex(ctx, widgetId)
            ((raw % total) + total) % total
        }
        val item = if (total > 0) items[index] else null

        // 按本实例的可用高度决定保留哪些区块（4 列固定 / 高度 2~3 行由 info.xml 约束）
        val chars = if (item != null) item.characters else emptyList<AkCharacter>()
        val wantMeta1 = item != null && (item.release.isNotEmpty() || item.replicate.isNotEmpty())
        val wantMeta2 = item != null && (item.size.isNotEmpty() || item.price.isNotEmpty())
        val vfit = fit(
            availableHeightDp(ctx, widgetId),
            wantMeta1,
            wantMeta2,
            chars.size > AkWidgetRender.CHARS_PER_PAGE,
            isCard && total > 0
        )

        header(ctx, root, widgetId, data, isCard, item)
        footer(ctx, root, widgetId, isCard, total, index, vfit.footer)

        if (total <= 0) {
            show(ctx, root, "ak_widget_card", false)
            show(ctx, root, "ak_widget_list", false)
            show(ctx, root, "ak_widget_empty", true)
            setText(ctx, root, "ak_widget_empty", emptyText(ctx))
            click(ctx, root, "ak_widget_empty",
                activityPi(ctx, AkWidgetRender.reqEmpty(widgetId), AkWidgetRender.URI_HOME))
        } else if (isCard) {
            show(ctx, root, "ak_widget_card", true)
            show(ctx, root, "ak_widget_list", false)
            show(ctx, root, "ak_widget_empty", false)
            card(ctx, root, widgetId, item, vfit.meta1, vfit.meta2, vfit.row2)
        } else {
            show(ctx, root, "ak_widget_card", false)
            show(ctx, root, "ak_widget_list", true)
            show(ctx, root, "ak_widget_empty", false)
            list(ctx, root, widgetId)
        }

        return root
    }

    // ---------------- 尺寸自适应 ----------------
    //
    // 小组件本体被 info.xml 约束成「4 列固定 / 高度 2~3 行」。
    // 曾经完整卡片要约 202dp > 3 行的 180dp，必须取舍，于是出现
    // 「同一尺寸不同设备布局不一样」的现象；现在把卡片本身压到 176dp，
    // 3 行高度就能**装下全部内容**，不再需要取舍。
    //
    // 数值是布局里各块的固定高度预算（dp，与 ak_box_widget.xml 一一对应）：
    //   根内边距 5+5 / 头部 13sp≈18 + 下间距 2 / 正文 11sp≈14、10sp≈13 /
    //   干员行 = 上间距 2 + 头像 32 + 名称上间距 2 + 名称 9sp≈12 = 48 / 翻页条 ≈ 23
    //
    // ⚠️ 早先的版本**漏算了干员行自身的 marginTop**（行1 6dp + 行2 4dp），
    //    把真实 202dp 当成 192dp 估算 —— 于是 3 行高度下第二行干员被判「放得下」，
    //    实际却被裁掉半行。改布局固定尺寸时**必须同步这几个常量**，且别忘算 margin。
    private const val V_PADDING = 10
    private const val V_HEADER = 20
    private const val V_META1 = 14
    private const val V_META2 = 13
    private const val V_CHAR_ROW = 48
    private const val V_FOOTER = 23

    /** 取不到尺寸时的兜底：按完整卡片估算（宁可多显示，也不要把内容藏起来） */
    private const val V_FULL = 176

    /** 当前实例的可用高度（dp）。读不到就返回兜底值。 */
    private fun availableHeightDp(ctx: Context, widgetId: Int): Int {
        return try {
            val mgr = android.appwidget.AppWidgetManager.getInstance(ctx) ?: return V_FULL
            val o = mgr.getAppWidgetOptions(widgetId) ?: return V_FULL
            val minH = o.getInt(android.appwidget.AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0)
            val maxH = o.getInt(android.appwidget.AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
            when {
                // 用 MIN 而不是 MAX：MIN 是当前格位下的下界，按它排版不会在边缘被裁
                minH > 0 -> minH
                maxH > 0 -> maxH
                else -> V_FULL
            }
        } catch (t: Throwable) {
            V_FULL
        }
    }

    /** 四块可选区块的最终去留 */
    private class VFit(
        val meta1: Boolean,
        val meta2: Boolean,
        val row2: Boolean,
        val footer: Boolean
    )

    /**
     * 贪心分配：先保底「头部 + 第一行干员」，再按重要性依次追加。
     * 追加顺序 = 翻页条 → 发售信息 → 第二行干员 → 尺寸/价格。
     *
     * 卡片已经压到 176dp ≤ 3 行的 180dp，所以**正常 3 行高度会全量显示**，
     * 这个函数现在是「2 行高度」与「启动器上报高度偏小」时的安全网，不再是常态取舍。
     *
     * 之所以保留这个顺序：
     *   · 翻页条 = 功能（换盒），最先保；
     *   · 发售信息一行很便宜（14dp），性价比最高；
     *   · 第二行干员贵（48dp），放不下时退化为「一屏 4 位 + 第1/2组」翻组方案
     *     （见 card() 的 flip），干员照样能看全，所以它可以排在发售信息之后；
     *   · 尺寸/价格只是锦上添花，最后考虑。
     */
    private fun fit(
        available: Int,
        wantMeta1: Boolean,
        wantMeta2: Boolean,
        wantRow2: Boolean,
        wantFooter: Boolean
    ): VFit {
        var h = V_PADDING + V_HEADER + V_CHAR_ROW
        val footer = wantFooter && h + V_FOOTER <= available
        if (footer) h += V_FOOTER
        val meta1 = wantMeta1 && h + V_META1 <= available
        if (meta1) h += V_META1
        val row2 = wantRow2 && h + V_CHAR_ROW <= available
        if (row2) h += V_CHAR_ROW
        val meta2 = wantMeta2 && h + V_META2 <= available
        return VFit(meta1, meta2, row2, footer)
    }

    // ---------------- 头部 ----------------

    private fun header(
        ctx: Context,
        root: RemoteViews,
        widgetId: Int,
        data: AkWidgetData,
        isCard: Boolean,
        item: AkWidgetItem?
    ) {
        val title = if (isCard && item != null) "盒号 " + item.id else data.header
        setText(ctx, root, "ak_widget_title", title)

        var count = "共 " + data.items.size + " 盒"
        val t = AkWidgetRender.hhmm(data.updated)
        if (t.isNotEmpty()) count += " · " + t
        setText(ctx, root, "ak_widget_count", count)

        // 点标题 → 打开 App 首页
        click(ctx, root, "ak_widget_title",
            activityPi(ctx, AkWidgetRender.reqHeader(widgetId), AkWidgetRender.URI_HOME))

        // 搜索：RemoteViews 里放不了输入框，只能唤起 App 的搜索页
        click(ctx, root, "ak_widget_search",
            activityPi(ctx, AkWidgetRender.reqSearch(widgetId), AkWidgetRender.actionUri("search")))

        // 列表 / 卡片 切换
        setText(ctx, root, "ak_widget_mode", if (isCard) "列表" else "卡片")
        click(ctx, root, "ak_widget_mode",
            boxBroadcastPi(ctx, widgetId, AkWidgetRender.ACTION_TOGGLE, AkWidgetRender.reqMode(widgetId)))

        // 刷新
        click(ctx, root, "ak_widget_refresh",
            boxBroadcastPi(ctx, widgetId, AkWidgetRender.ACTION_REFRESH, AkWidgetRender.reqRefresh(widgetId)))
    }

    // ---------------- 底部翻页 ----------------

    private fun footer(
        ctx: Context,
        root: RemoteViews,
        widgetId: Int,
        isCard: Boolean,
        total: Int,
        index: Int,
        allow: Boolean
    ) {
        // allow=false：高度不够，翻页条让位给内容
        if (!isCard || total <= 0 || !allow) {
            show(ctx, root, "ak_widget_footer", false)
            return
        }
        show(ctx, root, "ak_widget_footer", true)
        setText(ctx, root, "ak_widget_pos", (index + 1).toString() + " / " + total)

        click(ctx, root, "ak_widget_prev",
            boxBroadcastPi(ctx, widgetId, AkWidgetRender.ACTION_PREV, AkWidgetRender.reqPrev(widgetId)))
        click(ctx, root, "ak_widget_next",
            boxBroadcastPi(ctx, widgetId, AkWidgetRender.ACTION_NEXT, AkWidgetRender.reqNext(widgetId)))
    }

    // ---------------- 卡片 ----------------

    private fun card(
        ctx: Context,
        root: RemoteViews,
        widgetId: Int,
        item: AkWidgetItem?,
        allowMeta1: Boolean,
        allowMeta2: Boolean,
        allowRow2: Boolean
    ) {
        if (item == null) return

        val meta1 = ArrayList<String>()
        if (item.release.isNotEmpty()) meta1.add("首发 " + item.release)
        if (item.replicate.isNotEmpty()) meta1.add("复刻 " + item.replicate)
        setTextOrHide(ctx, root, "ak_widget_meta1", if (allowMeta1) meta1.joinToString(" · ") else "")

        val meta2 = ArrayList<String>()
        if (item.size.isNotEmpty()) meta2.add(item.size)
        if (item.price.isNotEmpty()) meta2.add(item.price)
        setTextOrHide(ctx, root, "ak_widget_meta2", if (allowMeta2) meta2.joinToString(" · ") else "")

        val chars = item.characters
        var row2Visible = false

        // 高度只够一行时（第二行干员放不下），一屏只画一页干员（4 位），
        // 由「第1/2组」按钮翻到下一页；高度够时一次显示 8 位，按钮隐藏。
        val pages = if (chars.size > AkWidgetRender.CHARS_PER_PAGE) 2 else 1
        val flip = pages > 1 && !allowRow2
        val page = if (flip) {
            val raw = AkBoxWidgetStore.getCharPage(ctx, widgetId)
            ((raw % pages) + pages) % pages
        } else {
            0
        }
        val from = page * AkWidgetRender.CHARS_PER_PAGE

        for (i in 0 until AkWidgetRender.MAX_CHAR) {
            // flip 时只有前 4 个格子有内容（第二行整行是收起的）
            val src = if (flip) {
                if (i < AkWidgetRender.CHARS_PER_PAGE) from + i else -1
            } else {
                i
            }
            val c = if (src in 0 until chars.size) chars[src] else null
            val imgId = AkWidgetRes.id(ctx, "ak_widget_char_img_" + (i + 1))
            val nameId = AkWidgetRes.id(ctx, "ak_widget_char_name_" + (i + 1))
            val badgeId = AkWidgetRes.id(ctx, "ak_widget_char_badge_" + (i + 1))

            if (c == null) {
                // 用 INVISIBLE 而不是 GONE：保持格子占位，后面几个头像不会漂移
                if (imgId != 0) root.setViewVisibility(imgId, View.INVISIBLE)
                if (nameId != 0) root.setViewVisibility(nameId, View.INVISIBLE)
                if (badgeId != 0) root.setViewVisibility(badgeId, View.INVISIBLE)
                continue
            }

            if (i >= 4) row2Visible = true

            if (nameId != 0) {
                root.setTextViewText(nameId, c.name)
                root.setViewVisibility(nameId, View.VISIBLE)
            }
            if (imgId != 0) {
                avatar(ctx, root, "ak_widget_char_img_" + (i + 1), c.url, AkWidgetRender.AVATAR_PX)
                root.setViewVisibility(imgId, View.VISIBLE)
            }

            // 右下角状态徽标：白星 = 单精一，金星 = 有一对；其余状态不显示
            if (badgeId != 0) {
                val res = when (c.state) {
                    AkBoxWidgetStore.CHAR_SINGLE -> AkWidgetRes.drawable(ctx, "ak_widget_elite0")
                    AkBoxWidgetStore.CHAR_PAIR -> AkWidgetRes.drawable(ctx, "ak_widget_elite2_golden")
                    else -> 0
                }
                if (res != 0) {
                    root.setImageViewResource(badgeId, res)
                    root.setViewVisibility(badgeId, View.VISIBLE)
                } else {
                    root.setViewVisibility(badgeId, View.GONE)
                }
            }
        }

        // 没有干员时两行一起收起，避免留下一段空白高度
        show(ctx, root, "ak_widget_chars_row1", chars.isNotEmpty())
        // 第二行没人时整行收起，卡片更紧凑
        show(ctx, root, "ak_widget_chars_row2", row2Visible && allowRow2)
        show(ctx, root, "ak_widget_chars_empty", chars.isEmpty())

        // 翻组按钮：只在「有第二页 且 第二行放不下」时出现，文案同时当页码指示
        show(ctx, root, "ak_widget_char_page", flip)
        if (flip) {
            setText(ctx, root, "ak_widget_char_page", "第" + (page + 1) + "/" + pages + "组")
            click(ctx, root, "ak_widget_char_page",
                boxBroadcastPi(
                    ctx, widgetId,
                    AkWidgetRender.ACTION_CHAR_NEXT,
                    AkWidgetRender.reqCharNext(widgetId)
                ))
        }

        // 整张卡片可点 → 直达该盒号详情
        click(ctx, root, "ak_widget_card",
            activityPi(ctx, AkWidgetRender.reqCard(widgetId), AkWidgetRender.boxUri(item.id)))
    }

    // ---------------- 列表 ----------------

    private fun list(ctx: Context, root: RemoteViews, widgetId: Int) {
        val listId = AkWidgetRender.listId(ctx)
        if (listId == 0) return

        root.setRemoteAdapter(listId, AkWidgetRender.adapterIntent(ctx, widgetId))

        // 逐项点击模板。两个要点：
        //   mutable —— Android 12+ 不加则 fillInIntent 无法填入
        //   不带 data —— 否则逐项的 scheme URI 会被模板的 data 顶掉
        root.setPendingIntentTemplate(
            listId,
            PendingIntent.getActivity(
                ctx,
                AkWidgetRender.reqListTemplate(widgetId),
                AkWidgetRender.launchIntent(ctx, null),
                AkWidgetRender.piFlags(true)
            )
        )
    }

    // ---------------- 模拟抽卡 ----------------
    //
    // 抽卡小组件的控件与逻辑**对齐 pages/gacha_simulated/gacha_simulated.vue**：
    //   header  ：标题 / 卡池规模 / 模式 chip（单盒↔混池）/ 详情 chip（跳页面）
    //   正文    ：单抽（大头像 + 名称 + 精炼·盒号）/ 十连（摘要 + 5×2 格）/ 空态
    //   盈亏行  ：今日 / 余额 / 已抽 · 累计
    //   盒号行  ：◀ 盒号·类型·剩余 a/b ▶（混池模式整行收起）
    //   操作行  ：抽取 / 混池十连 / 开新盒
    //
    // 页面里「抽卡历史 / 统计 / 对战 / 分享」体量太大，不做进小组件，
    // 统一由「详情」chip 跳到页面上操作。
    //
    // 布局固定高度预算（dp，与 ak_gacha_widget.xml 一一对应）：
    //   根内边距 8+8=16 / 头部 ≈24 / 正文 70（十连两行格最高） / 操作行 24+4
    //   追加顺序 = 盒号行 23 → 盈亏行 17
    // 全部内容 ≈178dp ≤ 3 行的 180dp；2 行（110~140dp）会依次收起这两行。
    private const val G_PADDING = 16
    private const val G_HEADER = 24
    private const val G_BODY = 70
    private const val G_ACTIONS = 28
    private const val G_NAV = 23
    private const val G_PNL = 17

    /** 单抽大头像的解码边长（48dp @ 3x ≈ 144px；取 168 保证高分屏不糊） */
    private const val GACHA_BIG_PX = 168

    /** 十连小头像的解码边长（26dp @ 3x ≈ 78px）。取 96 可与盒号组件复用同一份磁盘缓存 */
    private const val GACHA_CELL_PX = 96

    /** 十连格子数，与布局里的 ak_gacha_t_img_1..10 严格对应 */
    private const val GACHA_CELLS = 10

    fun buildGacha(ctx: Context, widgetId: Int): RemoteViews {
        val root = RemoteViews(ctx.packageName, AkWidgetRes.layout(ctx, "ak_gacha_widget"))

        val boxes = AkGachaStore.boxes(ctx)
        val mix = AkGachaStore.mode(ctx, widgetId) == AkGachaStore.MODE_MIX
        val result = AkGachaStore.getResult(ctx, widgetId)
        val pnl = AkGachaStore.pnl(ctx)

        // 标题 / 详情 chip / 空态 → 都打开 App 的「模拟抽卡」页
        click(ctx, root, "ak_gacha_title",
            activityPi(ctx, AkWidgetRender.reqGachaHeader(widgetId), AkWidgetRender.gachaUri()))
        click(ctx, root, "ak_gacha_detail",
            activityPi(ctx, AkWidgetRender.reqGachaDetail(widgetId), AkWidgetRender.gachaUri()))
        click(ctx, root, "ak_gacha_idle",
            activityPi(ctx, AkWidgetRender.reqGachaIdle(widgetId), AkWidgetRender.gachaUri()))

        // 模式 chip：单盒 ↔ 混池（对应页面上的「超级大混池」勾选）
        setText(ctx, root, "ak_gacha_mode", if (mix) "混池" else "单盒")
        click(ctx, root, "ak_gacha_mode",
            gachaBroadcastPi(ctx, widgetId, AkWidgetRender.ACTION_GACHA_MODE, AkWidgetRender.reqGachaMode(widgetId)))

        // 三个操作按钮必须走 gachaBroadcastPi（显式指向抽卡 Provider），见该函数注释
        click(ctx, root, "ak_gacha_draw",
            gachaBroadcastPi(ctx, widgetId, AkWidgetRender.ACTION_GACHA_1, AkWidgetRender.reqGacha1(widgetId)))
        click(ctx, root, "ak_gacha_ten_btn",
            gachaBroadcastPi(ctx, widgetId, AkWidgetRender.ACTION_GACHA_10, AkWidgetRender.reqGacha10(widgetId)))
        click(ctx, root, "ak_gacha_reset",
            gachaBroadcastPi(ctx, widgetId, AkWidgetRender.ACTION_GACHA_RESET, AkWidgetRender.reqGachaReset(widgetId)))

        // 卡池规模：单盒 = 盒数，混池 = 张数
        setText(
            ctx, root, "ak_gacha_pool",
            when {
                boxes.isEmpty() -> "卡池未同步"
                mix -> "混池 " + AkGachaStore.mixSize(ctx) + " 张"
                else -> "共 " + boxes.size + " 盒"
            }
        )

        // 可用高度 → 决定盒号行 / 盈亏行的去留（贪心：盒号行是功能，优先保留）
        val avail = availableHeightDp(ctx, widgetId)
        var h = G_PADDING + G_HEADER + G_BODY + G_ACTIONS
        val showNav = !mix && h + G_NAV <= avail
        if (showNav) h += G_NAV
        val showPnl = h + G_PNL <= avail
        show(ctx, root, "ak_gacha_nav", showNav)
        show(ctx, root, "ak_gacha_pnlrow", showPnl)

        // 盈亏行文案（与页面同口径：今日盈亏 / 当日资金 / 今日付费抽数）
        setText(
            ctx, root, "ak_gacha_pnl",
            "今日 " + signed(pnl.today) + " · 余额 " + pnl.balance + " · 已抽 " + pnl.count
        )
        setText(ctx, root, "ak_gacha_recent", "累计 " + signed(pnl.totalGain - pnl.totalCost))

        // 盒号行（仅单盒模式）：◀ 盒号·类型·剩余 a/b ▶
        if (showNav) {
            val box = AkGachaStore.boxAt(ctx, AkGachaStore.boxIndex(ctx, widgetId))
            if (box != null) {
                val index = AkGachaStore.progress(ctx, box.id, box.cards.size).index
                val left = Math.max(0, box.cards.size - index)
                val type = boxTypeName(ctx, box.type)
                val ttl = "盒号 " + box.id +
                    (if (type.isEmpty()) "" else " · " + type) +
                    " · 剩 " + left + "/" + box.cards.size
                setText(ctx, root, "ak_gacha_boxttl", ttl)
            } else {
                setText(ctx, root, "ak_gacha_boxttl", "")
            }
            click(ctx, root, "ak_gacha_prev",
                gachaBroadcastPi(ctx, widgetId, AkWidgetRender.ACTION_GACHA_PREV, AkWidgetRender.reqGachaPrev(widgetId)))
            click(ctx, root, "ak_gacha_next",
                gachaBroadcastPi(ctx, widgetId, AkWidgetRender.ACTION_GACHA_NEXT, AkWidgetRender.reqGachaNext(widgetId)))
        }

        // 正文三态：1 张 = 单抽结果，>1 张 = 十连，否则空态
        val single = result.size == 1
        val ten = result.size > 1
        // 十连的 5×2 头像格约 70dp，是正文里最高的一态。
        // 用户把组件压到 2 行（110dp）时正文只剩 ~44dp，硬画会被裁掉半行头像，
        // 所以先判断空间够不够；不够就退化成一行文字摘要（复用空态 TextView）。
        val gridFits = avail >= G_PADDING + G_HEADER + G_BODY + G_ACTIONS
        val tenGrid = ten && gridFits

        show(ctx, root, "ak_gacha_single", single)
        show(ctx, root, "ak_gacha_ten", tenGrid)
        show(ctx, root, "ak_gacha_idle", !single && !tenGrid)

        when {
            single -> gachaSingle(ctx, root, result[0], showPnl)
            tenGrid -> gachaTen(ctx, root, result, showPnl)
            ten -> setText(ctx, root, "ak_gacha_idle", tenSummary(result))
            else -> {
                val idle = when {
                    boxes.isEmpty() -> "打开 App 同步盒号数据后即可抽卡"
                    pnl.count <= 0 -> "点「抽取」或「混池十连」试试手气"
                    else -> "已抽 " + pnl.count + " 次 · 点按钮继续"
                }
                setText(ctx, root, "ak_gacha_idle", idle)
            }
        }
        return root
    }

    /** 十连的文字摘要（高度不足、画不下头像格时用） */
    private fun tenSummary(cards: List<AkGachaCard>): String {
        var elite2 = 0
        var net = 0
        for (c in cards) {
            if (c.elite >= 2) elite2++
            if (c.price > 0) net += c.price - AkGachaStore.DRAW_COST
        }
        return "十连 · 精二 ×" + elite2 + " · 精一 ×" + (cards.size - elite2) +
            " · 盈亏 " + signed(net) + "（拉高组件可看头像）"
    }

    /** 带正负号（正数显式加 +，与页面盈亏展示一致） */
    private fun signed(v: Int): String = if (v > 0) "+" + v else "" + v

    /**
     * 盒型文案。与页面 getBoxTypeText() 逐字一致 —— 上游改名只改这里和 JS 侧 readGachaBoxes。
     */
    private fun boxTypeName(ctx: Context, type: String): String {
        return when (type.lowercase()) {
            "whitelist" -> "白名单凭证"
            "special" -> "特别通行认证"
            "cooperation" -> "联动款"
            "ambience" -> "音律联觉通行证"
            "mixed" -> "超级大混池"
            "" -> ""
            else -> "常规款"
        }
    }

    /**
     * 单抽结果：大头像（外圈表示精炼）+ 名称 + 「精二 · 盒号 1.0 · ￥88」。
     * @param withPnl 有盈余高度时才显示市价（2 行高度下把地方留给名字）
     */
    private fun gachaSingle(ctx: Context, root: RemoteViews, c: AkGachaCard, withPnl: Boolean) {
        avatar(
            ctx, root, "ak_gacha_s_img", c.url, GACHA_BIG_PX,
            ringColorOf(c.elite), ringPx(ctx)
        )

        setText(ctx, root, "ak_gacha_s_name", c.name)

        val meta = ArrayList<String>(4)
        meta.add(if (c.elite >= 2) "精二" else "精一")
        if (c.boxId.isNotEmpty()) meta.add("盒号 " + c.boxId)
        if (withPnl) meta.add(if (c.price > 0) "￥" + c.price else "无市价")
        setText(ctx, root, "ak_gacha_s_meta", meta.joinToString(" · "))
    }

    /** 十连结果：摘要 + 5×2 头像格。高度不够时（2 行）优先丢掉摘要行 */
    private fun gachaTen(
        ctx: Context,
        root: RemoteViews,
        cards: List<AkGachaCard>,
        allowSummary: Boolean
    ) {
        var elite2 = 0
        var cost = 0
        var gain = 0
        for (c in cards) {
            if (c.elite >= 2) elite2++
            if (c.price > 0) {
                cost += AkGachaStore.DRAW_COST
                gain += c.price
            }
        }

        if (allowSummary) {
            setText(
                ctx, root, "ak_gacha_ten_sum",
                "十连 · 精二 ×" + elite2 + " · 盈亏 " + signed(gain - cost)
            )
        } else {
            show(ctx, root, "ak_gacha_ten_sum", false)
        }

        for (i in 0 until GACHA_CELLS) {
            val name = "ak_gacha_t_img_" + (i + 1)
            val id = AkWidgetRes.id(ctx, name)
            if (id == 0) continue

            val c = if (i < cards.size) cards[i] else null
            if (c == null) {
                // 用 INVISIBLE 而不是 GONE：保持格子占位，其余头像不会漂移
                root.setViewVisibility(id, View.INVISIBLE)
                continue
            }
            avatar(ctx, root, name, c.url, GACHA_CELL_PX, ringColorOf(c.elite), ringPx(ctx))
            root.setViewVisibility(id, View.VISIBLE)
        }
    }

    /**
     * 精炼等级用**头像外圈**表达：淡白圈 = 精一，金圈 = 精二。
     *
     * 外圈是**画进位图**的（见 AkWidgetImageLoader.cached 的 ringColor），
     * 而不是给 ImageView 换 background —— RemoteViews.setInt(view, "setBackgroundResource", res)
     * 在部分 ROM 上会抛 ActionException，组件会直接显示「加载失败」。
     * 画进位图还有个好处：圆环与圆形裁切的头像天然对齐，任何尺寸都不会错位。
     */
    private val RING_ELITE1 = 0x66FFFFFF

    private val RING_ELITE2 = 0xFFE8B84B.toInt()

    private fun ringColorOf(elite: Int): Int = if (elite >= 2) RING_ELITE2 else RING_ELITE1

    /** 外圈粗细固定 1.5dp，按屏幕密度换算成像素 */
    private fun ringPx(ctx: Context): Int {
        return try {
            Math.max(2, Math.round(1.5f * ctx.resources.displayMetrics.density))
        } catch (t: Throwable) {
            4
        }
    }

    // ---------------- 小工具 ----------------

    /**
     * 圆形头像。未命中缓存时先显示占位圆，下载完成后由 onReady 回调触发重绘。
     *
     * @param ringColor 外圈颜色（0 = 不画）
     */
    private fun avatar(
        ctx: Context,
        root: RemoteViews,
        name: String,
        url: String,
        px: Int,
        ringColor: Int = 0,
        ringPx: Int = 0
    ) {
        val id = AkWidgetRes.id(ctx, name)
        if (id == 0) return
        val bmp = AkWidgetImageLoader.cached(ctx, url, px, ringColor, ringPx)
        if (bmp != null) {
            root.setImageViewBitmap(id, bmp)
        } else {
            val ph = AkWidgetRes.drawable(ctx, "ak_widget_avatar_ph")
            if (ph != 0) root.setImageViewResource(id, ph)
        }
    }


    private fun emptyText(ctx: Context): String {
        val id = AkWidgetRes.string(ctx, "ak_widget_empty")
        return try {
            if (id == 0) "打开 App 同步盒号数据" else ctx.getString(id)
        } catch (t: Throwable) {
            "打开 App 同步盒号数据"
        }
    }

    private fun show(ctx: Context, root: RemoteViews, name: String, visible: Boolean) {
        val id = AkWidgetRes.id(ctx, name)
        if (id == 0) return
        root.setViewVisibility(id, if (visible) View.VISIBLE else View.GONE)
    }

    private fun setText(ctx: Context, root: RemoteViews, name: String, text: String) {
        val id = AkWidgetRes.id(ctx, name)
        if (id == 0) return
        root.setTextViewText(id, text)
        root.setViewVisibility(id, if (text.isEmpty()) View.GONE else View.VISIBLE)
    }

    /** 文本为空时整行隐藏，避免留下一条空白的行高 */
    private fun setTextOrHide(ctx: Context, root: RemoteViews, name: String, text: String) {
        val id = AkWidgetRes.id(ctx, name)
        if (id == 0) return
        root.setTextViewText(id, text)
        root.setViewVisibility(id, if (text.isEmpty()) View.GONE else View.VISIBLE)
    }

    private fun click(ctx: Context, root: RemoteViews, name: String, pi: PendingIntent?) {
        if (pi == null) return
        val id = AkWidgetRes.id(ctx, name)
        if (id == 0) return
        root.setOnClickPendingIntent(id, pi)
    }

    private fun activityPi(ctx: Context, req: Int, uri: String): PendingIntent? {
        return try {
            PendingIntent.getActivity(
                ctx, req, AkWidgetRender.launchIntent(ctx, uri), AkWidgetRender.piFlags(false)
            )
        } catch (t: Throwable) {
            null
        }
    }

    /** 盒号 Provider 的按钮广播 */
    private fun boxBroadcastPi(ctx: Context, widgetId: Int, action: String, req: Int): PendingIntent? =
        pi(ctx, req, AkWidgetRender.boxIntent(ctx, action, widgetId))

    /**
     * 抽卡 Provider 的按钮广播。
     *
     * ⚠️ 必须用 gachaIntent（显式指向 AkGachaWidgetProvider）。
     * 盒号 Provider 的 onReceive 只认 REFRESH / PREV / NEXT / TOGGLE / CHAR_NEXT，
     * 收到 ACTION_GACHA_* 会走 super.onReceive() 静默丢弃 —— 点按钮毫无反应。
     */
    private fun gachaBroadcastPi(ctx: Context, widgetId: Int, action: String, req: Int): PendingIntent? =
        pi(ctx, req, AkWidgetRender.gachaIntent(ctx, action, widgetId))

    private fun pi(ctx: Context, req: Int, intent: Intent): PendingIntent? {
        return try {
            PendingIntent.getBroadcast(ctx, req, intent, AkWidgetRender.piFlags(false))
        } catch (t: Throwable) {
            null
        }
    }
}
