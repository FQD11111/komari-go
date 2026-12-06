import UIKit
import WebKit

final class WebViewController: UIViewController {
    private static let bgColor = UIColor(
        red: 5.0 / 255.0,
        green: 7.0 / 255.0,
        blue: 13.0 / 255.0,
        alpha: 1.0
    )

    private var webView: WKWebView!
    private var bridge: NativeBridge!

    override var preferredStatusBarStyle: UIStatusBarStyle {
        .lightContent
    }

    override var prefersStatusBarHidden: Bool {
        false
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Self.bgColor

        bridge = NativeBridge(viewController: self)

        let contentController = WKUserContentController()
        contentController.addUserScript(bridge.makeBootstrapUserScript())
        contentController.add(WeakScriptMessageHandler(delegate: bridge), name: NativeBridge.handlerName)

        let config = WKWebViewConfiguration()
        config.userContentController = contentController
        config.allowsInlineMediaPlayback = true

        webView = WKWebView(frame: .zero, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.isOpaque = false
        webView.backgroundColor = Self.bgColor
        webView.allowsBackForwardNavigationGestures = false
        webView.navigationDelegate = self

        let scrollView = webView.scrollView
        scrollView.backgroundColor = Self.bgColor
        scrollView.bounces = false
        scrollView.alwaysBounceVertical = false
        scrollView.alwaysBounceHorizontal = false
        scrollView.bouncesZoom = false
        scrollView.minimumZoomScale = 1.0
        scrollView.maximumZoomScale = 1.0
        scrollView.contentInsetAdjustmentBehavior = .never
        scrollView.showsVerticalScrollIndicator = false
        scrollView.showsHorizontalScrollIndicator = false
        scrollView.delegate = self

        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])

        bridge.attach(webView: webView)
        loadLocalWebApp()
    }

    deinit {
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: NativeBridge.handlerName)
    }

    private func loadLocalWebApp() {
        let indexURL = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Resources/web")
            ?? Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web")
        guard let fileURL = indexURL else {
            return
        }
        let readAccessURL = fileURL.deletingLastPathComponent()
        webView.loadFileURL(fileURL, allowingReadAccessTo: readAccessURL)
    }
}

extension WebViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        bridge.syncConfigToWebView()
    }
}

extension WebViewController: UIScrollViewDelegate {
    func viewForZooming(in scrollView: UIScrollView) -> UIView? {
        nil
    }
}
