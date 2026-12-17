import AppKit
import Foundation

// MARK: - 终末地原生页（首页 / 设置）
//
// 对应 Windows 版 `Views/AeHomeView.xaml(.cs)` 与 `Views/AeSettingsView.xaml(.cs)`。
// 覆盖在 WebView 之上，值仍然读写终末地包的 uni 存储（`ae_*` 前缀，开关按字符串
// 'true' / 'false' 存，页面里普遍写 `=== 'true'`）。
//
// 配色固定浅色：终末地包本身只有浅色主题（#FAFAFA 底 / #18181B 字 / #FBFB45 强调），
// 不跟外壳的深色主题走，避免深底上黑图标全看不见。

private enum AeColors {
    static let background = NSColor(srgbRed: 0.98, green: 0.98, blue: 0.98, alpha: 1)   // #FAFAFA
    static let card = NSColor.white
    static let border = NSColor(srgbRed: 0.91, green: 0.91, blue: 0.91, alpha: 1)       // #E8E8E8
    static let divider = NSColor(srgbRed: 0.93, green: 0.93, blue: 0.93, alpha: 1)      // #EDEDED
    static let ink = NSColor(srgbRed: 0.094, green: 0.094, blue: 0.106, alpha: 1)       // #18181B
    static let sub = NSColor(srgbRed: 0.42, green: 0.42, blue: 0.47, alpha: 1)
    static let iconBox = NSColor(srgbRed: 0.96, green: 0.96, blue: 0.96, alpha: 1)      // #F5F5F5
    static let accent = NSColor(srgbRed: 0.984, green: 0.984, blue: 0.271, alpha: 1)    // #FBFB45
}

// MARK: - 状态

struct AeState: Codable {
    var dataSource = ""
    var dataVersion = ""
    var lastUpdate = ""
    var chars = 0
    var boxCount = 0
    var guessCount = 0
    var searchWordCount = 0
    var customWordCount = 0
    var enableEnglish = false
    var enableJapanese = false
    var enableNickname = false
    var enableGuess = false
    var showMarketPrice = false
    var autoUpdate = false
    var autoUpdateLast = ""
    var autoUpdateHours = 24
}

private func aeDescribeSource(_ value: String) -> String {
    switch value {
    case "domestic": return "国内源"
    case "local": return "本地数据"
    case "custom": return "自定义"
    case "github": return "GitHub 源"
    case "cdn": return "CDN 源"
    default: return "未设置"
    }
}

private func aeBlank(_ value: String) -> String {
    value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "—" : value
}

private func aeFormatChars(_ chars: Int) -> String {
    guard chars > 0 else { return "—" }
    let kb = Double(chars) / 1024.0
    if kb < 1024 { return String(format: "约 %.0f KB", kb) }
    return String(format: "约 %.1f MB", kb / 1024.0)
}

// MARK: - 存储通道

/// 读写终末地包的 localStorage（`ae_*`），并负责原生侧「刷新数据」
/// （直接 URLSession 下载公开镜像 Box_Id.json，写回 uni 的编码格式）。
final class AeStore {
    weak var shell: WebShell?

    private static let fallbackDataUrl =
        "https://raw.gitcode.com/huangjinzhou1/ArknightsAuthorization_Series_End/raw/main/Box_Id.json"

    private static let dataKeys = [
        "ae_arknightsData", "ae_arknightsDataString", "ae_currentData", "ae_currentDataVersion",
        "ae_currentUpdateTime", "ae_dataVersion", "ae_localUpdateTime", "ae_cloudUpdateTime",
        "ae_guessData", "ae_searchWords", "ae_githubCharacters", "ae_githubDataVersion",
        "ae_customData", "ae_customDataInfo", "ae_dataUrl", "ae_searchDataUrl",
    ]

    init(shell: WebShell?) {
        self.shell = shell
    }

    // MARK: 读

    func readState(_ completion: @escaping (AeState?) -> Void) {
        let script = """
        (function(){try{
        \(AeStore.helper)
        var n=function(v){try{return Array.isArray(v)?v.length:(v&&typeof v==='object'?Object.keys(v).length:0);}catch(e){return 0;}};
        var d=g('ae_arknightsData');if(n(d)===0)d=g('ae_currentData');
        var au=g('ae_autoUpdateSetting');if(!au||typeof au!=='object')au={};
        var raw='';try{raw=localStorage.getItem('ae_arknightsData')||'';}catch(e){}
        return JSON.stringify({
          dataSource:g('ae_dataSource')||'',
          dataVersion:g('ae_dataVersion')||'',
          lastUpdate:g('ae_localUpdateTime')||'',
          chars:raw.length,
          boxCount:n(d),
          guessCount:n(g('ae_guessData')),
          searchWordCount:n(g('ae_searchWords')),
          customWordCount:n(g('ae_customSearchWords')),
          enableEnglish:b('ae_enableEnglishSearch'),
          enableJapanese:b('ae_enableJapaneseSearch'),
          enableNickname:b('ae_enableNicknameSearch'),
          enableGuess:b('ae_enableGuessData'),
          showMarketPrice:b('ae_showMarketPrice'),
          autoUpdate:!!au.enabled,
          autoUpdateLast:String(au.lastCheckTime||''),
          autoUpdateHours:Math.round((Number(au.checkInterval)||86400000)/3600000)
        });
        }catch(e){return null;}})()
        """
        evaluate(script) { result in
            guard let text = result as? String,
                  let data = text.data(using: .utf8),
                  let state = try? JSONDecoder().decode(AeState.self, from: data) else {
                completion(nil)
                return
            }
            completion(state)
        }
    }

    // MARK: 写

    /// 终末地开关按字符串 `'true'` / `'false'` 存（页面里写 `=== 'true'`）。
    func setBool(_ key: String, _ value: Bool) {
        let fullKey = key.hasPrefix("ae_") ? key : "ae_" + key
        let literal = value ? "'true'" : "'false'"
        run("s(\(AeStore.quote(fullKey)), \(literal));")
    }

    /// `ae_autoUpdateSetting` 是对象（enabled / lastCheckTime / checkFrequency / checkInterval…），整份读改写。
    func setAutoUpdate(_ value: Bool) {
        let script = """
        (function(){try{
        \(AeStore.helper)
        var v=g('ae_autoUpdateSetting');if(!v||typeof v!=='object')v={};
        if(typeof v.wifiOnly!=='boolean')v.wifiOnly=true;
        if(typeof v.autoDownload!=='boolean')v.autoDownload=true;
        if(!v.checkFrequency)v.checkFrequency=24;
        if(!v.checkInterval)v.checkInterval=86400000;
        if(typeof v.lastCheckTime!=='string')v.lastCheckTime='';
        v.enabled=\(value ? "true" : "false");s('ae_autoUpdateSetting',v);
        return true;}catch(e){return false;}})()
        """
        evaluate(script) { _ in }
    }

