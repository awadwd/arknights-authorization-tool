// utils/buildVersion.js
//
// 构建时注入的完整发布版本号（含预发布后缀，例如 "1.50.59-beta5"）。
// 发布工作流（.github/workflows/release.yml）在 Android 构建前会按本次 tag 覆盖本文件；
// 本地开发 / 未经过工作流构建时保持空串，appUpdate.js 会退回读 plus.runtime.version。
//
// 为什么需要它：manifest.json 的 versionName 按发布约定只写基础版本（1.50.59），
// 同基础版本的不同 beta 包在设备上读到的版本号完全一样，没法判断 beta1 → beta5。
// 构建时把完整 tag 写进来，客户端才知道自己到底是哪一个 beta。
export const BUILD_VERSION = "";
