package uts.sdk.modules.akBoxWidget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.os.Build
import io.dcloud.uts.UTSAndroid

/**
 * 暴露给 UTS(JS) 的入口。
 *
 * 所有方法都做了空值与版本保护：JS 在任意时机调用都不应该让 App 崩溃。
 * 上下文取 UTSAndroid.getUniActivity()（UTS 官方示例的用法），
 * 再收敛成 applicationContext 避免持有 Activity 引用。
 */
object AkBoxWidgetNative {

    private fun ctx(): Context? {
        return try {
            UTSAndroid.getUniActivity()?.applicationContext
        } catch (t: Throwable) {
            null
        }
    }

    /** 写入数据并立即刷新桌面上所有小组件 */
    fun syncKotlin(payloadJson: String) {
        val c = ctx() ?: return
        try {
            AkBoxWidgetStore.write(c, payloadJson)
        } catch (t: Throwable) {
            return
        }
        // 同一份 payload 里还带着抽卡小组件要的完整卡池（盒型/市价/热度）。
        // 解析失败不影响盒号组件，所以单独 try。
        try {
            AkGachaStore.savePoolFromPayload(c, payloadJson)
        } catch (t: Throwable) {
        }
        refreshKotlin()
    }

    /** 清空数据 */
    fun clearKotlin() {
        val c = ctx() ?: return
        try {
            AkBoxWidgetStore.clear(c)
        } catch (t: Throwable) {
            return
        }
        refreshKotlin()
    }

    /** 只重绘，不改数据。**两个小组件都要刷新** */
    fun refreshKotlin() {
        val c = ctx() ?: return
        try {
            AkBoxWidgetProvider.refreshAll(c)
        } catch (t: Throwable) {
        }
        try {
            AkGachaWidgetProvider.refreshAll(c)
        } catch (t: Throwable) {
        }
    }

    // ---------------- 抽卡回写日志（小组件 -> App 页面） ----------------

    /**
     * 取走小组件攒下的抽卡记录（JSON 字符串；没有则返回空串）。
     * JS 侧合并进页面的 history / 盈亏 / 盒进度后，必须调用 clearGachaJournalKotlin()。
     */
    fun gachaJournalKotlin(): String {
        val c = ctx() ?: return ""
        return try {
            AkGachaStore.journal(c) ?: ""
        } catch (t: Throwable) {
            ""
        }
    }

    /** 合并完成，清空日志（日志 id 仍继续递增，避免复用造成重复计入） */
    fun clearGachaJournalKotlin() {
        val c = ctx() ?: return
        try {
            AkGachaStore.clearJournal(c)
        } catch (t: Throwable) {
        }
        refreshKotlin()
    }

    /**
     * 用 App 页面的权威盈亏覆盖小组件的本地镜像。
     *
     * 为什么要回推：小组件抽卡时是自己先乐观累加的，而页面里可能还有
     * 更早的历史数据。合并完回写日志后，页面算出来的才是真值，
     * 推回来两边就收敛了，不会越用越偏。
     */
    fun gachaSetPnlKotlin(
        balance: Number,
        today: Number,
        count: Number,
        cost: Number,
        gain: Number,
        totalCount: Number
    ) {
        val c = ctx() ?: return
        try {
            // UTS 的 number 转译过来是装箱的 Number，必须显式收敛成 Int 才能进原生存储层
            AkGachaStore.setPnlSnapshot(
                c,
                balance.toInt(), today.toInt(), count.toInt(),
                cost.toInt(), gain.toInt(), totalCount.toInt()
            )
        } catch (t: Throwable) {
        }
    }

    /** 当前启动器是否支持「一键添加到桌面」（Android 8.0+） */
    fun isSupportedKotlin(): Boolean {
        if (Build.VERSION.SDK_INT < 26) return false
        val c = ctx() ?: return false
        return try {
            val mgr = AppWidgetManager.getInstance(c)
            mgr != null && mgr.isRequestPinAppWidgetSupported
        } catch (t: Throwable) {
            false
        }
    }

    /**
     * 请求把小组件固定到桌面。Android 8.0+ 会弹出系统确认框；
     * 低版本或启动器不支持时返回 false，由 JS 侧给出「手动长按桌面添加」的指引。
     */
    fun requestPinKotlin(): Boolean {
        val c = ctx() ?: return false
        return requestPin(c, AkWidgetRender.providerComponent(c))
    }

    /**
     * 请求把「模拟抽卡」小组件固定到桌面。
     * 与盒号组件是两个独立的 AppWidgetProvider，所以要分别发起固定请求。
     */
    fun requestPinGachaKotlin(): Boolean {
        val c = ctx() ?: return false
        return requestPin(c, AkWidgetRender.gachaProviderComponent(c))
    }

    private fun requestPin(c: Context, component: android.content.ComponentName): Boolean {
        if (Build.VERSION.SDK_INT < 26) return false
        return try {
            val mgr = AppWidgetManager.getInstance(c) ?: return false
            if (!mgr.isRequestPinAppWidgetSupported) return false
            mgr.requestPinAppWidget(component, null, null)
        } catch (t: Throwable) {
            false
        }
    }
}
