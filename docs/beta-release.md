# 测试版 / 正式版出包说明

三端统一由 GitHub Actions 出包，不再每次手工开 HBuilderX / 本机 `release.sh` / 本机 `macos/build.sh`。

## 一、 工作流

| 工作流 | 触发 | 产物 |
|---|---|---|
| `release.yml` | 推送 `v*` tag（或手动 `workflow_dispatch`） | Windows zip + Setup.exe；macOS `.app` zip；Android apk（优先离线打包，失败自动回退云打包；需按 [android-offline-build.md](android-offline-build.md) 配置） |
| `promote-release.yml` | 手动 `workflow_dispatch` | 把已验证的测试版 Release 附件原样转成正式版 Release |

### tag 规则（版本号必须一致）

- 正式版：`v1.50.57` → Release 为正式版
- 测试版：`v1.50.57-beta.1` → Release 标为 prerelease（测试版）
- 构建前 `prepare` 任务会校验：**tag 的基础版本 = `manifest.json versionName` = Windows `.csproj <Version>`**，不一致直接失败。
- macOS 用独立版本号（`macos/Info.plist` 的 `CFBundleShortVersionString`，当前 `0.5.x`），产物名 `Arknights-Authorization-Mac-<mac版本>-macOS.zip`，
  macOS 客户端按资产名里的版本号判断更新；打 tag 前也要顺手递增 `CFBundleShortVersionString` / `CFBundleVersion`。
- 同一个基础版本只建议出一轮测试版；要发 `-beta.2` 就把 manifest + csproj（以及 macOS 的 Info.plist）一起升到下一个版本（如 `1.50.57` / macOS `0.5.2`），再打 `v1.50.57-beta.1`。
  原因：包内真实版本号始终是干净的 `1.50.x` / `0.5.x`（方便测试版晋升正式版时不改包、不触发循环更新），
  同版本号的 `-beta.2` 对已装该版本的设备不会判为“更新”。

### 测试版 → 正式版

1. 推 `v1.50.57-beta.1`，CI 产出 prerelease Release（测试人员在设置里打开「接受测试版更新」即可收到）。
2. 验证可用后，在 Actions 手动运行 **Promote Beta to Stable**：
   - `beta_tag` = `v1.50.57-beta.1`
   - `stable_tag` = `v1.50.57`
3. 工作流把测试版 Release 的附件原样挂到 `v1.50.57` 正式版下（不重新打包，测过哪版就发哪版），并删除旧测试版 Release 与 tag。
4. 正式用户下次检查更新即收到 `v1.50.57`。

## 二、必需的 GitHub Secrets

在仓库 **Settings → Secrets and variables → Actions** 添加（值只存在 GitHub，不写入仓库）：

| Secret | 用途 |
|---|---|
| `AKPASSPORT_KC_MAIN` | 方舟包知晓云 ClientID（构建时注入 Windows/macOS 产物） |
| `AKPASSPORT_KC_ENDS` | 终末地包知晓云 ClientID |
| `DCLOUD_USERNAME` | DCloud 账号（HBuilderX CLI 云打包必须登录） |
| `DCLOUD_PASSWORD` | DCloud 账号密码 |
| `ANDROID_KEYSTORE_BASE64` | Android 自有证书 keystore 的 base64（`base64 -w0 xxx.keystore`） |
| `ANDROID_KEYSTORE_PASSWORD` | keystore 库密码（storePassword） |
| `ANDROID_CERT_PASSWORD` | 证书别名密码（certpassword，通常与库密码相同） |
| `ANDROID_CERT_ALIAS` | 证书别名，例如 `1`（不填默认取 `1`） |

- **Android 先离线打包、失败再云打包**：
  - `android_offline` 优先执行，需要额外配置 `ANDROID_OFFLINE_APPKEY`（Secret）与
    `ANDROID_OFFLINE_SDK_URL`（Variable，DCloud 离线 SDK zip 直链），详见 [android-offline-build.md](android-offline-build.md)。
  - 离线打包失败或未配置时，`android` 云打包任务自动接手；云打包也没配
    `DCLOUD_USERNAME` / `DCLOUD_PASSWORD` / `ANDROID_KEYSTORE_BASE64` 则输出 notice 并跳过，
    Windows + macOS 照常发布。
- HBuilderX Linux CLI 默认下载 5.39 正式版；如需换版本，新增仓库变量 `HBUILDERX_CLI_URL` 覆盖。
- keystore 文件本身**不要**提交进仓库；只在本地保存，或编码后放 Secret。

## 三、各端“接受测试版更新”开关

三端共用同一个存储键 `acceptBetaUpdate`（默认关）：

- **Android**：设置 → 版本更新 → 「接受测试版更新」
- **Windows**：设置（原生）→ 窗口与启动 → 「接受测试版更新」
- **macOS**：设置（原生）→ 窗口 → 「接受测试版更新」

关闭时只匹配 GitHub 非 prerelease 版本；打开时 prerelease 也参与版本比较。
