# ak-box-widget · 桌面小组件（盒号 + 模拟抽卡）

Android 桌面小组件，含**两个独立的** AppWidgetProvider：

| 组件 | Provider | 说明 |
|---|---|---|
| 通行证盒号 | `AkBoxWidgetProvider` | 展示盒号卡片/列表，点击直达盒号详情页 |
| 模拟抽卡 | `AkGachaWidgetProvider` | 在桌面上抽卡：单盒（无放回顺序）/ 混池（有放回随机）、十连、开新盒、盈亏 |

两者共用同一份盒号 payload 与同一个头像缓存，但桌面入口、实例状态彼此独立。
抽卡组件在桌面产生的记录会写进一份原生日志，App 回到前台时由 JS 合并进页面的
抽卡历史 / 盈亏 / 盒进度（见 `utils/boxWidget.js` 的 `drainGachaJournal()`）。

- 详细集成与排障说明见：项目根目录 `docs/android-widget-guide.md`
- 技术路线：UTS 插件 + Kotlin 原生混编（无需 Android Studio，随云打包编译）

## 快速接入

```js
import boxWidget from '@/utils/boxWidget.js'

boxWidget.syncNow(true)              // 推送盒号 + 完整卡池到小组件
boxWidget.requestPinWidget()         // 把「盒号」组件固定到桌面
boxWidget.requestPinGachaWidget()    // 把「模拟抽卡」组件固定到桌面
boxWidget.handleSchemeArgs(args)     // 处理 scheme 启动参数
boxWidget.drainGachaJournal()        // 桌面抽卡记录 -> 页面历史 / 盈亏（App onShow 调用）
```

## 三个硬约束

1. **包名三统一**：`AndroidManifest.xml` 的 `package`、所有 `.kt` 的 `package` 均为 `uts.sdk.modules.akBoxWidget`。
2. **改 `.kt` / `res/` / `AndroidManifest.xml` / `config.json` 后必须重打自定义基座**；只改 JS/Vue 不需要。
3. **RemoteViews 只能用白名单控件**（LinearLayout / TextView / ImageView / ListView 等），禁止 `<View>` 与自定义 View。
4. **调用方的 `.js` / `.vue` 里只能用 `APP-PLUS` 做条件编译**
   `APP-ANDROID` / `APP-IOS` 在 uni-app（非 uni-app x）项目中**只在 `.uts` 文件内生效**，这是官方明确规定。
   写进 `.js` / `.vue` 会被判为「未知平台」→ `#ifdef` 里的代码被丢弃、`#ifndef` 里的被保留，**编译不报错但功能静默失效**。
   要区分 Android 与 iOS，请用 `uni.getSystemInfoSync().platform`。

> ⚠️ `package.json` 里 `uni_modules.treeShaking` 必须显式设为 `false`。
> 该字段默认 `true`（需要摇树）= 调用方没引用就不打包；`import` 一旦被条件编译裁掉，插件会被整包移除。

## 目录

```
utssdk/
├── interface.uts                  类型契约
├── index.uts                      统一导出（非 Android 平台为空实现）
└── app-android/
    ├── config.json                minSdkVersion 21
    ├── AndroidManifest.xml        receiver + service 声明
    ├── index.uts                  Kotlin 桥接
    ├── AkBoxWidgetNative.kt       UTS 入口
    ├── AkBoxWidgetProvider.kt     盒号组件主体
    ├── AkGachaWidgetProvider.kt   抽卡组件主体（抽卡 / 十连 / 开新盒 / 切模式 / 翻盒）
    ├── AkBoxWidgetStore.kt        盒号数据与卡片状态
    ├── AkGachaStore.kt            卡池 / 单盒进度 / 盈亏 / 回写日志
    ├── AkBoxRemoteViewsService.kt 列表数据源
    ├── AkWidgetViews.kt           视图装配（含 buildGacha）
    ├── AkWidgetRender.kt          渲染与跳转
    ├── AkWidgetRes.kt             资源 ID 运行时解析
    ├── AkWidgetImageLoader.kt     头像下载 + 圆形裁切 + 精炼外圈
    ├── AkWidgetFallback.kt        网络兜底（含 gacha 段）
    └── res/                       布局 / 配色 / 组件元信息
```
