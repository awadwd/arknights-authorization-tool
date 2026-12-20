import Foundation

/// GitHub Releases 上的一条 macOS 发布。
struct MacRelease {
    let tag: String
    /// macOS 自己的版本号（从资产名 Arknights-Authorization-Mac-<版本>-macOS.zip 解析；
    /// macOS 的版本体系与 Windows 的 1.50.x 独立，当前为 0.5.x）。
    let version: String
    let name: String
    let notes: String
    let pageUrl: URL?
    let downloadUrl: URL?
}

/// macOS 壳的更新检查。
///
/// 只做「查 + 给下载入口」：macOS 版是 ad-hoc 签名、免安装的 `.app`，
/// 没有独立更新器覆盖自身（会破坏签名 / 触发 Gatekeeper），
/// 所以查到新版本后打开 Release 下载页，由用户替换 `.app`。
/// 版本过滤规则与 Android `utils/appUpdate.js`、Windows `UpdateService.cs` 一致：
/// 关闭「接受测试版更新」时跳过 GitHub prerelease，开启后预发布也参与比较。
enum MacUpdateService {
    static let owner = "awadwd"
    static let repo = "arknights-authorization-tool"

    static var currentVersion: String {
        let raw = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
        return (raw ?? "0.0.0").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    // MARK: - 版本比较（与 JS compareVersion 同语义）

    private static func splitVersion(_ raw: String) -> (main: [Int], pre: [String]?) {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        while s.hasPrefix("v") || s.hasPrefix("V") { s.removeFirst() }

        var mainPart = s
        var prePart: String?
        if let dash = s.firstIndex(of: "-") {
            mainPart = String(s[..<dash])
            prePart = String(s[s.index(after: dash)...])
        }
        let main = mainPart.split(separator: ".").map { Int($0) ?? 0 }
        let pre = prePart?.split(separator: ".").map(String.init)
        return (main, pre)
    }

    private static func comparePre(_ a: [String]?, _ b: [String]?) -> Int {
        // 没有 prerelease 的版本更新：1.0.0 > 1.0.0-beta
        if a == nil && b == nil { return 0 }
        if a == nil { return 1 }
        if b == nil { return -1 }

        let x = a ?? []
        let y = b ?? []
        let count = max(x.count, y.count)
        for i in 0..<count {
            if i >= x.count { return -1 }
            if i >= y.count { return 1 }
            let c = comparePreSegment(x[i], y[i])
            if c != 0 { return c }
        }
        return 0
    }

    /// 单个预发布分段比较：按「数字 / 非数字」切块逐块比，beta9 < beta10。
    /// 与 JS compareVersion、Windows UpdateService.ComparePre 同语义。
    private static func comparePreSegment(_ a: String, _ b: String) -> Int {
        let x = preTokens(a)
        let y = preTokens(b)
        let count = max(x.count, y.count)
        for i in 0..<count {
            if i >= x.count { return -1 }
            if i >= y.count { return 1 }
            let s1 = x[i], s2 = y[i]
            let num1 = s1.first?.isNumber == true
            let num2 = s2.first?.isNumber == true
            if num1 && num2 {
                let t1 = String(s1.drop(while: { $0 == "0" }))
                let t2 = String(s2.drop(while: { $0 == "0" }))
                if t1.count != t2.count { return t1.count > t2.count ? 1 : -1 }
                if t1 != t2 { return t1 > t2 ? 1 : -1 }
            } else if num1 != num2 {
                return num1 ? -1 : 1   // 数字段 < 字母段
            } else {
                let l1 = s1.lowercased(), l2 = s2.lowercased()
                if l1 != l2 { return l1 > l2 ? 1 : -1 }
            }
        }
        return 0
    }

    private static func preTokens(_ s: String) -> [String] {
        var out: [String] = []
        var cur = ""
        var curDigit: Bool?
        for ch in s {
            let d = ch.isNumber
            if let cd = curDigit, cd != d {
                out.append(cur)
                cur = ""
            }
            curDigit = d
            cur.append(ch)
        }
        if !cur.isEmpty { out.append(cur) }
        return out
    }

    /// a > b 返回 1，相等 0，a < b 返回 -1。
    static func compareVersion(_ a: String, _ b: String) -> Int {
        let x = splitVersion(a)
        let y = splitVersion(b)
        let count = max(x.main.count, y.main.count)
        for i in 0..<count {
            let l = i < x.main.count ? x.main[i] : 0
            let r = i < y.main.count ? y.main[i] : 0
            if l != r { return l > r ? 1 : -1 }
        }
        return comparePre(x.pre, y.pre)
    }

    // MARK: - 检查

    /// 拉取 Releases 列表，返回比当前版本新的最高版本；没有则返回 nil。
    static func checkForUpdate(includePrerelease: Bool,
                               completion: @escaping (Result<MacRelease?, Error>) -> Void) {
        let urlString = "https://api.github.com/repos/\(owner)/\(repo)/releases?per_page=30"
        guard let url = URL(string: urlString) else {
            completion(.failure(NSError(domain: "AkPassportUpdate", code: 0,
                                        userInfo: [NSLocalizedDescriptionKey: "接口地址无效"])))
            return
        }

        var request = URLRequest(url: url)
        request.timeoutInterval = 15
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        request.setValue("ArknightsAuthorization-Mac/\(currentVersion)", forHTTPHeaderField: "User-Agent")

        URLSession.shared.dataTask(with: request) { data, response, error in
            if let error {
                completion(.failure(error))
                return
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if status == 403 {
                completion(.failure(NSError(domain: "AkPassportUpdate", code: 403,
                                            userInfo: [NSLocalizedDescriptionKey: "GitHub 接口访问过于频繁，请稍后再试"])))
                return
            }
            guard status == 200, let data,
                  let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
                completion(.failure(NSError(domain: "AkPassportUpdate", code: status,
                                            userInfo: [NSLocalizedDescriptionKey: "接口返回 \(status)"])))
                return
            }

            var best: MacRelease?
            for item in list {
                if (item["draft"] as? Bool) == true { continue }
                if (item["prerelease"] as? Bool) == true && !includePrerelease { continue }
                guard let tag = item["tag_name"] as? String, !tag.isEmpty else { continue }

                let assets = item["assets"] as? [[String: Any]] ?? []
                var download: URL?
                var assetVersion = ""
                for asset in assets {
                    let name = (asset["name"] as? String ?? "").lowercased()
                    guard name.hasSuffix(".zip") || name.hasSuffix(".dmg") else { continue }
                    guard name.contains("mac") else { continue }
                    if let raw = asset["browser_download_url"] as? String, let u = URL(string: raw) {
                        download = u
                        // 资产名形如 akpassport-mac-0.5.0-macos.zip，取中间那段 macOS 版本号
                        if let start = name.range(of: "mac-"),
                           let end = name.range(of: "-macos", range: start.upperBound..<name.endIndex) {
                            assetVersion = String(name[start.upperBound..<end.lowerBound])
                        }
                        break
                    }
                }
                guard let download else { continue }

                let rel = MacRelease(
                    tag: tag.trimmingCharacters(in: .whitespacesAndNewlines),
                    version: assetVersion.isEmpty ? tag.trimmingCharacters(in: .whitespacesAndNewlines) : assetVersion,
                    name: (item["name"] as? String) ?? tag,
                    notes: (item["body"] as? String) ?? "",
                    pageUrl: (item["html_url"] as? String).flatMap(URL.init(string:)),
                    downloadUrl: download)

                if let current = best {
                    if compareVersion(rel.version, current.version) > 0 { best = rel }
                } else {
                    best = rel
                }
            }

            if let best, compareVersion(best.version, currentVersion) > 0 {
                completion(.success(best))
            } else {
                completion(.success(nil))
            }
        }.resume()
    }
}
