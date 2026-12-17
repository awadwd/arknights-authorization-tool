# ak-haptic · 触感反馈（Haptic）

App 端的精细触感插件。**用于替换 `uni.vibrateShort()`**。

## 为什么需要它

`uni.vibrateShort()` 在 App 端 iOS 的底层实现是：

```
AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
```

**这就是「系统通知震动」本身** —— 所以「点一下按钮」和「来了一条通知」的手感完全一样，
用户很容易误以为收到了新消息。官方文档也明确写着「iOS 上只有长震动，没有短震动」，
`type`（light/medium/heavy）参数只在微信端生效，App 端 iOS 不提供细腻触感。

本插件用原生触感引擎替换它。

## 平台实现

| 平台 | 实现 | 手感 |
|---|---|---|
| iOS | `UISelectionFeedbackGenerator.selectionChanged()`（light）<br>`UIImpactFeedbackGenerator.impactOccurred()`（medium/heavy） | Taptic Engine 原生触感，与系统通知震动**完全不同** |
| Android | API 29+ → `VibrationEffect.createPredefined(EFFECT_TICK / EFFECT_CLICK / EFFECT_HEAVY_CLICK)`<br>API 26+ → `createOneShot(ms, DEFAULT_AMPLITUDE)`<br>更低 → `vibrate(ms)` | 系统预调「咔哒」感 |
| 微信小程序 | 由 `utils/haptic.js` 降级为 `uni.vibrateShort({ type })` | 微信会映射到 iOS Taptic，效果尚可 |
| H5 / 其它 | 静默忽略 | — |

## API

```ts
import { impact, prepare, isSupported } from '@/uni_modules/ak-haptic'

impact('light')    // 最轻：点击 / 选中 / 切换
impact('medium')   // 中等：进入编辑态 / 长按 / 落位
impact('heavy')    // 重：删除 / 危险操作
prepare()          // 空操作（见下方「预热为什么是空的」）
isSupported()      // 设备是否支持（Android 无马达 → false）
```

> 业务代码**不要直接 import 本插件**，统一走 `utils/haptic.js` —— 它负责多端降级与异常兜底。

## 强度映射细节

- iOS 侧为规避 Swift 枚举在 UTS 中的映射不确定性，统一使用**无参构造**
  （`UIImpactFeedbackGenerator()` 默认即 `.medium`），配合两种生成器组合出 light / medium 的差异。
  `heavy` 当前等同 `medium`。若后续需要真正的 rigid/heavy 手感，再单独接 `UIImpactFeedbackStyle` 并真机验证。
- Android 侧的 `EFFECT_TICK` / `EFFECT_CLICK` / `EFFECT_HEAVY_CLICK` 是系统预定义效果，
  由各 ROM 自行调校，比固定时长震动更接近原生手感。

## ⚠️ iOS 侧唯一的硬约束：不要用「模块级可空的原生对象」

云打包时踩过一次（Error code = -5000），**这套写法会让 Swift 编译直接失败**：

```ts
// ❌ 反例
let lightGen : UISelectionFeedbackGenerator | null = null   // 模块级
lightGen = new UISelectionFeedbackGenerator()
lightGen.prepare()
```

报错：

```
error: value of optional type 'UISelectionFeedbackGenerator?'
       must be unwrapped to refer to member 'prepare'
```

原因：UTS 把 `T | null` 的变量在 Swift 侧生成为 **Optional（`T?`）**，
而 Swift 不允许在 Optional 上直接取成员。

**正确写法**：原生对象一律「函数内创建 → 立即使用 → 用完即弃」，不保留跨调用的引用。
本插件现在就是这么写的，改 `utssdk/app-ios/index.uts` 时请勿退回去。

### 预热为什么是空的

`UIFeedbackGenerator.prepare()` 的预热价值要求生成器**常驻**（即模块级可空变量），
而上一条说明这个写法编不过。权衡后选择「编译期稳定」：
生成器在 `impact()` 内创建后立即 `prepare()` + 触发，只损失首次触发的几十毫秒，
用户不可感知。`prepare()` 因此保留为空实现，仅为对齐 Android 侧签名。

## 集成

1. 业务侧统一调用 `utils/haptic.js`：
   ```js
   import { haptic } from '@/utils/haptic.js'
   haptic('light')
   ```
2. **改了本插件里的任何 `.uts` / 配置 / manifest → 必须重打自定义基座**，否则不生效。
   （只改 JS / Vue 不需要重打）

## 排错

| 现象 | 原因 | 处理 |
|---|---|---|
| iOS 还是「通知式」长震 | 插件未生效，走了 `uni.vibrateShort` 兜底 | 确认已重打自定义基座；确认 `isSupported()` 返回 true |
| 完全无震动 | iOS 设备开了「静音/省电」或系统设置里关了「系统触感反馈」当 | 设置 → 声音与触感 → 系统触感反馈，打开 |
| Android 无震动 | 无马达 / 系统震动被关 | `isSupported()` 会返回 false，属正常降级 |
| 云打包 `Error code = -5000`，`value of optional type '...' must be unwrapped` | iOS 侧写了模块级的 `T \| null` 原生对象 | 改成函数内创建、用完即弃（见上方硬约束章节） |
| 云打包报找不到 `ak-haptic` | 插件 `package.json` 的 `platforms.client.App` 缺失 | 应为 `{"app-vue":"y","app-nvue":"y"}` |
| 编译时插件被摇掉 | `uni_modules.treeShaking` 为 true 且代码里没显式引用 | 已设为 `false` |
