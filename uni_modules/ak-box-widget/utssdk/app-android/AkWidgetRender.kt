package uts.sdk.modules.akBoxWidget

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.view.View
import android.widget.RemoteViews

/**
 * 小组件渲染与跳转的共享逻辑。
 *
 * 这里集中处理两个非常容易踩坑的 Android 细节：
 *
 * 1) PendingIntent 可变性
 *    配合 setOnClickFillInIntent 的「模板」PendingIntent 在 Android 12+ 必须是
 *    MUTABLE，否则逐项参数填不进去（点击后 boxId 永远为空）；
 *    而直接点击用的 PendingIntent 则应当是 IMMUTABLE。
 *    这里用十六进制字面量而非 PendingIntent.FLAG_MUTABLE 常量，
 *    这样即使编译 SDK 低于 31 也能通过编译。
 *
 * 2) 模板 Intent 不能自带 data
 *    RemoteViews 点击时执行的是 templateIntent.fillIn(fillInIntent)，
 *    fillIn 只在「模板没设置」的字段上采纳 fillInIntent 的值。
 *    因此模板 Intent 必须不带 data，逐项的 scheme URI 才能生效。
 *
 * 另外：同一实例上的每个可点元素都要分配互不相同的 requestCode。
 * PendingIntent 的复用判定只看 (action, data, type, class, categories)，
 * **不看 extra**；两个不同实例的「下一盒」如果共用 requestCode，
 * 后建的会把先建的覆盖掉，表现为「点 A 组件结果 B 组件翻页」。
 */
internal object AkWidgetRender {

    /** App 的 URL Scheme，需与 manifest.json 的 app-plus.distribute.android.schemes 一致 */
    const val SCHEME = "akpassport"

    /** 点头部 / 空态时打开 App 首页 */
    const val URI_HOME = "akpassport://widget"

    const val ACTION_REFRESH = "uts.sdk.modules.akBoxWidget.ACTION_REFRESH"
    const val ACTION_PREV = "uts.sdk.modules.akBoxWidget.ACTION_PREV"
    const val ACTION_NEXT = "uts.sdk.modules.akBoxWidget.ACTION_NEXT"
    const val ACTION_TOGGLE = "uts.sdk.modules.akBoxWidget.ACTION_TOGGLE"

    /** 抽卡小组件：单抽 / 混池十连 / 开新盒 */
    const val ACTION_GACHA_1 = "uts.sdk.modules.akBoxWidget.ACTION_GACHA_1"
    const val ACTION_GACHA_10 = "uts.sdk.modules.akBoxWidget.ACTION_GACHA_10"
    const val ACTION_GACHA_RESET = "uts.sdk.modules.akBoxWidget.ACTION_GACHA_RESET"
    /** 抽卡小组件：切换 单盒 / 混池 */
    const val ACTION_GACHA_MODE = "uts.sdk.modules.akBoxWidget.ACTION_GACHA_MODE"
    /** 抽卡小组件：上一盒 / 下一盒 */
    const val ACTION_GACHA_PREV = "uts.sdk.modules.akBoxWidget.ACTION_GACHA_PREV"
    const val ACTION_GACHA_NEXT = "uts.sdk.modules.akBoxWidget.ACTION_GACHA_NEXT"

    /** 盒号卡片：高度只有 2 行时，干员区分组翻页（第 1 组 ↔ 第 2 组） */
    const val ACTION_CHAR_NEXT = "uts.sdk.modules.akBoxWidget.ACTION_CHAR_NEXT"

    /** 卡片模式最多展示的干员数（两行 × 四列） */
    const val MAX_CHAR = 8

    /**
     * 干员区分组的一页干员数 = 一行四列。
     * 高度只有 2 行时第二行干员放不下，此时一屏只显示一页，
     * 由「换组」按钮在两页之间切换（见 AkWidgetViews.card 的 flip）。
     */
    const val CHARS_PER_PAGE = 4

    /** 头像解码边长（像素）。34dp @ xhdpi 约等于 68px，留到 96 保证高分屏不糊 */
    const val AVATAR_PX = 96