    func setAutoUpdateHours(_ hours: Int) {
        let safeHours = max(1, hours)
        let ms = safeHours * 3600 * 1000
        let script = """
        (function(){try{
        \(AeStore.helper)
        var v=g('ae_autoUpdateSetting');if(!v||typeof v!=='object')v={};
        v.checkFrequency=\(safeHours);v.checkInterval=\(ms);s('ae_autoUpdateSetting',v);
        return true;}catch(e){return false;}})()
        """
        evaluate(script) { _ in }
    }

    func clearData(_ completion: @escaping () -> Void) {
        let keys = AeStore.jsArray(AeStore.dataKeys)
        let script = "(function(){try{\(AeStore.helper) var ks=\(keys);"
            + "for(var i=0;i<ks.length;i++){try{localStorage.removeItem(ks[i]);}catch(e){}}"
            + "s('ae_dataSource','domestic');return true;}catch(e){return false;}})()"
        evaluate(script) { _ in
            Diag.log("ae data cleared")
            completion()
        }
    }

    // MARK: 刷新数据（下载 Box_Id.json 并写回 storage）

    func refreshData(_ completion: @escaping (String?) -> Void) {
        guard let url = URL(string: AeStore.fallbackDataUrl) else {
            completion("数据地址无效")
            return
        }
        var request = URLRequest(url: url)
        request.timeoutInterval = 25
        request.setValue(LocalServer.userAgent, forHTTPHeaderField: "User-Agent")
        URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            if let error {
                DispatchQueue.main.async { completion(error.localizedDescription) }
                return
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if status != 200 {
                DispatchQueue.main.async { completion("数据 http \(status)") }
                return
            }
            guard let data, let json = String(data: data, encoding: .utf8), !json.isEmpty else {
                DispatchQueue.main.async { completion("下载内容为空") }
                return
            }
            DispatchQueue.main.async {
                self?.writeDownloaded(json, completion: completion)
            }
        }.resume()
    }

    private func writeDownloaded(_ json: String, completion: @escaping (String?) -> Void) {
        let localTime = AeStore.timestamp()
        let script = """
        (function(){try{
        var raw=JSON.parse(\(AeStore.quote(json)));
        if(!Array.isArray(raw))return 'notarray';
        var cleaned=raw.map(function(box){var o={};for(var k in box){
          if(k==='Box_id'){o[k]=String(box[k]||'');}
          else if(k.indexOf('character')===0){o[k]=box[k];}
          else{o[k]=String(box[k]||'');}
        }return o;});
        localStorage.setItem('ae_arknightsData',JSON.stringify({type:'object',data:cleaned}));
        localStorage.setItem('ae_localUpdateTime',\(AeStore.quote(localTime)));
        localStorage.setItem('ae_dataVersion','');
        localStorage.setItem('ae_cloudUpdateTime','');
        localStorage.setItem('ae_dataUrl',\(AeStore.quote(AeStore.fallbackDataUrl)));
        localStorage.setItem('ae_dataSource','domestic');
        return 'ok:'+cleaned.length;
        }catch(e){return 'err:'+e.message;}})()
        """
        evaluate(script) { result in
            if let text = result as? String, text.hasPrefix("ok:") {
                Diag.log("ae data refreshed: \(text)")
                completion(nil)
            } else {
                let message = (result as? String) ?? "写入本地数据失败"
                Diag.log("ae refresh failed: \(message)")
                completion(message)
            }
        }
    }

    // MARK: 内部

    private func run(_ body: String) {
        evaluate("(function(){try{\(AeStore.helper) \(body) return true;}catch(e){return false;}})()") { result in
            if let ok = result as? Bool, !ok {
                Diag.log("ae store: 写入失败 \(body)")
            }
        }
    }

    private func evaluate(_ script: String, completion: @escaping (Any?) -> Void) {
        guard let webView = shell?.webView else {
            completion(nil)
            return
        }
        webView.evaluateJavaScript(script) { result, error in
            if let error {
                Diag.log("ae store js error: \(error.localizedDescription)")
            }
            completion(result)
        }
    }

    private static func quote(_ text: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [text]),
              let json = String(data: data, encoding: .utf8) else { return "\"\"" }
        // ["x"] → "x"
        return String(json.dropFirst().dropLast())
    }

    private static func jsArray(_ list: [String]) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: list),
              let json = String(data: data, encoding: .utf8) else { return "[]" }
        return json
    }

    private static func timestamp() -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd HH:mm"
        return formatter.string(from: Date())
    }

    /// 与 SettingsStore 同一套 uni storage 编解码。
    private static let helper = """
    var g=function(k){try{var v=localStorage.getItem(k);if(v===null)return null;\
    try{var o=JSON.parse(v);if(o&&typeof o==='object'&&'type' in o&&'data' in o)return o.data;}catch(e){}\
    return v;}catch(e){return null;}};\
    var s=function(k,v){var t=typeof v;localStorage.setItem(k,t==='string'?v:JSON.stringify({type:t,data:v}));};\
    var b=function(k){var v=g(k);return v===true||v==='true';};
    """
}

// MARK: - 通用小控件

private func aeLabel(_ text: String, size: CGFloat,
                     weight: NSFont.Weight = .regular,
                     color: NSColor = AeColors.ink) -> NSTextField {
    let field = NSTextField(labelWithString: text)
    field.font = .systemFont(ofSize: size, weight: weight)
    field.textColor = color
    field.lineBreakMode = .byTruncatingTail
    return field
}

private func aeSeparator() -> NSView {
    let line = NSView()
    line.wantsLayer = true
    line.translatesAutoresizingMaskIntoConstraints = false
    line.heightAnchor.constraint(equalToConstant: 1).isActive = true
    line.layer?.backgroundColor = AeColors.divider.cgColor
    return line
}

