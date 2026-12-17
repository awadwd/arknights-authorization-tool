package uts.sdk.modules.akBoxWidget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent

/**
 * 模拟抽卡小组件。
 *
 * 与 AkBoxWidgetProvider（盒号小组件）是**两个独立的小组件**：
 *   - 拖到桌面的入口各自独立（系统组件列表里一个叫「通行证盒号」，一个叫「模拟抽卡」）；
 *   - 各自有独立的 appWidgetId、独立的结果与模式；
 *   - 共用同一份卡池（由 App 推来的 gacha 段）与同一个头像加载器。
 *
 * 抽卡规则**逐条对齐** pages/gacha_simulated/gacha_simulated.vue：
 *   · 单盒模式：池子在开盒时洗好，**无放回**顺序抽，抽完自动开新盒
 *   · 混池模式：全部盒号的卡，**有放回**随机；支持十连（每张独立随机）
 *   · 盈亏：有市价才扣 ￥25，回款 = 市价，无市价免费；当日资金 ￥1000 跨天重置
 *   · 每次抽卡都会写进回写日志，App 启动后由 JS 合并进页面的历史与盈亏
 *
 * 所有按钮都是**广播回本类**而不是启动 Activity，
 * 这样在桌面上反复抽卡不会把 App 反复拉到前台。
 */
class AkGachaWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        publish(context, appWidgetManager, appWidgetIds)
        // 本地还没有卡池 → 网络兜底一次（卡池由 App 同步，没同步过就拉一次盒号数据）
        if (!AkGachaStore.hasPool(context) && AkBoxWidgetStore.shouldFallback(context, false)) {
            AkWidgetFallback.tryFetchAsync(context, false)
        }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: android.os.Bundle
    ) {
        // 尺寸变化时重绘（高度 2~3 行决定盈亏行 / 盒号行是否显示）
        publish(context, appWidgetManager, intArrayOf(appWidgetId))
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        for (id in appWidgetIds) {
            try {
                AkGachaStore.forget(context, id)
            } catch (t: Throwable) {
            }
        }
        super.onDeleted(context, appWidgetIds)
    }

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            AkWidgetRender.ACTION_GACHA_1 -> {
                drawSingle(context, intent)
                return
            }
            AkWidgetRender.ACTION_GACHA_10 -> {
                drawTen(context, intent)
                return
            }
            AkWidgetRender.ACTION_GACHA_RESET -> {
                openNewBox(context, intent)
                return
            }
            AkWidgetRender.ACTION_GACHA_MODE -> {
                toggleMode(context, intent)
                return
            }
            AkWidgetRender.ACTION_GACHA_PREV -> {
                stepBox(context, intent, -1)
                return
            }
            AkWidgetRender.ACTION_GACHA_NEXT -> {
                stepBox(context, intent, 1)
                return
            }
            AkWidgetRender.ACTION_REFRESH -> {
                refreshWidgets(context, intent)
                return
            }
        }
        super.onReceive(context, intent)
    }

    // ---------------- 抽卡 ----------------

    /** 抽取：混池=有放回随机一张；单盒=顺序抽下一张（无放回） */
    private fun drawSingle(context: Context, intent: Intent) {
        val mgr = AppWidgetManager.getInstance(context) ?: return
        val ids = targets(context, mgr, intent)
        if (ids.isEmpty()) return
        if (!AkGachaStore.hasPool(context)) {
            // 没卡池可抽：给一次强制兜底（用户点了按钮，这次不该被节流挡住）
            AkWidgetFallback.tryFetchAsync(context, true)
            return
        }
        for (wid in ids) {
            if (AkGachaStore.mode(context, wid) == AkGachaStore.MODE_MIX) {
                drawMixSingle(context, wid)
            } else {
                drawBoxNext(context, wid)
            }
        }
        publish(context, mgr, ids)
    }

    private fun drawMixSingle(context: Context, widgetId: Int) {
        val pool = AkGachaStore.mixPool(context)
        if (pool.isEmpty()) return
        val card = AkGachaStore.draw(pool, 1).firstOrNull() ?: return
        settle(context, widgetId, listOf(card), "mix", "", "", 0, null)
    }

    /**
     * 单盒模式：从洗好的顺序里取下一张。抽完自动开新盒（对齐页面的 autoResetCurrentBox）。
     * @return 是否真的抽了一张
     */
    private fun drawBoxNext(context: Context, widgetId: Int): Boolean {
        val box = AkGachaStore.boxAt(context, AkGachaStore.boxIndex(context, widgetId)) ?: return false
        if (box.cards.isEmpty()) return false

        var prog = AkGachaStore.progress(context, box.id, box.cards.size)
        if (prog.index >= box.cards.size) {
            // 本盒已抽完 → 自动开新盒
            prog = AkGachaStore.resetBox(context, box.id, box.cards.size)
        }
        val cardIdx = prog.order[prog.index]
        if (cardIdx < 0 || cardIdx >= box.cards.size) return false
        val card = box.cards[cardIdx]

        val next = prog.index + 1
        AkGachaStore.saveProgress(context, box.id, AkGachaProgress(prog.order, next))

        // 每次都把**本盒的**抽取顺序带给 JS：它是每盒的（≤ 20 个整数），
        // 代价可忽略，但缺了它 JS 就无法还原池序，会把页面的进度覆盖错。
        settle(context, widgetId, listOf(card), "box", box.id, box.type, next, prog.order)
        return true
    }

    /** 混池十连：每张独立随机（有放回），盈亏按张结算 —— 与页面一致 */
    private fun drawTen(context: Context, intent: Intent) {
        val mgr = AppWidgetManager.getInstance(context) ?: return
        val ids = targets(context, mgr, intent)
        if (ids.isEmpty()) return
        if (!AkGachaStore.hasPool(context)) {
            AkWidgetFallback.tryFetchAsync(context, true)
            return
        }
        for (wid in ids) {
            val pool = AkGachaStore.mixPool(context)
            if (pool.isEmpty()) continue
            val cards = AkGachaStore.draw(pool, 10)
            if (cards.isEmpty()) continue
            settle(context, wid, cards, "mix10", "", "", 0, null)
        }
        publish(context, mgr, ids)
    }

    /**
     * 落盘一次抽卡：结果 / 盈亏 / 回写日志，三件事必须一起做，
     * 否则会出现「组件显示抽到了但页面历史里没有」。
     */
    private fun settle(
        context: Context,
        widgetId: Int,
        cards: List<AkGachaCard>,
        kind: String,
        boxId: String,
        boxType: String,
        index: Int,
        poolOrder: List<Int>?
    ) {
        AkGachaStore.setResult(context, widgetId, cards)

        var cost = 0
        var gain = 0
        var charged = 0
        for (c in cards) {
            if (c.price > 0) {
                cost += AkGachaStore.DRAW_COST
                gain += c.price
                charged++
            }
        }
        AkGachaStore.applyDraw(context, cost, gain, charged)
        AkGachaStore.appendJournal(context, kind, boxId, boxType, index, cards, poolOrder, cost, gain, charged)
    }

    /** 开新盒（页面上的「开新盒」）：重新洗牌并清空当前结果 */
    private fun openNewBox(context: Context, intent: Intent) {
        val mgr = AppWidgetManager.getInstance(context) ?: return
        val ids = targets(context, mgr, intent)
        if (ids.isEmpty()) return
        for (wid in ids) {
            val box = AkGachaStore.boxAt(context, AkGachaStore.boxIndex(context, wid)) ?: continue
            val prog = AkGachaStore.resetBox(context, box.id, box.cards.size)
            AkGachaStore.clearResult(context, wid)
            // 池序变了，要把新顺序带给 JS，让它那侧同步重置进度
            AkGachaStore.appendJournal(
                context, "boxreset", box.id, box.type, 0, emptyList(), prog.order, 0, 0, 0
            )
        }
        publish(context, mgr, ids)
    }

    // ---------------- 模式 / 盒号 ----------------

    private fun toggleMode(context: Context, intent: Intent) {
        val mgr = AppWidgetManager.getInstance(context) ?: return
        val ids = targets(context, mgr, intent)
        if (ids.isEmpty()) return
        for (wid in ids) {
            val cur = AkGachaStore.mode(context, wid)
            val next = if (cur == AkGachaStore.MODE_MIX) AkGachaStore.MODE_BOX else AkGachaStore.MODE_MIX
            AkGachaStore.setMode(context, wid, next)
            // 换模式后旧结果不再属于当前语境（混池的牌没有盒号归属）
            AkGachaStore.clearResult(context, wid)
        }
        publish(context, mgr, ids)
    }

    private fun stepBox(context: Context, intent: Intent, delta: Int) {
        val mgr = AppWidgetManager.getInstance(context) ?: return
        val ids = targets(context, mgr, intent)
        if (ids.isEmpty()) return
        for (wid in ids) {
            val cur = AkGachaStore.boxIndex(context, wid)
            AkGachaStore.setBoxIndex(context, wid, cur + delta)
            AkGachaStore.clearResult(context, wid)
        }
        publish(context, mgr, ids)
    }

    private fun refreshWidgets(context: Context, intent: Intent) {
        val mgr = AppWidgetManager.getInstance(context) ?: return
        val ids = targets(context, mgr, intent)
        if (ids.isEmpty()) return
        publish(context, mgr, ids)
        if (!AkGachaStore.hasPool(context)) {
            AkWidgetFallback.tryFetchAsync(context, true)
        }
    }

    // ---------------- 工具 ----------------

    /** 广播里带了 appWidgetId 就只更新那一个，否则退化为全部 */
    private fun targets(context: Context, mgr: AppWidgetManager, intent: Intent): IntArray {
        val wid = intent.getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID
        )
        if (wid != AppWidgetManager.INVALID_APPWIDGET_ID) return intArrayOf(wid)
        return mgr.getAppWidgetIds(AkWidgetRender.gachaProviderComponent(context)) ?: IntArray(0)
    }

    companion object {

        /** 重绘本小组件的全部实例（系统回调、UTS 侧、图片加载完成时都会调用） */
        fun refreshAll(context: Context) {
            val mgr = AppWidgetManager.getInstance(context) ?: return
            val ids = mgr.getAppWidgetIds(AkWidgetRender.gachaProviderComponent(context))
            if (ids == null || ids.isEmpty()) return
            publish(context, mgr, ids)
        }

        private fun publish(context: Context, mgr: AppWidgetManager, ids: IntArray) {
            // 头像下载完成后的去抖重绘（一屏 10 张只触发一次）。
            // 两个小组件共用同一个加载器，所以回调里要一起刷新。
            AkWidgetRender.installImageHook()

            for (wid in ids) {
                try {
                    mgr.updateAppWidget(wid, AkWidgetViews.buildGacha(context, wid))
                } catch (t: Throwable) {
                    // 单个实例渲染失败不应影响其它实例
                }
            }
        }
    }
}