    /**
     * 请求码槽位，见 reqCode()。
     * 抽卡小组件用**独立的一段编码空间**（reqGachaCode），
     * 因为它多出 3 个入口，若沿用 0..9 的槽位会与 reqCode 的
     * `widgetId * 10 + slot` 进制发生跨实例串号。
     */
    private const val SLOT_HEADER = 1
    private const val SLOT_SEARCH = 2
    private const val SLOT_MODE = 3
    private const val SLOT_REFRESH = 4
    private const val SLOT_CARD = 5
    private const val SLOT_PREV = 6
    private const val SLOT_NEXT = 7
    private const val SLOT_EMPTY = 8
    private const val SLOT_LIST_TEMPLATE = 9

    /** 抽卡小组件的槽位（在 reqGachaCode 的独立空间里） */
    private const val G_SLOT_HEADER = 1
    private const val G_SLOT_DRAW1 = 2
    private const val G_SLOT_DRAW10 = 3
    private const val G_SLOT_RESET = 4
    private const val G_SLOT_IDLE = 5
    private const val G_SLOT_MODE = 6
    private const val G_SLOT_PREV = 7
    private const val G_SLOT_NEXT = 8

    /** 抽卡小组件请求码的基数，需大于 reqCode 的最大取值 */
    private const val GACHA_REQ_BASE = 100000

    /** 「干员翻组」请求码的基数（每个实例只要 1 个请求码，不需要槽位） */
    private const val CHAR_PAGE_REQ_BASE = 200000

    private const val PROVIDER_CLASS = "uts.sdk.modules.akBoxWidget.AkBoxWidgetProvider"
    private const val GACHA_PROVIDER_CLASS = "uts.sdk.modules.akBoxWidget.AkGachaWidgetProvider"
    private const val SERVICE_CLASS = "uts.sdk.modules.akBoxWidget.AkBoxRemoteViewsService"

    /** FLAG_MUTABLE = 1 shl 25 */
    private const val FLAG_MUTABLE = 0x02000000

    /** FLAG_IMMUTABLE = 1 shl 26 */
    private const val FLAG_IMMUTABLE = 0x04000000

    internal fun piFlags(mutable: Boolean): Int {
        var f = PendingIntent.FLAG_UPDATE_CURRENT
        if (Build.VERSION.SDK_INT >= 31) {
            f = f or if (mutable) FLAG_MUTABLE else FLAG_IMMUTABLE
        }
        return f
    }

    internal fun providerComponent(ctx: Context): android.content.ComponentName =
        android.content.ComponentName(ctx.packageName, PROVIDER_CLASS)

    /** 抽卡小组件的 Provider 组件 */
    internal fun gachaProviderComponent(ctx: Context): android.content.ComponentName =
        android.content.ComponentName(ctx.packageName, GACHA_PROVIDER_CLASS)

    /**
     * 探测 uni-app 的启动 Activity。
     * 用显式组件而不是纯隐式 scheme，好处是即便 scheme 未注册也一定能唤起 App。
     * 若类名在后续版本变化，会自动回退为「隐式 + setPackage」的方式。
     */
    private fun entryClass(): Class<*>? {
        val candidates = arrayOf(
            "io.dcloud.PandoraEntryActivity",
            "io.dcloud.PandoraEntry"
        )
        for (name in candidates) {
            try {
                return Class.forName(name)
            } catch (t: Throwable) {
                // 继续尝试下一个候选
            }
        }
        return null
    }

    /** 请求码：实例 id × 10 + 槽位，保证「同实例不同按钮」「不同实例同一按钮」都不冲突 */
    internal fun reqCode(widgetId: Int, slot: Int): Int = widgetId * 10 + slot