private func aeCard(title: String, hint: String?, body: NSView) -> NSView {
    let container = NSView()
    container.wantsLayer = true
    container.layer?.cornerRadius = 10
    container.layer?.borderWidth = 1
    container.layer?.backgroundColor = AeColors.card.cgColor
    container.layer?.borderColor = AeColors.border.cgColor

    let inner = NSStackView()
    inner.orientation = .vertical
    inner.alignment = .leading
    inner.spacing = 10
    inner.translatesAutoresizingMaskIntoConstraints = false
    inner.addArrangedSubview(aeLabel(title, size: 14, weight: .semibold))
    if let hint {
        let hintLabel = aeLabel(hint, size: 11.5, color: AeColors.sub)
        hintLabel.maximumNumberOfLines = 3
        hintLabel.preferredMaxLayoutWidth = 840
        inner.addArrangedSubview(hintLabel)
        inner.setCustomSpacing(6, after: hintLabel)
    }
    inner.addArrangedSubview(body)

    container.addSubview(inner)
    NSLayoutConstraint.activate([
        inner.topAnchor.constraint(equalTo: container.topAnchor, constant: 16),
        inner.bottomAnchor.constraint(equalTo: container.bottomAnchor, constant: -14),
        inner.leadingAnchor.constraint(equalTo: container.leadingAnchor, constant: 18),
        inner.trailingAnchor.constraint(equalTo: container.trailingAnchor, constant: -18),
        body.widthAnchor.constraint(equalTo: inner.widthAnchor),
    ])
    return container
}

private final class AeBadgeView: NSView {
    override var intrinsicContentSize: NSSize { NSSize(width: 30, height: 15) }

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        layer?.cornerRadius = 4
        layer?.backgroundColor = AeColors.accent.cgColor
        let label = NSTextField(labelWithString: "NEW")
        label.font = .systemFont(ofSize: 9, weight: .semibold)
        label.textColor = AeColors.ink
        label.alignment = .center
        label.translatesAutoresizingMaskIntoConstraints = false
        addSubview(label)
        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: centerXAnchor),
            label.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }
}

/// 首页工具箱卡片：图标块 + 标题 / 说明 + 右箭头，整卡可点。
private final class AeToolCard: NSView {
    private let handler: () -> Void

    init(title: String, detail: String, symbol: String, badge: Bool,
         handler: @escaping () -> Void) {
        self.handler = handler
        super.init(frame: .zero)
        wantsLayer = true
        layer?.cornerRadius = 10
        layer?.borderWidth = 1
        layer?.backgroundColor = AeColors.card.cgColor
        layer?.borderColor = AeColors.border.cgColor

        let iconBox = NSView()
        iconBox.wantsLayer = true
        iconBox.layer?.cornerRadius = 9
        iconBox.layer?.backgroundColor = AeColors.iconBox.cgColor
        iconBox.translatesAutoresizingMaskIntoConstraints = false

        let icon = NSImageView()
        icon.image = NavCatalog.symbol(named: symbol, pointSize: 17)
            ?? NavCatalog.symbol(named: "circle", pointSize: 17)
        icon.contentTintColor = AeColors.ink
        icon.translatesAutoresizingMaskIntoConstraints = false
        iconBox.addSubview(icon)

        let titleLabel = aeLabel(title, size: 13.5, weight: .semibold)
        let detailLabel = aeLabel(detail, size: 11, color: AeColors.sub)
        detailLabel.maximumNumberOfLines = 2

        let titleRow = NSStackView()
        titleRow.orientation = .horizontal
        titleRow.alignment = .centerY
        titleRow.spacing = 6
        titleRow.addArrangedSubview(titleLabel)
        if badge { titleRow.addArrangedSubview(AeBadgeView(frame: .zero)) }

        let texts = NSStackView(views: [titleRow, detailLabel])
        texts.orientation = .vertical
        texts.alignment = .leading
        texts.spacing = 2
        texts.translatesAutoresizingMaskIntoConstraints = false

        let chevron = aeLabel("›", size: 16, weight: .medium, color: AeColors.sub)
        chevron.translatesAutoresizingMaskIntoConstraints = false

        addSubview(iconBox)
        addSubview(texts)
        addSubview(chevron)

        NSLayoutConstraint.activate([
            iconBox.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 12),
            iconBox.centerYAnchor.constraint(equalTo: centerYAnchor),
            iconBox.widthAnchor.constraint(equalToConstant: 38),
            iconBox.heightAnchor.constraint(equalToConstant: 38),

            icon.centerXAnchor.constraint(equalTo: iconBox.centerXAnchor),
            icon.centerYAnchor.constraint(equalTo: iconBox.centerYAnchor),
            icon.widthAnchor.constraint(equalToConstant: 22),
            icon.heightAnchor.constraint(equalToConstant: 22),

            texts.leadingAnchor.constraint(equalTo: iconBox.trailingAnchor, constant: 10),
            texts.centerYAnchor.constraint(equalTo: centerYAnchor),
            texts.trailingAnchor.constraint(lessThanOrEqualTo: chevron.leadingAnchor, constant: -6),

            chevron.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -12),
            chevron.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    override func mouseDown(with event: NSEvent) {
        handler()
    }
}

// MARK: - 终末地首页

final class AeHomeViewController: NSViewController {
    var onNavigate: ((String) -> Void)?
    var onSettings: (() -> Void)?

    private let store: AeStore
    private let scroll = NSScrollView()
    private let stack = NSStackView()
    private let sourceValue = NSTextField(labelWithString: "—")
    private let versionValue = NSTextField(labelWithString: "—")
    private let boxValue = NSTextField(labelWithString: "—")
    private let updateValue = NSTextField(labelWithString: "—")
    private let hintBar = NSView()
    private let hintLabel = NSTextField(wrappingLabelWithString: "")
    private var refreshButton: NSButton?
    private var busy = false

