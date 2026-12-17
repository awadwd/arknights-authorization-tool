package uts.sdk.modules.akBoxWidget

import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import android.widget.RemoteViewsService

/**
 * 列表数据源服务。
 *
 * 必须满足两个条件系统才会绑定，否则小组件会一直停在加载态：
 *   1. manifest 中声明 android:permission="android.permission.BIND_REMOTEVIEWS"
 *   2. RemoteViewsService 的子类，并通过 RemoteViews.setRemoteAdapter 关联
 */
class AkBoxRemoteViewsService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory {
        return AkBoxRemoteViewsFactory(applicationContext)
    }
}

/**
 * 工厂。onDataSetChanged 由系统在需要取数时调用，
 * 这里每次重新读一遍 SharedPreferences，保证点击「刷新」后立刻能看到新数据。
 */
class AkBoxRemoteViewsFactory(private val ctx: Context) : RemoteViewsService.RemoteViewsFactory {

    private var items: List<AkWidgetItem> = emptyList()

    override fun onCreate() {
        reload()
    }

    override fun onDataSetChanged() {
        reload()
    }

    override fun onDestroy() {
        items = emptyList()
    }

    private fun reload() {
        items = try {
            AkBoxWidgetStore.parse(AkBoxWidgetStore.rawJson(ctx)).items
        } catch (t: Throwable) {
            emptyList()
        }
    }

    override fun getCount(): Int = items.size

    override fun getViewAt(position: Int): RemoteViews? {
        if (position < 0 || position >= items.size) return null
        return try {
            AkWidgetRender.buildItem(ctx, items[position])
        } catch (t: Throwable) {
            null
        }
    }

    override fun getLoadingView(): RemoteViews? = null

    override fun getViewTypeCount(): Int = 1

    override fun getItemId(position: Int): Long = position.toLong()

    override fun hasStableIds(): Boolean = false
}