    internal fun reqHeader(widgetId: Int): Int = reqCode(widgetId, SLOT_HEADER)
    internal fun reqSearch(widgetId: Int): Int = reqCode(widgetId, SLOT_SEARCH)
    internal fun reqMode(widgetId: Int): Int = reqCode(widgetId, SLOT_MODE)
    internal fun reqRefresh(widgetId: Int): Int = reqCode(widgetId, SLOT_REFRESH)
    internal fun reqCard(widgetId: Int): Int = reqCode(widgetId, SLOT_CARD)
    internal fun reqPrev(widgetId: Int): Int = reqCode(widgetId, SLOT_PREV)
    internal fun reqNext(widgetId: Int): Int = reqCode(widgetId, SLOT_NEXT)
    internal fun reqEmpty(widgetId: Int): Int = reqCode(widgetId, SLOT_EMPTY)
    internal fun reqListTemplate(widgetId: Int): Int = reqCode(widgetId, SLOT_LIST_TEMPLATE)

    /**
     * 抽卡小组件的请求码。同样保证「同实例不同按钮」「不同实例同一按钮」都不冲突，
     * 只是换到独立的一段编码空间，避免和上面的 0..9 槽位进位冲突。
     */
    internal fun reqGachaCode(widgetId: Int, slot: Int): Int =
        GACHA_REQ_BASE + widgetId * 10 + slot

    internal fun reqGachaHeader(widgetId: Int): Int = reqGachaCode(widgetId, G_SLOT_HEADER)
    internal fun reqGacha1(widgetId: Int): Int = reqGachaCode(widgetId, G_SLOT_DRAW1)
    internal fun reqGacha10(widgetId: Int): Int = reqGachaCode(widgetId, G_SLOT_DRAW10)
    internal fun reqGachaReset(widgetId: Int): Int = reqGachaCode(widgetId, G_SLOT_RESET)
    internal fun reqGachaIdle(widgetId: Int): Int = reqGachaCode(widgetId, G_SLOT_IDLE)
    internal fun reqGachaMode(widgetId: Int): Int = reqGachaCode(widgetId, G_SLOT_MODE)
    internal fun reqGachaPrev(widgetId: Int): Int = reqGachaCode(widgetId, G_SLOT_PREV)
    internal fun reqGachaNext(widgetId: Int): Int = reqGachaCode(widgetId, G_SLOT_NEXT)

    /**
     * 点抽卡组件的标题 / 空态 → 打开 App 的「模拟抽卡」页。
     * 用 title 槽位即可，但标题本身没绑点击，所以单独给一个不冲突的槽位。
     */
    internal fun reqGachaDetail(widgetId: Int): Int = reqGachaCode(widgetId, G_SLOT_HEADER)

    /** 干员翻组的请求码（每个实例只有一个，所以直接 widgetId 即可） */
    internal fun reqCharNext(widgetId: Int): Int = CHAR_PAGE_REQ_BASE + widgetId

    internal fun boxUri(boxId: String): String =
        URI_HOME + "?boxId=" + Uri.encode(boxId)

    /** 点抽卡小组件标题 → 打开 App 的「模拟抽卡」页 */
    internal fun gachaUri(): String = actionUri("gacha")

    /** 通用动作 URI，App 侧 handleSchemeArgs 按 action 分发（目前用 search） */
    internal fun actionUri(action: String): String =
        URI_HOME + "?action=" + Uri.encode(action)