    init(store: AeStore) {
        self.store = store
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    override func loadView() {
        let root = FlippedView()
        root.wantsLayer = true
        root.appearance = NSAppearance(named: .aqua)
        root.layer?.backgroundColor = AeColors.background.cgColor
        view = root

        scroll.translatesAutoresizingMaskIntoConstraints = false
        scroll.drawsBackground = false
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.borderType = .noBorder
        scroll.contentView.drawsBackground = false
        root.addSubview(scroll)

        let document = FlippedView()
        document.translatesAutoresizingMaskIntoConstraints = false
        scroll.documentView = document

        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        document.addSubview(stack)

        NSLayoutConstraint.activate([
            scroll.topAnchor.constraint(equalTo: root.topAnchor),
            scroll.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            scroll.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            scroll.trailingAnchor.constraint(equalTo: root.trailingAnchor),

            document.widthAnchor.constraint(equalTo: scroll.contentView.widthAnchor),

            stack.topAnchor.constraint(equalTo: document.topAnchor, constant: 26),
            stack.bottomAnchor.constraint(equalTo: document.bottomAnchor, constant: -40),
            stack.centerXAnchor.constraint(equalTo: document.centerXAnchor),
            stack.widthAnchor.constraint(lessThanOrEqualToConstant: 920),
            stack.leadingAnchor.constraint(greaterThanOrEqualTo: document.leadingAnchor, constant: 28),
        ])

        buildContent()
    }

    // MARK: 内容

    private func buildContent() {
        let header = buildHeader()
        let metrics = buildMetricsCard()
        let hint = buildHintBar()
        let section = NSStackView(views: [
            aeLabel("工具箱", size: 14, weight: .semibold),
            NSView(),
            aeLabel("全部功能与手机端一致", size: 11.5, color: AeColors.sub),
        ])
        section.orientation = .horizontal
        section.alignment = .centerY
        let tools = buildTools()
        let foot = aeLabel("本程序为第三方工具，与鹰角网络无关。数据版权归原作者所有。",
                           size: 11, color: AeColors.sub)
        foot.maximumNumberOfLines = 2
        foot.preferredMaxLayoutWidth = 820

        stack.addArrangedSubview(header)
        stack.addArrangedSubview(metrics)
        stack.addArrangedSubview(hint)
        stack.addArrangedSubview(section)
        stack.addArrangedSubview(tools)
        stack.addArrangedSubview(foot)

        stack.arrangedSubviews.forEach {
            $0.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
        }
        stack.setCustomSpacing(22, after: section)
        stack.setCustomSpacing(18, after: tools)
    }

    private func buildHeader() -> NSView {
        let mark = NSTextField(labelWithString: "终")
        mark.font = .systemFont(ofSize: 20, weight: .bold)
        mark.textColor = AeColors.ink
        mark.alignment = .center
        mark.translatesAutoresizingMaskIntoConstraints = false
        let markBox = NSView()
        markBox.wantsLayer = true
        markBox.layer?.cornerRadius = 11
        markBox.layer?.backgroundColor = AeColors.accent.cgColor
        markBox.translatesAutoresizingMaskIntoConstraints = false
        markBox.addSubview(mark)
        NSLayoutConstraint.activate([
            mark.centerXAnchor.constraint(equalTo: markBox.centerXAnchor),
            mark.centerYAnchor.constraint(equalTo: markBox.centerYAnchor),
            markBox.widthAnchor.constraint(equalToConstant: 44),
            markBox.heightAnchor.constraint(equalToConstant: 44),
        ])

        let titles = NSStackView(views: [
            aeLabel("终末地工具箱", size: 22, weight: .semibold),
            aeLabel("凭证 · 盒号 · 抽卡 一站式查询", size: 11.5, color: AeColors.sub),
        ])
        titles.orientation = .vertical
        titles.alignment = .leading
        titles.spacing = 2

        let brand = NSStackView(views: [markBox, titles])
        brand.orientation = .horizontal
        brand.alignment = .centerY
        brand.spacing = 12

        let refresh = ActionButton(title: "刷新数据") { [weak self] in self?.refreshFromWeb() }
        refreshButton = refresh
        let settings = ActionButton(title: "设置") { [weak self] in self?.onSettings?() }
        let buttons = NSStackView(views: [refresh, settings])
        buttons.orientation = .horizontal
        buttons.spacing = 6
        buttons.setHuggingPriority(.required, for: .horizontal)

        let row = NSStackView(views: [brand, NSView(), buttons])
        row.orientation = .horizontal
        row.alignment = .centerY
        row.spacing = 12
        return row
    }

    private func metricColumn(_ caption: String, _ value: NSTextField, divider: Bool) -> NSView {
        let box = NSView()
        let line = NSView()
        line.wantsLayer = true
        line.layer?.backgroundColor = AeColors.divider.cgColor
        line.translatesAutoresizingMaskIntoConstraints = false
        line.isHidden = !divider
        box.addSubview(line)

        value.font = .systemFont(ofSize: 16, weight: .semibold)
        value.textColor = AeColors.ink
        value.lineBreakMode = .byTruncatingTail
        let col = NSStackView(views: [aeLabel(caption, size: 11, color: AeColors.sub), value])
        col.orientation = .vertical
        col.alignment = .leading
        col.spacing = 3
        col.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(col)

        NSLayoutConstraint.activate([
            line.leadingAnchor.constraint(equalTo: box.leadingAnchor),
            line.topAnchor.constraint(equalTo: box.topAnchor, constant: 4),
            line.bottomAnchor.constraint(equalTo: box.bottomAnchor, constant: -4),
            line.widthAnchor.constraint(equalToConstant: 1),

            col.leadingAnchor.constraint(equalTo: box.leadingAnchor, constant: divider ? 16 : 4),
            col.trailingAnchor.constraint(lessThanOrEqualTo: box.trailingAnchor, constant: -6),
            col.topAnchor.constraint(equalTo: box.topAnchor, constant: 10),
            col.bottomAnchor.constraint(equalTo: box.bottomAnchor, constant: -10),
        ])
        box.heightAnchor.constraint(greaterThanOrEqualToConstant: 58).isActive = true
        return box
    }

    private func buildMetricsCard() -> NSView {
        let row = NSStackView()
        row.orientation = .horizontal
        row.distribution = .fillEqually
        row.alignment = .centerY
        row.spacing = 0
        row.addArrangedSubview(metricColumn("数据源", sourceValue, divider: false))
        row.addArrangedSubview(metricColumn("数据版本", versionValue, divider: true))
        row.addArrangedSubview(metricColumn("盒号数量", boxValue, divider: true))
        row.addArrangedSubview(metricColumn("上次更新", updateValue, divider: true))
        row.translatesAutoresizingMaskIntoConstraints = false

        let container = NSView()
        container.wantsLayer = true
        container.layer?.cornerRadius = 10
        container.layer?.borderWidth = 1
        container.layer?.backgroundColor = AeColors.card.cgColor
        container.layer?.borderColor = AeColors.border.cgColor
        container.addSubview(row)
        NSLayoutConstraint.activate([
            row.topAnchor.constraint(equalTo: container.topAnchor, constant: 4),
            row.bottomAnchor.constraint(equalTo: container.bottomAnchor, constant: -4),
            row.leadingAnchor.constraint(equalTo: container.leadingAnchor, constant: 12),
            row.trailingAnchor.constraint(equalTo: container.trailingAnchor, constant: -12),
        ])
        return container
    }

    private func buildHintBar() -> NSView {
        hintBar.wantsLayer = true
        hintBar.layer?.cornerRadius = 8
        hintBar.layer?.backgroundColor = AeColors.accent.cgColor
        hintBar.isHidden = true

        hintLabel.font = .systemFont(ofSize: 12)
        hintLabel.textColor = AeColors.ink
        hintLabel.maximumNumberOfLines = 2
        hintLabel.preferredMaxLayoutWidth = 620
        hintLabel.translatesAutoresizingMaskIntoConstraints = false

        let download = ActionButton(title: "去下载") { [weak self] in self?.refreshFromWeb() }
        download.translatesAutoresizingMaskIntoConstraints = false
        download.setContentHuggingPriority(.required, for: .horizontal)

        hintBar.addSubview(hintLabel)
        hintBar.addSubview(download)
        NSLayoutConstraint.activate([
            hintLabel.leadingAnchor.constraint(equalTo: hintBar.leadingAnchor, constant: 12),
            hintLabel.topAnchor.constraint(equalTo: hintBar.topAnchor, constant: 9),
            hintLabel.bottomAnchor.constraint(equalTo: hintBar.bottomAnchor, constant: -9),
            hintLabel.trailingAnchor.constraint(equalTo: download.leadingAnchor, constant: -10),
            download.trailingAnchor.constraint(equalTo: hintBar.trailingAnchor, constant: -10),
            download.centerYAnchor.constraint(equalTo: hintLabel.centerYAnchor),
        ])
        return hintBar
    }

    private func buildTools() -> NSView {
        // (标题, 说明, SF Symbol, 路由, 是否标 NEW, 是否打开设置)
        let tools: [(String, String, String, String, Bool, Bool)] = [
            ("凭证查询", "干员所在盒号与盒内信息", "magnifyingglass", "package_ArknightEnds/Search/Search", false, false),
            ("凭证列表", "所有通行证与干员一览", "list.bullet", "package_ArknightEnds/list/list", false, false),
            ("终末地日历", "发售 · 复刻时间线", "calendar", "package_ArknightEnds/calendar/calendar", true, false),
            ("模拟抽卡", "单盒 / 混池，支持联机对战", "sparkles", "package_ArknightEnds/gacha_simulated/gacha_simulated", false, false),
            ("自定义搜索词", "维护个人别名词条", "text.badge.plus", "package_ArknightEnds/custom-words/custom-words", false, false),
            ("公告详情", "完整公告与历史记录", "bell", "package_ArknightEnds/more-notice/more-notice", false, false),
            ("关于我们", "了解我们与社媒账号", "info.circle", "packageA/aboutus/aboutus", false, false),
            ("设置", "数据 · 搜索 · 市价展示", "gearshape", "", false, true),
        ]

        let grid = NSStackView()
        grid.orientation = .vertical
        grid.alignment = .leading
        grid.spacing = 10
        var index = 0
        while index < tools.count {
            let row = NSStackView()
            row.orientation = .horizontal
            row.distribution = .fillEqually
            row.alignment = .centerY
            row.spacing = 10
            for offset in 0..<3 {
                let position = index + offset
                if position < tools.count {
                    let item = tools[position]
                    let card = AeToolCard(title: item.0, detail: item.1, symbol: item.2, badge: item.4) { [weak self] in
                        guard let self else { return }
                        if item.5 {
                            self.onSettings?()
                        } else if !item.3.isEmpty {
                            self.onNavigate?(item.3)
                        }
                    }
                    card.heightAnchor.constraint(equalToConstant: 68).isActive = true
                    row.addArrangedSubview(card)
                } else {
                    row.addArrangedSubview(NSView())
                }
            }
            index += 3
            grid.addArrangedSubview(row)
            row.widthAnchor.constraint(equalTo: grid.widthAnchor).isActive = true
        }
        return grid
    }

    // MARK: 刷新 / 渲染

    func refresh() {
        store.readState { [weak self] state in
            guard let self else { return }
            self.render(state)
        }
    }

    func applyTheme(_ theme: ShellTheme) {
        // 终末地固定浅色，不随外壳主题换色
    }

    private func setBusy(_ value: Bool) {
        refreshButton?.isEnabled = !value
        refreshButton?.title = value ? "刷新中…" : "刷新数据"
    }

    private func refreshFromWeb() {
        if busy { return }
        busy = true
        setBusy(true)
        store.refreshData { [weak self] error in
            guard let self else { return }
            self.busy = false
            self.setBusy(false)
            self.store.readState { [weak self] state in
                guard let self else { return }
                self.render(state, error: error)
            }
        }
    }

    private func render(_ state: AeState?, error: String? = nil) {
        let count = state?.boxCount ?? 0
        let hasData = count > 0
        sourceValue.stringValue = aeDescribeSource(state?.dataSource ?? "")
        versionValue.stringValue = aeBlank(state?.dataVersion ?? "")
        boxValue.stringValue = hasData ? String(count) : "0"
        updateValue.stringValue = aeBlank(state?.lastUpdate ?? "")

        if let error {
            hintBar.isHidden = false
            hintLabel.stringValue = "下载失败：\(error)。请检查网络后重试。"
        } else if state == nil {
            hintBar.isHidden = false
            hintLabel.stringValue = "正在读取本地数据…（若一直这样，请点右上角「刷新数据」重试）"
        } else if !hasData {
            hintBar.isHidden = false
            hintLabel.stringValue = "本机还没有盒号数据。第一次使用需要联网拉取一次（约 1 MB），点右侧「去下载」即可。"
        } else {
            hintBar.isHidden = true
        }
    }
}

// MARK: - 终末地设置页

final class AeSettingsViewController: NSViewController {
    var onNavigate: ((String) -> Void)?
    var onOpenURL: ((URL) -> Void)?

