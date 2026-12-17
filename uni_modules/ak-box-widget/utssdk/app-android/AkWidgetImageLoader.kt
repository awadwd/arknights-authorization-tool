package uts.sdk.modules.akBoxWidget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Shader
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * 小组件头像加载器。
 *
 * 为什么不用 setImageViewUri / 第三方图片库：
 *   - RemoteViews 的 ImageView 只接受 Bitmap、资源 ID 或 content:// URI，
 *     直接塞 http URL 不会显示（宿主进程没有网络加载能力）；
 *   - 引 Glide/Coil 会显著增大基座，而这里的需求只有「下载 + 缩放 + 圆形裁切」。
 *
 * 三级缓存：内存 LRU -> 磁盘（cacheDir）-> 网络。
 * 网络下载放在后台线程池，完成后去抖（400ms）回调一次重绘，
 * 这样一屏 8 个头像只会触发一次 updateAppWidget，而不是 8 次。
 *
 * 失败节流：同一个 URL 6 小时内只重试一次，避免离线时反复发起请求把电池耗光。
 */
internal object AkWidgetImageLoader {

    private const val TIMEOUT_MS = 12000
    private const val FAIL_RETRY_MS = 6L * 60L * 60L * 1000L
    private const val CACHE_DIR = "ak_widget_img"
    private const val MAX_MEM_BYTES = 6 * 1024 * 1024
    private const val REFRESH_DEBOUNCE_MS = 400L

    /** 有图片下载完成时的回调，由 Provider 注入（传入的是 applicationContext） */
    @Volatile
    var onReady: ((Context) -> Unit)? = null