    /**
     * 构造唤起 App 的 Intent。
     * @param uri 传 null 时用作「模板」——模板必须不带 data，理由见文件头注释
     */
    internal fun launchIntent(ctx: Context, uri: String?): Intent {
        val i = Intent(Intent.ACTION_VIEW)
        if (!uri.isNullOrEmpty()) {
            i.data = Uri.parse(uri)
        }
        i.setPackage(ctx.packageName)
        val cls = entryClass()
        if (cls != null) {
            i.setClass(ctx, cls)
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        return i
    }

    /**
     * 指向**盒号** Provider 的广播 Intent；带上 appWidgetId 以便只更新被点的那一个。
     *
     * ⚠️ 名字刻意带 box：抽卡小组件的按钮必须走 gachaIntent()。
     * 历史上这里只有一个笼统的 providerIntent()，抽卡按钮误用它 →
     * 广播打到盒号 Provider → 盒号 onReceive 不认 ACTION_GACHA_* → 静默丢弃，
     * 表现为「点单抽/十连/重置毫无反应」。改名后调用点一眼可辨，不会再犯。
     */
    internal fun boxIntent(ctx: Context, action: String, widgetId: Int): Intent =
        providerIntentFor(ctx, AkBoxWidgetProvider::class.java, action, widgetId)

    /** 指向**抽卡** Provider 的广播 Intent */
    internal fun gachaIntent(ctx: Context, action: String, widgetId: Int): Intent =
        providerIntentFor(ctx, AkGachaWidgetProvider::class.java, action, widgetId)

    /**
     * 组件必须写死成显式 Component，否则一个 Provider 的广播会被另一个也收到。
     * （两个 Provider 都注册了 APPWIDGET_UPDATE，隐式广播会一起触发。）
     */
    private fun providerIntentFor(ctx: Context, cls: Class<*>, action: String, widgetId: Int): Intent {
        val i = Intent(ctx, cls)
        i.action = action
        i.putExtra(android.appwidget.AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
        return i
    }

    /**
     * 安装「头像下载完成 → 重绘」的回调。
     *
     * 两个小组件共用同一个 AkWidgetImageLoader，而 onReady 只有一个槽位，
     * 所以必须由这里统一安装，回调里把两个 Provider 一起刷新；
     * 若各自去覆盖 onReady，后安装的那个会把前一个顶掉（表现为另一个组件永远停在占位图）。
     */
    internal fun installImageHook() {
        AkWidgetImageLoader.onReady = { c ->
            try {
                AkBoxWidgetProvider.refreshAll(c)
            } catch (t: Throwable) {
            }
            try {
                AkGachaWidgetProvider.refreshAll(c)
            } catch (t: Throwable) {
            }
        }
    }

    internal fun listId(ctx: Context): Int = AkWidgetRes.id(ctx, "ak_widget_list")

    /** 构造单个列表项（列表模式）的 RemoteViews */
    internal fun buildItem(ctx: Context, item: AkWidgetItem): RemoteViews {
        val rv = RemoteViews(ctx.packageName, AkWidgetRes.layout(ctx, "ak_box_widget_item"))

        rv.setTextViewText(AkWidgetRes.id(ctx, "ak_widget_item_title"), item.title)
        rv.setTextViewText(AkWidgetRes.id(ctx, "ak_widget_item_sub"), item.sub)

        val badgeId = AkWidgetRes.id(ctx, "ak_widget_item_badge")
        if (badgeId != 0) {
            if (item.badge.isNotEmpty()) {
                rv.setTextViewText(badgeId, item.badge)
                rv.setViewVisibility(badgeId, View.VISIBLE)
            } else {
                rv.setViewVisibility(badgeId, View.GONE)
            }
        }

        // 逐项点击参数：只放 data，由 fillIn 补到模板 Intent 上
        val rootId = AkWidgetRes.id(ctx, "ak_widget_item_root")
        if (rootId != 0) {
            val fill = Intent()
            fill.data = Uri.parse(boxUri(item.id))
            rv.setOnClickFillInIntent(rootId, fill)
        }
        return rv
    }

    /** 读取列表适配器的 Intent（每个 widget 实例要带上自己的 id） */
    internal fun adapterIntent(ctx: Context, widgetId: Int): Intent {
        val i = Intent()
        i.setClassName(ctx.packageName, SERVICE_CLASS)
        i.putExtra(android.appwidget.AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
        // data 必须唯一，否则多个 widget 会共用同一个工厂实例
        i.data = Uri.parse("akpassport://adapter/" + widgetId)
        return i
    }

    /** 时间戳 -> "HH:mm" */
    internal fun hhmm(ts: Long): String {
        if (ts <= 0L) return ""
        return try {
            val fmt = java.text.SimpleDateFormat("HH:mm", java.util.Locale.getDefault())
            fmt.format(java.util.Date(ts))
        } catch (t: Throwable) {
            ""
        }
    }
}