    private let store: AeStore
    private let scroll = NSScrollView()
    private let stack = NSStackView()
    private let searchRows = NSStackView()
    private let funcRows = NSStackView()
    private var metricLabels: [String: NSTextField] = [:]
    private var toggles: [String: NSSwitch] = [:]
    private var toggleActions: [ObjectIdentifier: (Bool) -> Void] = [:]
    private var popupActions: [ObjectIdentifier: (Int) -> Void] = [:]
    private var frequencyPopup: NSPopUpButton?
    private var refreshButton: NSButton?
    private var updateLabel = NSTextField(wrappingLabelWithString: "")
    private var checkUpdateButton: NSButton?
    private var pendingUpdateURL: URL?
    private var updateChecking = false
    private var busy = false
    private var suspend = false
    private var state = AeState()

    private static let frequencies: [(hours: Int, label: String)] = [
        (6, "6 小时"), (12, "12 小时"), (24, "24 小时"), (48, "48 小时"), (168, "7 天"),
    ]

    init(store: AeStore) {
        self.store = store
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    override func loadView() {
        let root = FlippedView()
        root.wantsLayer = true
        root.appearance = NSAppearance(named: .aqua)
        root.layer?.backgroundColor = AeColors.background.cgColor
        view = root

        scroll.translatesAutoresizingMaskIntoConstraints = false
        scroll.drawsBackground = false
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.borderType = .noBorder
        scroll.contentView.drawsBackground = false
        root.addSubview(scroll)

        let document = FlippedView()
        document.translatesAutoresizingMaskIntoConstraints = false
        scroll.documentView = document

        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        document.addSubview(stack)

        NSLayoutConstraint.activate([
            scroll.topAnchor.constraint(equalTo: root.topAnchor),
            scroll.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            scroll.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            scroll.trailingAnchor.constraint(equalTo: root.trailingAnchor),

            document.widthAnchor.constraint(equalTo: scroll.contentView.widthAnchor),

            stack.topAnchor.constraint(equalTo: document.topAnchor, constant: 26),
            stack.bottomAnchor.constraint(equalTo: document.bottomAnchor, constant: -40),
            stack.centerXAnchor.constraint(equalTo: document.centerXAnchor),
            stack.widthAnchor.constraint(lessThanOrEqualToConstant: 920),
            stack.leadingAnchor.constraint(greaterThanOrEqualTo: document.leadingAnchor, constant: 28),
        ])

        buildContent()
    }

    private func buildContent() {
        let title = aeLabel("终末地设置", size: 24, weight: .semibold)
        let subtitle = aeLabel("macOS 版 · 只列出在桌面端真正有效的项目；改动写入终末地本地存储（ae_*）",
                               size: 12, color: AeColors.sub)
        subtitle.maximumNumberOfLines = 2
        subtitle.preferredMaxLayoutWidth = 860

        stack.addArrangedSubview(title)
        stack.addArrangedSubview(subtitle)
        stack.setCustomSpacing(16, after: subtitle)

        stack.addArrangedSubview(buildDataCard())
        stack.addArrangedSubview(buildSearchCard())
        stack.addArrangedSubview(buildFuncCard())
        stack.addArrangedSubview(buildAboutCard())

        stack.arrangedSubviews.forEach {
            $0.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
        }
    }

    // MARK: 数据卡片

    private func metricsRow(_ items: [(String, String)]) -> NSView {
        let row = NSStackView()
        row.orientation = .horizontal
        row.distribution = .fillEqually
        row.alignment = .top
        row.spacing = 8
        for (caption, key) in items {
            let value = NSTextField(labelWithString: "—")
            value.font = .systemFont(ofSize: 13.5, weight: .semibold)
            value.textColor = AeColors.ink
            value.lineBreakMode = .byTruncatingTail
            metricLabels[key] = value
            let col = NSStackView(views: [aeLabel(caption, size: 11, color: AeColors.sub), value])
            col.orientation = .vertical
            col.alignment = .leading
            col.spacing = 2
            row.addArrangedSubview(col)
        }
        return row
    }

    private func buildDataCard() -> NSView {
        let row1 = metricsRow([("数据源", "source"), ("数据版本", "version"),
                               ("上次更新", "update"), ("数据大小", "size")])
        let row2 = metricsRow([("盒号数量", "boxes"), ("预测盒号", "guess"),
                               ("搜索词干员", "words"), ("自定义搜索词", "custom")])
        let grids = NSStackView(views: [row1, row2])
        grids.orientation = .vertical
        grids.alignment = .leading
        grids.spacing = 12
        row1.widthAnchor.constraint(equalTo: grids.widthAnchor).isActive = true
        row2.widthAnchor.constraint(equalTo: grids.widthAnchor).isActive = true

        let refresh = ActionButton(title: "刷新数据") { [weak self] in self?.refreshFromWeb() }
        refreshButton = refresh
        let clear = ActionButton(title: "清空本地数据") { [weak self] in self?.confirmClear() }
        let buttons = NSStackView(views: [refresh, clear])
        buttons.orientation = .horizontal
        buttons.spacing = 8

        let manage = actionRow(title: "自定义搜索词",
                               detail: "给常用外号建别名，查询时一并命中",
                               buttonTitle: "管理") { [weak self] in
            self?.onNavigate?("package_ArknightEnds/custom-words/custom-words")
        }

        let body = NSStackView()
        body.orientation = .vertical
        body.alignment = .leading
        body.spacing = 12
        body.addArrangedSubview(grids)
        body.addArrangedSubview(buttons)
        body.addArrangedSubview(aeSeparator())
        body.addArrangedSubview(manage)
        grids.widthAnchor.constraint(equalTo: body.widthAnchor).isActive = true
        manage.widthAnchor.constraint(equalTo: body.widthAnchor).isActive = true

        return aeCard(title: "数据",
                      hint: "数据随程序一起分发；这里控制刷新与清理，改动写回终末地本地存储（ae_*）。",
                      body: body)
    }

    // MARK: 搜索 / 功能卡片

    private func buildSearchCard() -> NSView {
        searchRows.orientation = .vertical
        searchRows.alignment = .leading
        searchRows.spacing = 0
        return aeCard(title: "搜索",
                      hint: "控制终末地查询页支持哪些关键词（搜索词数据要先下载好）。",
                      body: searchRows)
    }

    private func buildFuncCard() -> NSView {
        funcRows.orientation = .vertical
        funcRows.alignment = .leading
        funcRows.spacing = 0
        funcRows.translatesAutoresizingMaskIntoConstraints = false

        let freq = popupRow(title: "自动更新频率",
                            detail: "检查新版本数据的间隔",
                            options: AeSettingsViewController.frequencies.map { $0.label },
                            selectedIndex: 2) { [weak self] index in
            guard let self, !self.suspend,
                  index >= 0, index < AeSettingsViewController.frequencies.count else { return }
            self.store.setAutoUpdateHours(AeSettingsViewController.frequencies[index].hours)
        }
        freq.translatesAutoresizingMaskIntoConstraints = false

        let body = NSStackView()
        body.orientation = .vertical
        body.alignment = .leading
        body.spacing = 10
        body.addArrangedSubview(funcRows)
        body.addArrangedSubview(aeSeparator())
        body.addArrangedSubview(freq)
        funcRows.widthAnchor.constraint(equalTo: body.widthAnchor).isActive = true
        freq.widthAnchor.constraint(equalTo: body.widthAnchor).isActive = true

        return aeCard(title: "功能",
                      hint: "开关值写入 ae_* 存储；改动后重新进入对应页面即生效。",
                      body: body)
    }

    // MARK: 关于卡片

    private func buildAboutCard() -> NSView {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.1.0"
        let versionLabel = aeLabel("macOS 版 \(version) · Swift + AppKit + WKWebView",
                                   size: 11.5, color: AeColors.sub)
        let nameStack = NSStackView(views: [aeLabel("方舟通行证谷子查询工具", size: 13.5), versionLabel])
        nameStack.orientation = .vertical
        nameStack.alignment = .leading
        nameStack.spacing = 2

        let check = ActionButton(title: "检查更新") { [weak self] in self?.checkUpdate() }
        checkUpdateButton = check
        let about = ActionButton(title: "关于我们") { [weak self] in
            self?.onNavigate?("packageA/aboutus/aboutus")
        }
        let repo = ActionButton(title: "项目主页") { [weak self] in
            if let url = URL(string: "https://github.com/awadwd/arknights-authorization-tool") {
                self?.onOpenURL?(url)
            }
        }
        let buttons = NSStackView(views: [check, about, repo])
        buttons.orientation = .horizontal
        buttons.spacing = 8

        let row = NSStackView(views: [nameStack, NSView(), buttons])
        row.orientation = .horizontal
        row.alignment = .centerY
        row.spacing = 12

        updateLabel.font = .systemFont(ofSize: 12)
        updateLabel.textColor = AeColors.sub
        updateLabel.isHidden = true
        updateLabel.preferredMaxLayoutWidth = 820

        let disclaimer = aeLabel("本程序为第三方工具，与鹰角网络无关。数据版权归原作者所有。",
                                 size: 11.5, color: AeColors.sub)
        disclaimer.maximumNumberOfLines = 2

        let body = NSStackView()
        body.orientation = .vertical
        body.alignment = .leading
        body.spacing = 10
        body.addArrangedSubview(row)
        body.addArrangedSubview(updateLabel)
        body.addArrangedSubview(aeSeparator())
        body.addArrangedSubview(disclaimer)
        row.widthAnchor.constraint(equalTo: body.widthAnchor).isActive = true

        return aeCard(title: "关于", hint: nil, body: body)
    }

    // MARK: 刷新 / 渲染

    func refresh() {
        store.readState { [weak self] state in
            guard let self else { return }
            if let state { self.state = state }
            self.render()
        }
    }

    func applyTheme(_ theme: ShellTheme) {
        // 终末地固定浅色，不随外壳主题换色
    }

    private func render() {
        suspend = true
        defer { suspend = false }
        toggles.removeAll()
        toggleActions.removeAll()

        let s = state
        metricLabels["source"]?.stringValue = aeDescribeSource(s.dataSource)
        metricLabels["version"]?.stringValue = aeBlank(s.dataVersion)
        metricLabels["update"]?.stringValue = aeBlank(s.lastUpdate)
        metricLabels["size"]?.stringValue = aeFormatChars(s.chars)
        metricLabels["boxes"]?.stringValue = s.boxCount > 0 ? "\(s.boxCount) 个" : "—"
        metricLabels["guess"]?.stringValue = s.guessCount > 0 ? "\(s.guessCount) 个" : "—"
        metricLabels["words"]?.stringValue = s.searchWordCount > 0 ? "\(s.searchWordCount) 个干员" : "—"
        metricLabels["custom"]?.stringValue = s.customWordCount > 0 ? "\(s.customWordCount) 条" : "—"

        rebuild(searchRows, rows: [
            ("英文名搜索", "支持用英文名 / 英文别名检索干员", s.enableEnglish, "enableEnglishSearch"),
            ("日文名搜索", "支持用日文名检索干员", s.enableJapanese, "enableJapaneseSearch"),
            ("外号搜索", "支持社区常用外号（依赖已下载的搜索词数据）", s.enableNickname, "enableNicknameSearch"),
        ])
        rebuild(funcRows, rows: [
            ("启用预测通行证", "显示官方尚未公布、由社区预测的新盒号", s.enableGuess, "enableGuessData"),
            ("开启市价展示", "在干员列表里显示第三方平台（千岛）的参考价", s.showMarketPrice, "showMarketPrice"),
            ("干员数据自动更新", "检测到新版本数据时自动下载", s.autoUpdate, "@autoupdate"),
        ])
        let index = AeSettingsViewController.frequencies.firstIndex { $0.hours == s.autoUpdateHours } ?? 2
        frequencyPopup?.selectItem(at: index)
        frequencyPopup?.isEnabled = s.autoUpdate
    }

    private func rebuild(_ target: NSStackView, rows: [(String, String, Bool, String)]) {
        target.arrangedSubviews.forEach { $0.removeFromSuperview() }
        // 弹窗行单独记一份回调：它的 action 不是开关
        for (index, row) in rows.enumerated() {
            let view = toggleRow(title: row.0, detail: row.1, value: row.2,
                                 last: index == rows.count - 1) { [weak self] value in
                guard let self, !self.suspend else { return }
                if row.3 == "@autoupdate" {
                    self.state.autoUpdate = value
                    self.frequencyPopup?.isEnabled = value
                    self.store.setAutoUpdate(value)
                    return
                }
                if row.3 == "showMarketPrice" {
                    if value {
                        self.confirmMarketPrice()
                    } else {
                        self.state.showMarketPrice = false
                        self.store.setBool("showMarketPrice", false)
                    }
                    return
                }
                self.state.setFeature(row.3, value)
                self.store.setBool(row.3, value)
            }
            target.addArrangedSubview(view)
            view.widthAnchor.constraint(equalTo: target.widthAnchor).isActive = true
        }
    }

    private func confirmMarketPrice() {
        // 先按「关闭」写回，用户同意后再打开 —— 否则弹窗期间页面已经按开启渲染
        store.setBool("showMarketPrice", false)
        let alert = NSAlert()
        alert.messageText = "免责声明"
        alert.informativeText = """
        市价信息来源于第三方平台（千岛 APP），仅供参考。

        1. 不保证价格的真实性与准确性；
        2. 价格可能随市场波动实时变化；
        3. 请以实际成交价为准；
        4. 因依赖此信息造成的损失，本程序不承担责任。
        """
        alert.alertStyle = .informational
        alert.addButton(withTitle: "同意并开启")
        alert.addButton(withTitle: "取消")
        if alert.runModal() == .alertFirstButtonReturn {
            state.showMarketPrice = true
            store.setBool("showMarketPrice", true)
        } else {
            suspend = true
            if let sw = toggles["开启市价展示"] { sw.state = .off }
            suspend = false
            state.showMarketPrice = false
            store.setBool("showMarketPrice", false)
        }
    }

    private func refreshFromWeb() {
        if busy { return }
        busy = true
        refreshButton?.isEnabled = false
        refreshButton?.title = "刷新中…"
        store.refreshData { [weak self] _ in
            guard let self else { return }
            self.busy = false
            self.refreshButton?.isEnabled = true
            self.refreshButton?.title = "刷新数据"
            self.refresh()
        }
    }

    private func confirmClear() {
        let alert = NSAlert()
        alert.messageText = "清空本地数据？"
        alert.informativeText = "会删除已下载的盒号、预测盒号与搜索词数据，并切回国内源。\n清空后请回到首页重新下载，否则查询页会没有数据。"
        alert.alertStyle = .warning
        alert.addButton(withTitle: "清空")
        alert.addButton(withTitle: "取消")
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        store.clearData { [weak self] in
            DispatchQueue.main.async {
                self?.refresh()
            }
        }
    }

    // MARK: 检查更新

    private func checkUpdate() {
        if let url = pendingUpdateURL {
            onOpenURL?(url)
            return
        }
        if updateChecking { return }
        updateChecking = true
        updateLabel.isHidden = false
        updateLabel.stringValue = "正在连接 GitHub 检查更新…"
        checkUpdateButton?.isEnabled = false
        checkUpdateButton?.title = "检查中…"

        MacUpdateService.checkForUpdate(includePrerelease: false) { [weak self] result in
            DispatchQueue.main.async {
                guard let self else { return }
                self.updateChecking = false
                self.checkUpdateButton?.isEnabled = true
                let current = MacUpdateService.currentVersion
                switch result {
                case .success(let rel):
                    if let rel {
                        self.pendingUpdateURL = rel.downloadUrl ?? rel.pageUrl
                        let title = (rel.name.isEmpty || rel.name == rel.tag) ? "" : "（\(rel.tag) \(rel.name)）"
                        self.updateLabel.stringValue =
                            "发现新版本 macOS \(rel.version)\(title)（当前 \(current)）。"
                            + "点「下载更新」打开下载链接，替换 .app 即可，本地数据保留。"
                        self.checkUpdateButton?.title = "下载更新"
                    } else {
                        self.pendingUpdateURL = nil
                        self.updateLabel.stringValue = "已是最新版本（\(current)）。"
                        self.checkUpdateButton?.title = "检查更新"
                    }
                case .failure(let error):
                    self.pendingUpdateURL = nil
                    self.updateLabel.stringValue = "检查更新失败：\(error.localizedDescription)"
                    self.checkUpdateButton?.title = "重试"
                }
            }
        }
    }

    // MARK: 组件工厂（与 Settings.swift 同款，终末地固定浅色）

    private func toggleRow(title: String, detail: String, value: Bool,
                           last: Bool = false,
                           onChange: @escaping (Bool) -> Void) -> NSView {
        let row = NSStackView()
        row.orientation = .horizontal
        row.spacing = 12
        row.alignment = .centerY

        let texts = NSStackView()
        texts.orientation = .vertical
        texts.spacing = 2
        texts.alignment = .leading
        texts.addArrangedSubview(aeLabel(title, size: 13.5))
        let detailLabel = aeLabel(detail, size: 11.5, color: AeColors.sub)
        detailLabel.maximumNumberOfLines = 2
        detailLabel.preferredMaxLayoutWidth = 620
        texts.addArrangedSubview(detailLabel)

        let toggle = NSSwitch()
        toggle.state = value ? .on : .off
        toggle.controlSize = .small
        toggle.setContentHuggingPriority(.required, for: .horizontal)
        toggle.target = self
        toggle.action = #selector(toggleChanged(_:))
        toggle.identifier = NSUserInterfaceItemIdentifier(title)
        toggleActions[ObjectIdentifier(toggle)] = onChange
        toggles[title] = toggle

        row.addArrangedSubview(texts)
        row.addArrangedSubview(NSView())
        row.addArrangedSubview(toggle)
        row.heightAnchor.constraint(greaterThanOrEqualToConstant: last ? 40 : 46).isActive = true
        return row
    }

    private func actionRow(title: String, detail: String, buttonTitle: String,
                           action: @escaping () -> Void) -> NSView {
        let row = NSStackView()
        row.orientation = .horizontal
        row.spacing = 12
        row.alignment = .centerY

        let texts = NSStackView()
        texts.orientation = .vertical
        texts.spacing = 2
        texts.alignment = .leading
        texts.addArrangedSubview(aeLabel(title, size: 13.5))
        let detailLabel = aeLabel(detail, size: 11.5, color: AeColors.sub)
        detailLabel.maximumNumberOfLines = 2
        detailLabel.preferredMaxLayoutWidth = 620
        texts.addArrangedSubview(detailLabel)

        let button = ActionButton(title: buttonTitle, handler: action)
        button.setContentHuggingPriority(.required, for: .horizontal)

        row.addArrangedSubview(texts)
        row.addArrangedSubview(NSView())
        row.addArrangedSubview(button)
        row.heightAnchor.constraint(greaterThanOrEqualToConstant: 46).isActive = true
        return row
    }

    private func popupRow(title: String, detail: String, options: [String],
                          selectedIndex: Int, onChange: @escaping (Int) -> Void) -> NSView {
        let row = NSStackView()
        row.orientation = .horizontal
        row.spacing = 12
        row.alignment = .centerY

        let texts = NSStackView()
        texts.orientation = .vertical
        texts.spacing = 2
        texts.alignment = .leading
        texts.addArrangedSubview(aeLabel(title, size: 13.5))
        let detailLabel = aeLabel(detail, size: 11.5, color: AeColors.sub)
        detailLabel.maximumNumberOfLines = 2
        detailLabel.preferredMaxLayoutWidth = 560
        texts.addArrangedSubview(detailLabel)

        let popup = NSPopUpButton(frame: .zero, pullsDown: false)
        for option in options { popup.addItem(withTitle: option) }
        if selectedIndex >= 0 && selectedIndex < popup.numberOfItems {
            popup.selectItem(at: selectedIndex)
        }
        popup.controlSize = .regular
        popup.setContentHuggingPriority(.required, for: .horizontal)
        popup.target = self
        popup.action = #selector(frequencyChanged(_:))
        popupActions[ObjectIdentifier(popup)] = onChange
        frequencyPopup = popup

        row.addArrangedSubview(texts)
        row.addArrangedSubview(NSView())
        row.addArrangedSubview(popup)
        row.heightAnchor.constraint(greaterThanOrEqualToConstant: 46).isActive = true
        return row
    }

    @objc private func toggleChanged(_ sender: NSSwitch) {
        toggleActions[ObjectIdentifier(sender)]?(sender.state == .on)
    }

    @objc private func frequencyChanged(_ sender: NSPopUpButton) {
        popupActions[ObjectIdentifier(sender)]?(sender.indexOfSelectedItem)
    }
}

private extension AeState {
    /// 按存储键回填内存态（render 重绘前保持一致）。
    mutating func setFeature(_ key: String, _ value: Bool) {
        switch key {
        case "enableEnglishSearch": enableEnglish = value
        case "enableJapaneseSearch": enableJapanese = value
        case "enableNicknameSearch": enableNickname = value
        case "enableGuessData": enableGuess = value
        case "showMarketPrice": showMarketPrice = value
        case "autoUpdate": autoUpdate = value
        default: break
        }
    }
}
