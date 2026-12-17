# Android 离线打包（优先）与云打包回退

`.github/workflows/release.yml` 里 Android 现在是两条通道：

1. **`android_offline`（优先）**：GitHub runner 上用 HBuilderX CLI 生成 App 本地打包资源，
   再下载 DCloud Android 离线 SDK，在离线工程里注入资源/图标/权限/AppKey/签名，用 Gradle 出 APK。
2. **`android`（云打包，回退）**：仅当 `android_offline` 失败或未配置时自动运行；
   离线成功时该任务会被跳过，因此两者不会重复上传同名 artifact。

两条通道产物同名：`Arknights-Authorization-Android-<版本>.apk`。
当前离线构建成功前会先输出 `aapt2 dump badging` 与 `apksigner verify --print-certs` 并校验：

- 包名必须是 `com.ArknightsAuthorizationSeries`
- `versionName` / `versionCode` 必须与 `manifest.json` 一致

## 一次性准备（需要你在网页上操作）

### 1. 下载 DCloud Android 离线 SDK

- 版本必须与工作流里的 HBuilderX 一致：`5.39.2026120809`
- 下载页：<https://nativesupport.dcloud.net.cn/AppDocs/download/android.html>
  （正式版对应的百度网盘 / 和彩云链接，文件约 300MB，解压后含 `HBuilder-Integrate-AS` 与 `SDK/`）
- 把 zip 放到一个 CI 能直接下载的 HTTPS 直链上，然后二选一配置：
  - 仓库 **Settings → Secrets and variables → Actions → Variables** 新增 `ANDROID_OFFLINE_SDK_URL`（推荐）
  - 或同路径 **Secrets** 新增 `ANDROID_OFFLINE_SDK_URL`
- 可选配置：
  - Variable `ANDROID_OFFLINE_SDK_KEY`：SDK 缓存键，默认 `5.39.2026120809`；**升级 SDK 时一定要改这个值**（例如 `5.39.2026120809-v2`），否则会命中旧缓存。
  - Secret `ANDROID_OFFLINE_SDK_TOKEN`：若 SDK 放在私有 GitHub Release 资产等需要鉴权的地方，工作流会带 `Authorization: Bearer <token>` 下载。

> 注意：网盘的分享页链接（`pan.baidu.com/s/...`、`yun.139.com/...`）不是直链，CI 里无法直接下载；
> 需要转存到 GitHub Release 资产 / 对象存储 / 自有服务器等能直接 `curl` 的地址。
> 仓库是公开仓库，往 Release 放 SDK 前请自行确认是否符合 DCloud SDK 的再分发许可。

### 2. 申请 Android 离线 AppKey

登录 <https://dev.dcloud.net.cn> → 应用管理 → 打开 AppID 为 `__UNI__0E47E24` 的应用 →
各平台信息 → 添加/查看 **Android 离线 AppKey**，填写：

| 项 | 值 |
|---|---|
| AppID | `__UNI__0E47E24` |
| 包名 | `com.ArknightsAuthorizationSeries` |
| 签名 SHA1 | `23:EA:73:2F:02:53:1B:C0:93:80:E0:3D:BA:6E:02:BD:19:AC:52:52` |

SHA1 来自现有 Android 签名证书（别名 `1`）。
如证书更换，需要重新申请 AppKey 并重算 SHA1。

申请到的 AppKey 存为仓库 Secret：`ANDROID_OFFLINE_APPKEY`。

> AppKey 必须与 AppID + 包名 + 签名证书三者严格匹配，否则 App 启动会弹
> “未配置 AppKey 或配置错误”。

### 3. 复用的现有 Secrets

以下已有 Secrets 离线任务会继续使用，无需新增：

- `ANDROID_KEYSTORE_BASE64`（keystore 文件的单行 base64）
- `ANDROID_KEYSTORE_PASSWORD`、`ANDROID_CERT_PASSWORD`、`ANDROID_CERT_ALIAS`（默认 `1`）
- `DCLOUD_USERNAME`、`DCLOUD_PASSWORD`（HBuilderX 登录用，CLI 生成本地资源需要）

## 工作流内部步骤

1. `cli publish --platform APP --type appResource --project <repo>` 生成 App 本地打包资源
   （依次尝试 `APP` / `app-android` / `app_android` 平台参数，自动查找 `app-config.js` 所在目录）。
2. 下载并解压离线 SDK（解压脚本兼容 Windows 中文 GBK 文件名），缓存到 Actions cache。
3. `scripts/android_offline_pack.py prepare`：
   - 复制 SDK 的 `HBuilder-Integrate-AS` 模板工程
   - 复制资源到 `assets/apps/__UNI__0E47E24/www`
   - 写入 `dcloud_control.xml`、`strings.xml`、应用图标、`dcloud_appkey`
   - 从 `manifest.json` 注入 Android 权限与 `akpassport` scheme
   - 追加 Gradle 配置：包名、版本号、签名（密码只从环境变量读取，不落盘/不入库）
4. `./gradlew :simpleDemo:assembleRelease` 出包，校验包名/版本/签名，上传 artifact。

## 排查

- **离线打包未配置 / 被跳过**：看 `android_offline` 的 `检查离线打包配置` 步骤的 notice，
  它会列出缺少的 Secret/Variable 名称，然后云打包仍会自动接手。
- **SDK 压缩包异常小**：`ANDROID_OFFLINE_SDK_URL` 指向了网盘网页而不是 zip 直链。
- **gradle 失败**：优先看日志里模板本身的 `compileSdk` / AGP / Gradle 版本要求；
  `HBuilder-Integrate-AS` 与离线 SDK 是配套的，不要手工改 SDK 里的文件，改本仓库脚本即可。
- **App 启动提示 AppKey 配置错误**：检查 AppID、包名、`ANDROID_OFFLINE_APPKEY`、
  证书 SHA1 与 `ANDROID_KEYSTORE_BASE64` 是否为同一套签名证书。
