# Windows SmartScreen「很少有人下载」提示与代码签名

## 这是什么

下载并运行 `Arknights-Authorization-Win-<ver>-Setup.exe` 时弹出的

> 很少有人下载 Arknights-Authorization-Win-1.50.57-Setup.exe。打开前，请确保你信任……

是 **Microsoft Defender SmartScreen 的信誉提示**（基于"未知发布者 + 下载量/信誉不足"），
**不是病毒查杀结果**。当前安装程序、主程序、更新器都没有 Authenticode 签名，
所以任何一台机器首次下载都会被这样拦一次。

## 关键事实：改代码去不掉

- 提示由 Windows 在启动前按 **文件签名 + 云端信誉** 判定，程序内部的 manifest、图标、
  文件名、压缩方式都影响不了它。
- **不要用自签名证书**：那会从「很少人下载」变成「未知发布者」，还可能被标成不受信任，更糟。
- 唯一能从发布方根治的途径是 **给 exe 做受信任的代码签名**，并积累信誉。

## 三条路

| 方案 | 费用 | SmartScreen 效果 |
| --- | --- | --- |
| **EV 代码签名证书**（硬件令牌 / 云 HSM） | 约 ¥1500–3500/年 | 签名即被 SmartScreen 直接信任，**通常立刻不再提示** |
| **OV 代码签名证书 / Azure Trusted Signing** | Trusted Signing 约 $9.99/月；OV 约 ¥600–1500/年 | 显示真实发布者名称；**声誉需累积**，发布初期仍可能提示，随下载量与「仍要运行」次数增加而消失 |
| 不签名 | 免费 | 一直提示；下载量大了会逐步缓解，但不可控 |

> Azure Trusted Signing 需要单独接 `trusted-signing-action`，与下面 PFX 流程不同；
> 目前工作流只接了 PFX（OV/EV 证书导出文件）这一条。

## CI 已接好的签名开关

`.github/workflows/release.yml` 的 `windows` 任务已内置两段可选签名步骤
（主程序 / 更新器在打 zip 之前签，安装程序在编译完之后签，并用
`Get-AuthenticodeSignature` 强校验必须为 `Valid`）：

- 配置了 Secret **`WINDOWS_CERT_PFX_BASE64`**（PFX 证书的 base64）和
  **`WINDOWS_CERT_PASSWORD`**（PFX 口令）→ 自动签名三个 exe；
- 没配置 → 自动跳过，行为与现在完全一致。

生成 base64（在拿到 `.pfx` 的机器上执行，别把证书或口令提交进仓库）：

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("codesign.pfx"))
```

写入仓库：

```bash
printf '%s' '<base64>' | gh secret set WINDOWS_CERT_PFX_BASE64
printf '%s' '<pfx密码>' | gh secret set WINDOWS_CERT_PASSWORD
```

签名时间戳用 `http://timestamp.digicert.com`（RFC 3161，`/td SHA256`），
换证书后旧版本安装包不会因为证书过期而失效。

## 没有证书前，可以做的缓解

- 在 Release 说明 / 使用说明里直接写明：首次运行若出现此提示，点
  **「更多信息」→「仍要运行」**；并强调仓库地址与校验方式。
- 分发时保留 GitHub Release 原始文件名即可。文件名里的 `(1)` 只是浏览器重复下载自动加的序号，
  与文件本身无关。
- 别用第三方"绿色版"打包器二次压缩 exe，行为越像壳越容易触发额外拦截。
