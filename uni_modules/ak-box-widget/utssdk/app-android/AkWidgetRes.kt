package uts.sdk.modules.akBoxWidget

import android.content.Context

/**
 * 资源 ID 运行时解析。
 *
 * 刻意不引用 R 类：UTS 编译器对 R 类的生成与包名强绑定，实践中经常出现
 * 「找不到名称 R」/「FileNotFoundException: R$id.class」。
 * getIdentifier 完全绕开该问题，代价只是一次哈希查找（结果按名缓存）。
 */
internal object AkWidgetRes {

    private val cache = HashMap<String, Int>()

    private fun find(ctx: Context, name: String, type: String): Int {
        val key = type + "/" + name
        cache[key]?.let { if (it != 0) return it }
        val rid = try {
            ctx.resources.getIdentifier(name, type, ctx.packageName)
        } catch (t: Throwable) {
            0
        }
        if (rid != 0) cache[key] = rid
        return rid
    }

    fun id(ctx: Context, name: String): Int = find(ctx, name, "id")
    fun layout(ctx: Context, name: String): Int = find(ctx, name, "layout")
    fun drawable(ctx: Context, name: String): Int = find(ctx, name, "drawable")
    fun color(ctx: Context, name: String): Int = find(ctx, name, "color")
    fun string(ctx: Context, name: String): Int = find(ctx, name, "string")
}
