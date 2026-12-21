import AppKit
import WebKit

final class Fixture: NSObject, WKScriptMessageHandler {
    var web: WKWebView!
    let video: String
    init(_ video: String) { self.video = video }
    func run(_ path: String) throws {
        let origin = "https://com.stremiolite.legacy"
        let html = try String(contentsOfFile: path, encoding: .utf8)
            .replacingOccurrences(of: "__ORIGIN__", with: origin)
            .replacingOccurrences(of: "__VIDEO__", with: video)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.add(self, name: "trailer")
        config.userContentController.addUserScript(WKUserScript(
            source: "if(location.pathname.indexOf('/embed/')===0)window.webkit.messageHandlers.trailer.postMessage({event:'identity',value:document.referrer});",
            injectionTime: .atDocumentStart, forMainFrameOnly: false))
        web = WKWebView(frame: .zero, configuration: config)
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        let window = NSWindow(contentRect: CGRect(x:40,y:40,width:640,height:360),
            styleMask:[.titled],backing:.buffered,defer:false)
        window.contentView = web
        window.makeKeyAndOrderFront(nil)
        app.activate(ignoringOtherApps: true)
        web.loadHTMLString(html, baseURL:URL(string:origin+"/"))
        DispatchQueue.main.asyncAfter(deadline:.now()+22) {
            print("Fixture \(self.video): timeout before playback evidence")
            exit(3)
        }
        withExtendedLifetime(window) { app.run() }
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String:Any], let event = body["event"] as? String else { return }
        if event == "identity" {
            let expected = body["value"] as? String == "https://com.stremiolite.legacy/"
            print("Fixture \(video): YouTube received expected referrer = \(expected)")
        } else if message.frameInfo.isMainFrame {
            print("Fixture \(video): \(event) \(body["value"] ?? "")")
            if event == "playing" { exit(0) }
            if event == "error" || event == "network" { exit(2) }
        }
    }
}
guard CommandLine.arguments.count == 3 else { exit(1) }
let fixture = Fixture(CommandLine.arguments[2])
try fixture.run(CommandLine.arguments[1])