    private val mem = object : LruCache<String, Bitmap>(MAX_MEM_BYTES) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount
    }

    private val pending = ConcurrentHashMap<String, Boolean>()
    private val failedAt = ConcurrentHashMap<String, Long>()
    private val pool = Executors.newFixedThreadPool(3)
    private val main = Handler(Looper.getMainLooper())

    @Volatile
    private var appCtx: Context? = null

    private var refreshPosted = false

    private val refreshTask = Runnable {
        refreshPosted = false
        val c = appCtx ?: return@Runnable
        try {
            onReady?.invoke(c)
        } catch (t: Throwable) {
            // 重绘失败不影响缓存
        }
    }

    /**
     * 同步取图：只有内存/磁盘命中才返回 Bitmap，否则返回 null 并提交后台下载。
     * 返回 null 时调用方应该显示占位图，等下载完成后会收到 onReady 回调再重绘。
     */
    /**
     * 同步取图：只有内存/磁盘命中才返回 Bitmap，否则返回 null 并提交后台下载。
     * 返回 null 时调用方应该显示占位图，等下载完成后会收到 onReady 回调再重绘。
     *
     * @param ringColor 外圈颜色（0 = 不画）。用于表达抽卡结果的精炼等级：
     *                  淡白圈 = 精一，金圈 = 精二。
     *                  **刻意不用 RemoteViews + setBackgroundResource 换背景**：
     *                  该方法在部分 ROM 上会抛 ActionException（组件直接显示「加载失败」），
     *                  画进位图则完全没有这个风险，且圆环能精确贴合圆形裁切。
     * @param ringPx    外圈粗细（像素）。由调用方按屏幕密度换算（约 1.5dp）。
     */
    fun cached(ctx: Context, url: String, px: Int, ringColor: Int = 0, ringPx: Int = 0): Bitmap? {
        if (url.isEmpty() || px <= 0) return null
        appCtx = ctx.applicationContext

        val k = key(url, px, ringColor, ringPx)
        mem.get(k)?.let { return it }

        val f = diskFile(ctx, url, px, ringColor, ringPx)
        if (f.exists()) {
            val b = decodeFile(f, px)
            if (b != null) {
                mem.put(k, b)
                return b
            }
            // 文件损坏或解不出来，删掉重下
            try {
                f.delete()
            } catch (t: Throwable) {
            }
        }

        fetch(ctx, url, px, ringColor, ringPx)
        return null
    }

    private fun fetch(ctx: Context, url: String, px: Int, ringColor: Int, ringPx: Int) {
        val k = key(url, px, ringColor, ringPx)
        if (pending.putIfAbsent(k, true) != null) return

        val last = failedAt[url] ?: 0L
        if (last > 0L && System.currentTimeMillis() - last < FAIL_RETRY_MS) {
            pending.remove(k)
            return
        }

        val app = ctx.applicationContext
        try {
            pool.execute {
                var ok = false
                try {
                    val bytes = httpGet(url)
                    if (bytes != null) {
                        val bmp = circular(bytes, px, ringColor, ringPx)
                        if (bmp != null) {
                            mem.put(k, bmp)
                            writeDisk(diskFile(app, url, px, ringColor, ringPx), bmp)
                            ok = true
                        }
                    }
                } catch (t: Throwable) {
                    ok = false
                } finally {
                    pending.remove(k)
                }

                if (ok) {
                    failedAt.remove(url)
                    scheduleRefresh()
                } else {
                    failedAt[url] = System.currentTimeMillis()
                }
            }
        } catch (t: Throwable) {
            // 线程池已满/已关闭：退化为不加载图片，页面上仍是占位图
            pending.remove(k)
        }
    }

    private fun scheduleRefresh() {
        if (refreshPosted) return
        refreshPosted = true
        try {
            main.postDelayed(refreshTask, REFRESH_DEBOUNCE_MS)
        } catch (t: Throwable) {
            refreshPosted = false
        }
    }

    // ---------------- 网络 ----------------

    private fun httpGet(url: String): ByteArray? {
        var c: HttpURLConnection? = null
        return try {
            val u = URL(url).openConnection() as HttpURLConnection
            c = u
            u.connectTimeout = TIMEOUT_MS
            u.readTimeout = TIMEOUT_MS
            u.instanceFollowRedirects = true
            u.requestMethod = "GET"
            u.setRequestProperty("User-Agent", "ak-box-widget")
            // 刻意不设置 Accept-Encoding：交给 HttpURLConnection 透明解压 gzip
            if (u.responseCode != 200) {
                null
            } else {
                val body = u.inputStream.use { it.readBytes() }
                if (body.size < 64) null else body
            }
        } catch (t: Throwable) {
            null
        } finally {
            try {
                c?.disconnect()
            } catch (t: Throwable) {
            }
        }
    }

    // ---------------- 解码与裁切 ----------------

    private fun decodeFile(f: File, px: Int): Bitmap? {
        return try {
            val bounds = BitmapFactory.Options()
            bounds.inJustDecodeBounds = true
            BitmapFactory.decodeFile(f.absolutePath, bounds)
            val opts = BitmapFactory.Options()
            opts.inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, px)
            opts.inPreferredConfig = Bitmap.Config.RGB_565
            BitmapFactory.decodeFile(f.absolutePath, opts)
        } catch (t: Throwable) {
            null
        }
    }

    private fun decodeBytes(bytes: ByteArray, px: Int): Bitmap? {
        return try {
            val bounds = BitmapFactory.Options()
            bounds.inJustDecodeBounds = true
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
            val opts = BitmapFactory.Options()
            opts.inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, px)
            opts.inPreferredConfig = Bitmap.Config.RGB_565
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
        } catch (t: Throwable) {
            null
        }
    }

    /** 只要保证解码后仍然 >= 目标像素即可，多留一倍余量给圆形裁切 */
    private fun sampleSize(w: Int, h: Int, px: Int): Int {
        var sample = 1
        if (w <= 0 || h <= 0) return 1
        val target = px * 2
        while (w / (sample * 2) >= target && h / (sample * 2) >= target) {
            sample *= 2
        }
        return sample
    }

    /**
     * 中心方形裁切 + 圆形遮罩，输出 px × px 的 ARGB 位图。
     * ringColor != 0 时再在圆内沿画一圈描边（精炼等级标识）。
     */
    private fun circular(bytes: ByteArray, px: Int, ringColor: Int, ringPx: Int): Bitmap? {
        val src = decodeBytes(bytes, px) ?: return null
        try {
            val side = Math.min(src.width, src.height)
            if (side <= 0) return null

            val out = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(out)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG)
            paint.isFilterBitmap = true

            val sx = (src.width - side) / 2
            val sy = (src.height - side) / 2

            val shader = BitmapShader(src, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
            val scale = px.toFloat() / side.toFloat()
            val m = Matrix()
            m.setScale(scale, scale)
            m.postTranslate(-sx * scale, -sy * scale)
            shader.setLocalMatrix(m)
            paint.shader = shader

            val r = px / 2f
            canvas.drawCircle(r, r, r, paint)

            // 外圈：描边居中于半径，所以圆心半径要内缩 stroke/2，整圈才落在位图内
            if (ringColor != 0 && ringPx > 0) {
                val ring = Paint(Paint.ANTI_ALIAS_FLAG)
                ring.style = Paint.Style.STROKE
                ring.strokeWidth = ringPx.toFloat()
                ring.color = ringColor
                canvas.drawCircle(r, r, r - ringPx / 2f, ring)
            }

            return out
        } catch (t: Throwable) {
            // 裁切失败时退化为「方形缩放图」，总比留白强（此路径不带外圈）
            return square(src, px)
        } finally {
            try {
                src.recycle()
            } catch (t: Throwable) {
            }
        }
    }

    private fun square(src: Bitmap, px: Int): Bitmap? {
        return try {
            val side = Math.min(src.width, src.height)
            if (side <= 0) return null
            val x = (src.width - side) / 2
            val y = (src.height - side) / 2
            val crop = Bitmap.createBitmap(src, x, y, side, side)
            val scaled = Bitmap.createScaledBitmap(crop, px, px, true)
            if (scaled !== crop) crop.recycle()
            scaled
        } catch (t: Throwable) {
            null
        }
    }

    // ---------------- 磁盘 ----------------

    /**
     * 磁盘文件名 = hash(url) + "_" + px + "_" + ringColor + "_" + ringPx。
     *
     * 必须把尺寸与外圈参数都编进文件名：磁盘上存的是**已经裁圆、缩放、描边好**的位图，
     * 盒号组件用 34dp(96px)、抽卡单抽用 52dp(168px)、十连用 30dp(96px)+金圈，
     * 若共用同一个文件，先落盘的那个版本会被另外几个直接拿去用 → 糊，或圈色不对。
     */
    private fun diskFile(ctx: Context, url: String, px: Int, ringColor: Int, ringPx: Int): File =
        File(
            File(ctx.cacheDir, CACHE_DIR),
            hash(url) + "_" + px + "_" + ringColor + "_" + ringPx + ".png"
        )

    private fun writeDisk(f: File, bmp: Bitmap) {
        val tmp = File(f.absolutePath + ".tmp")
        try {
            f.parentFile?.mkdirs()
            FileOutputStream(tmp).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
            if (!tmp.renameTo(f)) {
                try {
                    tmp.delete()
                } catch (t: Throwable) {
                }
            }
        } catch (t: Throwable) {
            try {
                tmp.delete()
            } catch (t2: Throwable) {
            }
        }
    }

    private fun key(url: String, px: Int, ringColor: Int, ringPx: Int): String =
        px.toString() + "|" + ringColor + "|" + ringPx + "|" + url

    private fun hash(s: String): String {
        return try {
            val md = java.security.MessageDigest.getInstance("MD5")
            val d = md.digest(s.toByteArray(Charsets.UTF_8))
            val sb = StringBuilder(d.size * 2)
            for (b in d) {
                val v = b.toInt() and 0xFF
                sb.append(Character.forDigit(v shr 4, 16))
                sb.append(Character.forDigit(v and 0x0F, 16))
            }
            sb.toString()
        } catch (t: Throwable) {
            Integer.toHexString(s.hashCode())
        }
    }
}
