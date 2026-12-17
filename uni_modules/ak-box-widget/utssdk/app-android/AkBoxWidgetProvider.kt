package uts.sdk.modules.akBoxWidget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent

/**
 * 小组件主体。
 *
 * 系统在 App 未运行时也会实例化本类（refreshAll 也可能是从 UTS 侧调进来的），
 * 因此不能依赖任何 App 侧的内存状态，所有数据都从 SharedPreferences 自取。
 *
 * 翻页 / 切换模式都是「广播回本类」，不是启动 Activity ——
 * 这样点一下不会把 App 拉到前台，符合桌面小组件的使用预期。
 */
class AkBoxWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        publish(context, appWidgetManager, appWidgetIds)
        // 无数据时做一次网络兜底（内部有 24h 节流，不会反复拉整包）
        val data = AkBoxWidgetStore.parse(AkBoxWidgetStore.rawJson(context))
        if (data.items.isEmpty() && AkBoxWidgetStore.shouldFallback(context, false)) {
            AkWidgetFallback.tryFetchAsync(context, false)
        }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: android.os.Bundle
    ) {
        // 尺寸变化时重绘
        publish(context, appWidgetManager, intArrayOf(appWidgetId))
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        // 清掉这个实例的翻页位置与模式，避免 appWidgetId 被复用后位置错乱
        for (id in appWidgetIds) {
            try {
                AkBoxWidgetStore.forget(context, id)
            } catch (t: Throwable) {
            }
        }
        super.onDeleted(context, appWidgetIds)
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        if (AkWidgetRender.ACTION_REFRESH == action) {
            handleRefresh(context)
            return
        }
        if (AkWidgetRender.ACTION_PREV == action) {
            step(context, intent, -1)
            return
        }
        if (AkWidgetRender.ACTION_NEXT == action) {
            step(context, intent, 1)
            return
        }
        if (AkWidgetRender.ACTION_TOGGLE == action) {
            toggleMode(context, intent)
            return
        }
        if (AkWidgetRender.ACTION_CHAR_NEXT == action) {
            nextChars(context, intent)
            return
        }
        super.onReceive(context, intent)
    }

    // ---------------- 行为 ----------------

    private fun handleRefresh(context: Context) {
        val hasData = AkBoxWidgetStore.parse(AkBoxWidgetStore.rawJson(context)).items.isNotEmpty()
        refreshAll(context)
        if (!hasData) {
            // 手动点了刷新但本地仍是空的：给一次强制兜底
            AkWidgetFallback.tryFetchAsync(context, true)
        }
    }

    /** 翻页。到两端时循环，避免用户以为卡住了。 */
    private fun step(context: Context, intent: Intent, delta: Int) {
        val mgr = AppWidgetManager.getInstance(context) ?: return
        val ids = targets(context, mgr, intent)
        if (ids.isEmpty()) return

        val n = AkBoxWidgetStore.parse(AkBoxWidgetStore.rawJson(context)).items.size
        if (n <= 0) return

        for (wid in ids) {
            val cur = AkBoxWidgetStore.getIndex(context, wid)
            val next = (((cur + delta) % n) + n) % n
            AkBoxWidgetStore.setIndex(context, wid, next)
        }
        publish(context, mgr, ids)
    }

    /** 卡片 / 列表 切换 */
    private fun toggleMode(context: Context, intent: Intent) {
        val mgr = AppWidgetManager.getInstance(context) ?: return
        val ids = targets(context, mgr, intent)
        if (ids.isEmpty()) return

        for (wid in ids) {
            val cur = AkBoxWidgetStore.getMode(context, wid)
            val next =
                if (cur == AkBoxWidgetStore.MODE_CARD) AkBoxWidgetStore.MODE_LIST
                else AkBoxWidgetStore.MODE_CARD
            AkBoxWidgetStore.setMode(context, wid, next)
        }
        publish(context, mgr, ids)
    }

    /**
     * 干员区分组翻页。
     *
     * 只在「高度只有 2 行、第二行干员放不下」时才有意义（见 AkWidgetViews.card 的 flip）；
     * 高度够时整个干员区一次显示 8 位，翻组按钮是隐藏的，这里也不会被触发。
     */
    private fun nextChars(context: Context, intent: Intent) {
        val mgr = AppWidgetManager.getInstance(context) ?: return
        val ids = targets(context, mgr, intent)
        if (ids.isEmpty()) return

        val data = AkBoxWidgetStore.parse(AkBoxWidgetStore.rawJson(context))
        val total = data.items.size
        if (total <= 0) return

        for (wid in ids) {
            val raw = AkBoxWidgetStore.getIndex(context, wid)
            val idx = ((raw % total) + total) % total
            val n = data.items[idx].characters.size
            val pages = if (n > AkWidgetRender.CHARS_PER_PAGE) 2 else 1
            val cur = AkBoxWidgetStore.getCharPage(context, wid)
            // 只有两页，翻页就是取反；页数退回 1（干员变少 / 换盒）时归零
            AkBoxWidgetStore.setCharPage(context, wid, if (pages <= 1) 0 else 1 - (cur % pages))
        }
        publish(context, mgr, ids)
    }

    /** 广播里带了 appWidgetId 就只更新那一个，否则退化为全部（兼容旧版本行为） */
    private fun targets(context: Context, mgr: AppWidgetManager, intent: Intent): IntArray {
        val wid = intent.getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID
        )
        if (wid != AppWidgetManager.INVALID_APPWIDGET_ID) return intArrayOf(wid)
        return mgr.getAppWidgetIds(AkWidgetRender.providerComponent(context)) ?: IntArray(0)
    }

    companion object {

        /** 重绘本 App 的全部小组件实例（供系统回调与 UTS 侧共同调用） */
        fun refreshAll(context: Context) {
            val mgr = AppWidgetManager.getInstance(context) ?: return
            val ids = mgr.getAppWidgetIds(AkWidgetRender.providerComponent(context))
            if (ids == null || ids.isEmpty()) return
            publish(context, mgr, ids)
        }

        private fun publish(context: Context, mgr: AppWidgetManager, ids: IntArray) {
            val data = AkBoxWidgetStore.parse(AkBoxWidgetStore.rawJson(context))

            // 头像下载完成后的去抖重绘（一屏 8 张只触发一次）。
            // 盒号与抽卡两个小组件共用同一个加载器，统一由 AkWidgetRender 安装回调。
            AkWidgetRender.installImageHook()

            for (wid in ids) {
                try {
                    mgr.updateAppWidget(wid, AkWidgetViews.build(context, wid, data))
                } catch (t: Throwable) {
                    // 单个实例渲染失败不应影响其它实例
                }
            }

            // 通知适配器重新取数，否则列表内容会停留在上一次的状态
            val lid = AkWidgetRender.listId(context)
            if (lid != 0) {
                try {
                    mgr.notifyAppWidgetViewDataChanged(ids, lid)
                } catch (t: Throwable) {
                }
            }
        }
    }
}
