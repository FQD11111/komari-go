import Foundation
import UIKit
import WebKit

final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var delegate: WKScriptMessageHandler?

    init(delegate: WKScriptMessageHandler) {
        self.delegate = delegate
        super.init()
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        delegate?.userContentController(userContentController, didReceive: message)
    }
}

final class NativeBridge: NSObject, WKScriptMessageHandler {
    static let handlerName = "bridge"

    private enum ConfigKey {
        static let host = "host"
        static let username = "username"
        static let token = "token"
        static let refreshSec = "refreshSec"
    }

    private weak var viewController: UIViewController?
    private weak var webView: WKWebView?
    private weak var activeToastView: UIView?
    private var toastDismissWorkItem: DispatchWorkItem?
    private let defaults = UserDefaults.standard
    private let session: URLSession

    init(viewController: UIViewController) {
        self.viewController = viewController
        self.defaults.register(defaults: [ConfigKey.refreshSec: 5])

        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 12
        config.timeoutIntervalForResource = 20
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCache = nil
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        self.session = URLSession(configuration: config)

        super.init()
    }

    deinit {
        session.invalidateAndCancel()
    }

    func attach(webView: WKWebView) {
        self.webView = webView
    }

    func makeBootstrapUserScript() -> WKUserScript {
        let initialConfigLiteral = jsonStringLiteral(readConfigJSONString())
        let source = """
        (function() {
          if (typeof window.__nativeConfig !== "string") {
            window.__nativeConfig = \(initialConfigLiteral);
          }
          window.NativeBridge = {
            getConfig: function() {
              return typeof window.__nativeConfig === "string" ? window.__nativeConfig : "{}";
            },
            setConfig: function(jsonString) {
              var raw = typeof jsonString === "string" ? jsonString : JSON.stringify(jsonString || {});
              window.__nativeConfig = raw;
              window.webkit.messageHandlers.bridge.postMessage({
                k: "setConfig",
                json: raw
              });
            },
            request: function(reqId, method, path, body) {
              window.webkit.messageHandlers.bridge.postMessage({
                k: "request",
                reqId: reqId == null ? "" : String(reqId),
                method: method == null ? "GET" : String(method),
                path: path == null ? "/" : String(path),
                body: body == null ? "" : String(body)
              });
            },
            toast: function(msg) {
              window.webkit.messageHandlers.bridge.postMessage({
                k: "toast",
                msg: msg == null ? "" : String(msg)
              });
            },
            vibrate: function(ms) {
              window.webkit.messageHandlers.bridge.postMessage({
                k: "vibrate",
                ms: Number(ms) || 8
              });
            }
          };
        })();
        """
        return WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }

    func syncConfigToWebView() {
        let literal = jsonStringLiteral(readConfigJSONString())
        let js = "window.__nativeConfig = \(literal);"
        runOnMain { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard message.name == Self.handlerName,
              let payload = message.body as? [String: Any],
              let kind = payload["k"] as? String else {
            return
        }

        switch kind {
        case "setConfig":
            let json = payload["json"] as? String ?? "{}"
            saveConfig(from: json)
        case "request":
            let reqId = payload["reqId"] as? String ?? ""
            let method = payload["method"] as? String ?? "GET"
            let path = payload["path"] as? String ?? "/"
            let body = payload["body"] as? String ?? ""
            performRequest(reqId: reqId, method: method, path: path, body: body)
        case "toast":
            let msg = payload["msg"] as? String ?? ""
            showToast(msg)
        case "vibrate":
            let ms = (payload["ms"] as? NSNumber)?.intValue ?? 8
            triggerHaptic(ms: ms)
        default:
            break
        }
    }

    // MARK: - Config Persistence

    private func readConfigJSONString() -> String {
        let refreshSec: Int
        if let stored = defaults.object(forKey: ConfigKey.refreshSec) as? NSNumber {
            refreshSec = stored.intValue
        } else {
            refreshSec = 5
        }

        let obj: [String: Any] = [
            ConfigKey.host: defaults.string(forKey: ConfigKey.host) ?? "",
            ConfigKey.username: defaults.string(forKey: ConfigKey.username) ?? "",
            ConfigKey.token: defaults.string(forKey: ConfigKey.token) ?? "",
            ConfigKey.refreshSec: refreshSec
        ]

        guard let data = try? JSONSerialization.data(withJSONObject: obj, options: []),
              let json = String(data: data, encoding: .utf8) else {
            return "{\"host\":\"\",\"username\":\"\",\"token\":\"\",\"refreshSec\":5}"
        }
        return json
    }

    private func saveConfig(from jsonString: String) {
        guard let data = jsonString.data(using: .utf8),
              let dict = try? JSONSerialization.jsonObject(with: data, options: []) as? [String: Any] else {
            return
        }

        if let host = dict[ConfigKey.host] as? String {
            defaults.set(host, forKey: ConfigKey.host)
        }
        if let username = dict[ConfigKey.username] as? String {
            defaults.set(username, forKey: ConfigKey.username)
        }
        if let token = dict[ConfigKey.token] as? String {
            defaults.set(token, forKey: ConfigKey.token)
        }
        if let refreshNum = dict[ConfigKey.refreshSec] as? NSNumber {
            defaults.set(refreshNum.intValue, forKey: ConfigKey.refreshSec)
        }
    }

    // MARK: - Networking

    private func performRequest(reqId: String, method: String, path: String, body: String) {
        let rawHost = (defaults.string(forKey: ConfigKey.host) ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "/+$", with: "", options: .regularExpression)

        let trimmedPath = path.trimmingCharacters(in: .whitespacesAndNewlines)
        let normalizedPath: String
        if trimmedPath.isEmpty {
            normalizedPath = "/"
        } else if trimmedPath.hasPrefix("/") {
            normalizedPath = trimmedPath
        } else {
            normalizedPath = "/" + trimmedPath
        }

        guard !rawHost.isEmpty,
              let url = URL(string: rawHost + normalizedPath),
              let scheme = url.scheme,
              !scheme.isEmpty else {
            deliverResult(
                reqId: reqId,
                ok: false,
                status: 0,
                body: makeErrorJSON("无效的服务器地址"),
                didUpdateToken: false
            )
            return
        }

        let upperMethod = method.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 12)
        request.httpMethod = upperMethod.isEmpty ? "GET" : upperMethod
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("KomariGo-iOS/2.0", forHTTPHeaderField: "User-Agent")

        let token = defaults.string(forKey: ConfigKey.token) ?? ""
        if !token.isEmpty {
            request.setValue("session_token=\(token)", forHTTPHeaderField: "Cookie")
        }

        if !body.isEmpty {
            request.httpBody = body.data(using: .utf8)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }

        let task = session.dataTask(with: request) { [weak self] data, response, error in
            guard let self = self else { return }

            if let error = error {
                self.deliverResult(
                    reqId: reqId,
                    ok: false,
                    status: 0,
                    body: self.makeErrorJSON(error.localizedDescription),
                    didUpdateToken: false
                )
                return
            }

            guard let httpResponse = response as? HTTPURLResponse else {
                self.deliverResult(
                    reqId: reqId,
                    ok: false,
                    status: 0,
                    body: self.makeErrorJSON("无效的网络响应"),
                    didUpdateToken: false
                )
                return
            }

            var didUpdateToken = false
            if let extractedToken = self.extractSessionToken(from: httpResponse, url: url),
               !extractedToken.isEmpty {
                self.defaults.set(extractedToken, forKey: ConfigKey.token)
                didUpdateToken = true
            }

            let statusCode = httpResponse.statusCode
            let ok = (200...299).contains(statusCode)
            let responseBody: String
            if let data = data, let text = String(data: data, encoding: .utf8) {
                responseBody = text
            } else {
                responseBody = ""
            }

            let finalBody: String
            if !ok && responseBody.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                finalBody = self.makeErrorJSON("HTTP \(statusCode)")
            } else {
                finalBody = responseBody
            }

            self.deliverResult(
                reqId: reqId,
                ok: ok,
                status: statusCode,
                body: finalBody,
                didUpdateToken: didUpdateToken
            )
        }
        task.resume()
    }

    private func extractSessionToken(from response: HTTPURLResponse, url: URL) -> String? {
        var stringHeaders: [String: String] = [:]
        for (key, value) in response.allHeaderFields {
            if let k = key as? String, let v = value as? String {
                stringHeaders[k] = v
            }
        }

        let cookies = HTTPCookie.cookies(withResponseHeaderFields: stringHeaders, for: url)
        if let cookie = cookies.first(where: { $0.name == "session_token" }), !cookie.value.isEmpty {
            return cookie.value
        }

        guard let setCookie = response.value(forHTTPHeaderField: "Set-Cookie"),
              !setCookie.isEmpty else {
            return nil
        }

        let pattern = "(?:^|[;,\\s])session_token=([^;\\r\\n]+)"
        guard let regex = try? NSRegularExpression(pattern: pattern, options: []),
              let match = regex.firstMatch(
                in: setCookie,
                options: [],
                range: NSRange(setCookie.startIndex..., in: setCookie)
              ),
              let valueRange = Range(match.range(at: 1), in: setCookie) else {
            return nil
        }

        let rawValue = String(setCookie[valueRange]).trimmingCharacters(in: .whitespacesAndNewlines)
        return rawValue.isEmpty ? nil : rawValue
    }

    private func deliverResult(
        reqId: String,
        ok: Bool,
        status: Int,
        body: String,
        didUpdateToken: Bool
    ) {
        let reqIdLiteral = jsonStringLiteral(reqId)
        let okLiteral = jsonBoolLiteral(ok)
        let statusLiteral = jsonIntLiteral(status)
        let bodyLiteral = jsonStringLiteral(body)

        runOnMain { [weak self] in
            guard let self = self, let webView = self.webView else { return }
            if didUpdateToken {
                let configLiteral = self.jsonStringLiteral(self.readConfigJSONString())
                webView.evaluateJavaScript("window.__nativeConfig = \(configLiteral);", completionHandler: nil)
            }
            let js = "window.__bridgeResult(\(reqIdLiteral), \(okLiteral), \(statusLiteral), \(bodyLiteral));"
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    // MARK: - Native UI Feedback

    private func showToast(_ message: String) {
        let trimmed = message.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }

        runOnMain { [weak self] in
            guard let self = self, let hostView = self.viewController?.view ?? self.webView else { return }

            self.toastDismissWorkItem?.cancel()
            self.activeToastView?.removeFromSuperview()

            let container = UIView()
            container.translatesAutoresizingMaskIntoConstraints = false
            container.backgroundColor = UIColor(red: 18.0 / 255.0, green: 24.0 / 255.0, blue: 40.0 / 255.0, alpha: 0.94)
            container.layer.cornerRadius = 18
            container.layer.borderWidth = 1
            container.layer.borderColor = UIColor.white.withAlphaComponent(0.14).cgColor
            container.alpha = 0

            let label = UILabel()
            label.translatesAutoresizingMaskIntoConstraints = false
            label.text = trimmed
            label.textColor = .white
            label.font = .systemFont(ofSize: 13.5, weight: .medium)
            label.numberOfLines = 2
            label.textAlignment = .center

            container.addSubview(label)
            hostView.addSubview(container)

            NSLayoutConstraint.activate([
                label.topAnchor.constraint(equalTo: container.topAnchor, constant: 10),
                label.bottomAnchor.constraint(equalTo: container.bottomAnchor, constant: -10),
                label.leadingAnchor.constraint(equalTo: container.leadingAnchor, constant: 16),
                label.trailingAnchor.constraint(equalTo: container.trailingAnchor, constant: -16),

                container.centerXAnchor.constraint(equalTo: hostView.centerXAnchor),
                container.leadingAnchor.constraint(greaterThanOrEqualTo: hostView.leadingAnchor, constant: 24),
                container.trailingAnchor.constraint(lessThanOrEqualTo: hostView.trailingAnchor, constant: -24),
                container.bottomAnchor.constraint(equalTo: hostView.safeAreaLayoutGuide.bottomAnchor, constant: -24)
            ])

            self.activeToastView = container

            UIView.animate(withDuration: 0.2) {
                container.alpha = 1
            }

            let workItem = DispatchWorkItem { [weak self, weak container] in
                guard let container = container else { return }
                UIView.animate(withDuration: 0.2, animations: {
                    container.alpha = 0
                }, completion: { _ in
                    container.removeFromSuperview()
                    if self?.activeToastView === container {
                        self?.activeToastView = nil
                    }
                })
            }
            self.toastDismissWorkItem = workItem
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.2, execute: workItem)
        }
    }

    private func triggerHaptic(ms: Int) {
        runOnMain {
            let style: UIImpactFeedbackGenerator.FeedbackStyle = ms >= 12 ? .medium : .light
            let generator = UIImpactFeedbackGenerator(style: style)
            generator.prepare()
            generator.impactOccurred()
        }
    }

    // MARK: - JSON Helpers

    private func makeErrorJSON(_ message: String) -> String {
        let obj: [String: String] = [
            "status": "error",
            "message": message
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: obj, options: []),
              let json = String(data: data, encoding: .utf8) else {
            return "{\"status\":\"error\",\"message\":\"Unknown error\"}"
        }
        return json
    }

    private func jsonStringLiteral(_ value: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
              var encoded = String(data: data, encoding: .utf8),
              encoded.count >= 2 else {
            return "\"\""
        }
        encoded.removeFirst()
        encoded.removeLast()
        return encoded
            .replacingOccurrences(of: "\u{2028}", with: "\\u2028")
            .replacingOccurrences(of: "\u{2029}", with: "\\u2029")
    }

    private func jsonBoolLiteral(_ value: Bool) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
              var encoded = String(data: data, encoding: .utf8),
              encoded.count >= 2 else {
            return value ? "true" : "false"
        }
        encoded.removeFirst()
        encoded.removeLast()
        return encoded
    }

    private func jsonIntLiteral(_ value: Int) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
              var encoded = String(data: data, encoding: .utf8),
              encoded.count >= 2 else {
            return String(value)
        }
        encoded.removeFirst()
        encoded.removeLast()
        return encoded
    }

    private func runOnMain(_ block: @escaping () -> Void) {
        if Thread.isMainThread {
            block()
        } else {
            DispatchQueue.main.async(execute: block)
        }
    }
}
