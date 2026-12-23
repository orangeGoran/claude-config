// Shipyard, the Mac app of the plans dashboard: one window that shows the dashboard page, plus the ⌘ menu keys that a browser keeps for itself.
// Plain AppKit + WebKit. Build it with `npm run build-app` (apps/plans-mac/build.mjs).
// The menu calls the page only through its window.dashboard hooks (apps/dashboard/page/js/main.js).
// Closing the window hides it: the page stays loaded, and runs and chats never stop (they run under the server).
// Run with -message, the program only sends one notification with the Shipyard icon and exits (see sendNotification).
// Native parts: Allow / Deny on a permission ask notification, the Dock badge, keep awake, the reload after a server
// restart, the update bar (Build and install) and shipyard:// links (pageURL). The app calls the server natively only on appURL.
import AppKit
import UserNotifications
import WebKit

/// The dashboard URL that build.mjs wrote into Info.plist, else https://shipyard.test.
let appURL: URL = {
  let s = Bundle.main.object(forInfoDictionaryKey: "PlansURL") as? String ?? "https://shipyard.test"
  return URL(string: s) ?? URL(string: "https://shipyard.test")!
}()

/// Gives the origin of a URL as scheme, host and port (443 when an https URL has no port, 80 for http).
func origin(_ url: URL?) -> (String, String, Int)? {
  guard let url = url, let scheme = url.scheme?.lowercased(), let host = url.host?.lowercased() else { return nil }
  let port = url.port ?? (scheme == "https" ? 443 : scheme == "http" ? 80 : -1)
  return (scheme, host, port)
}

let appOrigin = origin(appURL)

/// True when the URL has the app's origin: the same scheme, host and port.
func sameOrigin(_ url: URL?) -> Bool {
  guard let a = appOrigin, let b = origin(url) else { return false }
  return a.0 == b.0 && a.1 == b.1 && a.2 == b.2
}

/// The link type that build.mjs registers in Info.plist (LINK_SCHEME): the server's /open page sends these links.
let linkScheme = "shipyard"

/// Gives the dashboard page of a shipyard:// link: shipyard://open/?checklist=a → <appURL>/?checklist=a.
/// The page is always the root path, so a link can only select what the page shows. nil for another scheme or host.
func pageURL(fromLink link: URL) -> URL? {
  guard link.scheme?.lowercased() == linkScheme, link.host?.lowercased() == "open",
        let parts = URLComponents(url: link, resolvingAgainstBaseURL: false),
        var out = URLComponents(url: appURL, resolvingAgainstBaseURL: false) else { return nil }
  out.path = "/"
  out.percentEncodedQuery = parts.percentEncodedQuery
  out.fragment = nil
  return out.url
}

/// Gives the URL of a server path (for example "/api/app") on the app's origin.
func apiURL(_ path: String) -> URL {
  return URL(string: path, relativeTo: appURL)?.absoluteURL ?? appURL
}

/// The script that reads the page's status hook; null when the page has no such hook (an older page).
let statusScript = "window.dashboard && window.dashboard.appStatus ? window.dashboard.appStatus() : null"

/// Gives the last `n` lines of a text that are not empty.
func lastLines(_ s: String, _ n: Int) -> String {
  return s.split(separator: "\n", omittingEmptySubsequences: true).suffix(n).joined(separator: "\n")
}

/// Escapes text for an HTML page.
func htmlEscape(_ s: String) -> String {
  return s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
    .replacingOccurrences(of: ">", with: "&gt;").replacingOccurrences(of: "\"", with: "&quot;")
}

/// The page zoom steps of ⌘+ and ⌘−, as in Safari.
let zoomSteps: [CGFloat] = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]

/// Gives the next zoom step up (+1) or down (−1) from a zoom, inside zoomSteps.
func nextZoom(_ zoom: CGFloat, _ dir: Int) -> CGFloat {
  if dir > 0 { return zoomSteps.first { $0 > zoom + 0.001 } ?? zoomSteps.last! }
  return zoomSteps.last { $0 < zoom - 0.001 } ?? zoomSteps.first!
}

/// The height of the page's header row in points at zoom 1 (header.mainhd in apps/dashboard/page/js/shell/base.css).
let headerHeight: CGFloat = 40
/// The left padding that the header needs in points, so its buttons start right of the window buttons.
let headerInset: CGFloat = 80

/// The app's own script in each dashboard page (WKUserScript, after the page loads). It makes the page's header row
/// the title bar: room on the left for the window buttons (--macinset), and a drag or double-click on an empty part of
/// the header moves or zooms the window.
/// It posts "header" when the page has the header, so a page without it (the waiting page) keeps the normal title bar.
/// The header stays in every view, also in Files changed.
/// It reads only header.mainhd, its parts (.hdl, #stabs, .hright) and its layout box in apps/dashboard/page/.
let headerScript = """
(() => {
  const hd = document.querySelector('header.mainhd');
  const app = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.plans;
  if (!hd || !app) return;
  document.documentElement.classList.add('shipyard');
  const st = document.createElement('style');
  st.textContent = '.shipyard header.mainhd { padding-left: var(--macinset, 80px); }';
  document.head.appendChild(st);
  const empty = (t) => t === hd || (t.matches && t.matches('.hdl, #stabs, .hright'));
  document.addEventListener('mousedown', (e) => { if (e.button === 0 && e.detail === 1 && empty(e.target)) app.postMessage('drag'); });
  document.addEventListener('dblclick', (e) => { if (empty(e.target)) app.postMessage('zoom'); });
  app.postMessage('header');
})();
"""

/// A web view that keeps its last mouse-down, so the page can start a window drag from its header.
final class PageView: WKWebView {
  var lastMouseDown: NSEvent?
  override func mouseDown(with event: NSEvent) {
    lastMouseDown = event
    super.mouseDown(with: event)
  }
}

// --- notifications: the program as a notifier with the flags of terminal-notifier

/// The category of a permission ask notification: Allow (the Mac must be unlocked first) and Deny.
func askCategory() -> UNNotificationCategory {
  let allow = UNNotificationAction(identifier: "allow", title: "Allow", options: [.authenticationRequired])
  let deny = UNNotificationAction(identifier: "deny", title: "Deny", options: [.destructive])
  return UNNotificationCategory(identifier: "plans-ask", actions: [allow, deny], intentIdentifiers: [], options: [])
}

/// Gives the -flag value pairs of a terminal-notifier command line (-title, -subtitle, -message, -open, -group),
/// plus the Shipyard flags of a permission ask (-askProject, -askSlug, -askId). A flag without a value is left out.
func notifierArgs(_ args: [String]) -> [String: String] {
  var out: [String: String] = [:]
  var i = 0
  while i < args.count {
    let a = args[i]
    if a.hasPrefix("-") && a.count > 1 && i + 1 < args.count {
      out[String(a.dropFirst())] = args[i + 1]
      i += 2
    } else {
      i += 1
    }
  }
  return out
}

/// Sends one notification from the Shipyard bundle, so it shows the Shipyard icon. A click opens the -open URL
/// in the app (AppDelegate.userNotificationCenter). A notification with the same -group replaces the older one.
/// With -askProject, -askSlug and -askId it is a permission ask with Allow and Deny (category plans-ask).
/// Gives 0 when the notification was sent, and 1 when the owner has not allowed Shipyard notifications or the
/// system refused it: the caller then uses its next notifier (terminal-notifier).
func sendNotification(_ opts: [String: String]) -> Int32 {
  let center = UNUserNotificationCenter.current()
  let wait = DispatchSemaphore(value: 0)
  center.setNotificationCategories([askCategory()])
  // the category must be known before the notification that uses it is added
  let categories = DispatchSemaphore(value: 0)
  center.getNotificationCategories { _ in categories.signal() }
  _ = categories.wait(timeout: .now() + 2)
  var status = UNAuthorizationStatus.notDetermined
  center.getNotificationSettings { s in
    status = s.authorizationStatus
    wait.signal()
  }
  if wait.wait(timeout: .now() + 5) == .timedOut { return notifyFail("no answer from the notification center") }
  if status == .notDetermined {
    // the first notification asks the owner; this one goes to the next notifier, the later ones come from Shipyard
    var why = ""
    center.requestAuthorization(options: [.alert, .sound]) { _, err in
      why = err.map { $0.localizedDescription } ?? ""
      wait.signal()
    }
    _ = wait.wait(timeout: .now() + 2)
    return notifyFail("notifications not allowed yet, asked the owner" + (why.isEmpty ? "" : ": " + why))
  }
  if status != .authorized && status != .provisional {
    return notifyFail("notifications are off in System Settings → Notifications → Shipyard (status \(status.rawValue))")
  }
  let content = UNMutableNotificationContent()
  content.title = opts["title"] ?? "Shipyard"
  if let sub = opts["subtitle"], !sub.isEmpty { content.subtitle = sub }
  content.body = opts["message"] ?? ""
  var info: [String: Any] = [:]
  if let open = opts["open"] { info["open"] = open }
  if let project = opts["askProject"], let slug = opts["askSlug"], let askId = opts["askId"] {
    content.categoryIdentifier = "plans-ask"
    info["ask"] = ["project": project, "slug": slug, "id": askId]
  }
  content.userInfo = info
  let id = opts["group"].flatMap { $0.isEmpty ? nil : $0 } ?? UUID().uuidString
  var sent = false
  var why = ""
  center.add(UNNotificationRequest(identifier: id, content: content, trigger: nil)) { err in
    sent = err == nil
    why = err.map { $0.localizedDescription } ?? ""
    wait.signal()
  }
  if wait.wait(timeout: .now() + 5) == .timedOut { return notifyFail("the notification center did not answer") }
  return sent ? 0 : notifyFail("the system refused the notification: " + why)
}

/// Writes why Shipyard did not send the notification to stderr, and gives 1 (the caller uses its next notifier).
func notifyFail(_ why: String) -> Int32 {
  FileHandle.standardError.write(("Shipyard: " + why + "\n").data(using: .utf8)!)
  return 1
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, UNUserNotificationCenterDelegate {
  var window: NSWindow!
  var web: PageView!
  /// The one retry timer of the waiting page.
  var retry: Timer?
  /// The URL that the waiting page loads again: the failed URL when it has the app's origin, else appURL.
  var retryURL: URL?
  /// The URL of a notification click that arrived before the window existed.
  var pendingOpen: URL?
  /// Reads the page's appStatus() every 5 s (badge, keep awake, a pending reload or relaunch).
  var statusTimer: Timer?
  /// Reads GET /api/app every 10 s, every 2 s while this app waits for its build.
  var serverTimer: Timer?
  /// The boot id of the server at the last GET /api/app; nil after a failed GET.
  var serverBoot: String?
  /// True while a reload after a server restart is in flight, so a second one does not start.
  var reloading = false
  /// True after a done build: the app restarts into it when the page holds no unsent work.
  var relaunchPending = false
  /// True while this app waits for the build that its update bar started.
  var buildWaiting = false
  /// True while the bar shows a failed build, until Try again.
  var buildFailed = false
  /// The power assertion that keeps the Mac awake while a run or a chat works.
  var awake: NSObjectProtocol?
  // the update bar at the bottom of the window
  var bar: NSView!
  var barLabel: NSTextField!
  var barSpin: NSProgressIndicator!
  var barButton: NSButton!
  var barHeight: NSLayoutConstraint!

  // before launching ends, so a click on a notification that started the app reaches userNotificationCenter
  func applicationWillFinishLaunching(_ notification: Notification) {
    UNUserNotificationCenter.current().delegate = self
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    // asks once; the answer is in System Settings → Notifications → Shipyard. Without it the server uses terminal-notifier.
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    UNUserNotificationCenter.current().setNotificationCategories([askCategory()])
    buildMenu()
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
                      styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    window.title = "Shipyard"
    window.minSize = NSSize(width: 800, height: 500)
    window.isReleasedWhenClosed = false
    window.center()
    window.setFrameAutosaveName("PlansMain")
    window.delegate = self

    // the default websiteDataStore is the persistent one: localStorage (tabs, settings) survives a quit
    let config = WKWebViewConfiguration()
    // the macOS 14 SDK (Swift 5.9) has inactiveSchedulingPolicy; an older SDK cannot compile the line, also under #available
    #if compiler(>=5.9)
    if #available(macOS 14.0, *) {
      // a hidden window keeps the page's timers (the /api/state poll, the 🔔 sound) at full speed
      config.preferences.inactiveSchedulingPolicy = .none
    }
    #endif
    // headerScript posts "header", "drag" (a mouse-down on an empty part of the header) and "zoom" (a double-click there)
    config.userContentController.add(self, name: "plans")
    config.userContentController.addUserScript(WKUserScript(source: headerScript, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    // the window holds the page and, under it, the update bar (height 0 while hidden)
    let content = NSView(frame: window.contentView?.bounds ?? .zero)
    web = PageView(frame: content.bounds, configuration: config)
    web.navigationDelegate = self
    web.uiDelegate = self
    web.pageZoom = savedZoom()
    // a two-finger pinch magnifies the view as in a browser (WebKit has it off by default); it is not kept across a quit
    web.allowsMagnification = true
    web.translatesAutoresizingMaskIntoConstraints = false
    makeBar()
    content.addSubview(web)
    content.addSubview(bar)
    barHeight = bar.heightAnchor.constraint(equalToConstant: 0)
    NSLayoutConstraint.activate([
      web.topAnchor.constraint(equalTo: content.topAnchor),
      web.leadingAnchor.constraint(equalTo: content.leadingAnchor),
      web.trailingAnchor.constraint(equalTo: content.trailingAnchor),
      web.bottomAnchor.constraint(equalTo: bar.topAnchor),
      bar.leadingAnchor.constraint(equalTo: content.leadingAnchor),
      bar.trailingAnchor.constraint(equalTo: content.trailingAnchor),
      bar.bottomAnchor.constraint(equalTo: content.bottomAnchor),
      barHeight,
    ])
    window.contentView = content
    // the keys go to the page from the start, so ⌘K and ⌘L can put the cursor in a box before the first click
    window.initialFirstResponder = web
    web.load(URLRequest(url: pendingOpen ?? appURL))
    pendingOpen = nil
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
    statusTimer = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in self?.statusTick() }
    scheduleServerPoll()
    serverTick()
  }

  // 2A: the red button and ⇧⌘W hide the window; the page stays loaded, and only ⌘Q quits
  func windowShouldClose(_ sender: NSWindow) -> Bool {
    window.orderOut(nil)
    return false
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
    return false
  }

  // a Dock click shows the window again
  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    if window.isMiniaturized { window.deminiaturize(nil) }
    window.makeKeyAndOrderFront(nil)
    return true
  }

  // the title bar puts the window buttons back after a resize and after full screen
  func windowDidResize(_ notification: Notification) { placeWindowButtons() }
  func windowDidEnterFullScreen(_ notification: Notification) { tellPageInset() }
  func windowDidExitFullScreen(_ notification: Notification) { placeWindowButtons(); tellPageInset() }

  func applicationWillTerminate(_ notification: Notification) {
    retry?.invalidate()
    retry = nil
    statusTimer?.invalidate()
    statusTimer = nil
    serverTimer?.invalidate()
    serverTimer = nil
    setAwake(false)
  }

  // --- the status poll: Dock badge, keep awake, the reload after a server restart, the relaunch after a build

  /// Reads the page's appStatus() once; nil when the page has no hook. The answer comes on the main queue.
  func readStatus(_ then: @escaping ([String: Any]?) -> Void) {
    web.evaluateJavaScript(statusScript) { r, _ in then(r as? [String: Any]) }
  }

  /// Runs every 5 s, also while the window is hidden. It sets the Dock badge to the plans that need the owner and
  /// keeps the Mac awake while something works. Only when the page holds no unsent work (typing false) does it
  /// restart into a done build, or reload a page that an older server served.
  func statusTick() {
    guard web != nil else { return }
    guard sameOrigin(web.url) else {
      // the waiting page: nothing to count, and nothing to lose
      NSApp.dockTile.badgeLabel = nil
      setAwake(false)
      if relaunchPending { relaunch() }
      return
    }
    readStatus { [weak self] s in
      guard let self = self else { return }
      guard let s = s else {
        // a page older than this app has no hook: it cannot hold the relaunch
        NSApp.dockTile.badgeLabel = nil
        if self.relaunchPending { self.relaunch() }
        return
      }
      let needs = (s["needs"] as? NSNumber)?.intValue ?? 0
      let working = (s["working"] as? NSNumber)?.intValue ?? 0
      NSApp.dockTile.badgeLabel = needs > 0 ? "\(needs)" : nil
      self.setAwake(working > 0)
      let typing = (s["typing"] as? Bool) ?? false
      if typing {
        if self.relaunchPending { self.showBar("Installed. Shipyard restarts when the chat box is empty.", button: nil) }
        return
      }
      if self.relaunchPending { self.relaunch(); return }
      let boot = s["boot"] as? String ?? ""
      if let sb = self.serverBoot, !boot.isEmpty, boot != sb, !self.reloading { self.reloadAfterRestart() }
    }
  }

  /// Reloads a page that an older server served: one fresh GET /api/app, then one more appStatus() call, and the
  /// reload only when the page boot still differs from the fresh server boot and the page still holds no unsent work.
  func reloadAfterRestart() {
    reloading = true
    fetchApp { [weak self] app in
      guard let self = self else { return }
      guard let fresh = app?["boot"] as? String else { self.serverBoot = nil; self.reloading = false; return }
      self.serverBoot = fresh
      guard sameOrigin(self.web.url) else { self.reloading = false; return }
      self.readStatus { s in
        let boot = s?["boot"] as? String ?? ""
        let typing = (s?["typing"] as? Bool) ?? true
        if !boot.isEmpty && boot != fresh && !typing { self.web.reload() }
        self.reloading = false
      }
    }
  }

  /// Keeps the Mac awake (idle system sleep off; the display can still sleep) while on is true, with one power assertion.
  func setAwake(_ on: Bool) {
    if on, awake == nil {
      awake = ProcessInfo.processInfo.beginActivity(options: .idleSystemSleepDisabled, reason: "Shipyard: a run or a chat works")
    } else if !on, let a = awake {
      ProcessInfo.processInfo.endActivity(a)
      awake = nil
    }
  }

  // --- the server poll: GET /api/app (boot id, source hash, build state)

  /// GETs /api/app on appURL; gives the JSON object, or nil on any failure. The answer comes on the main queue.
  func fetchApp(_ then: @escaping ([String: Any]?) -> Void) {
    var req = URLRequest(url: apiURL("/api/app"))
    req.timeoutInterval = 10
    req.cachePolicy = .reloadIgnoringLocalCacheData
    URLSession.shared.dataTask(with: req) { data, resp, err in
      var out: [String: Any]? = nil
      if err == nil, let h = resp as? HTTPURLResponse, h.statusCode == 200, let d = data {
        out = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
      }
      DispatchQueue.main.async { then(out) }
    }.resume()
  }

  /// Starts the server poll again: every 2 s while this app waits for its build, else every 10 s.
  func scheduleServerPoll() {
    serverTimer?.invalidate()
    serverTimer = Timer.scheduledTimer(withTimeInterval: buildWaiting ? 2 : 10, repeats: true) { [weak self] _ in self?.serverTick() }
  }

  /// Reads the server's boot id, compares the source hash with this build's ShellHash (the bar shows "New version
  /// ready" when they differ), and follows the build that this app started. A failed GET clears serverBoot only.
  func serverTick() {
    fetchApp { [weak self] app in
      guard let self = self else { return }
      guard let app = app else { self.serverBoot = nil; return }
      self.serverBoot = app["boot"] as? String
      if self.buildWaiting {
        // no build on the server (its files are gone): the bar must not spin for ever
        guard let b = app["build"] as? [String: Any] else {
          self.buildWaiting = false
          self.buildFailed = true
          self.scheduleServerPoll()
          self.showBar("The server has no build. Click Try again.", error: true, button: "Try again")
          return
        }
        let out = b["output"] as? String ?? ""
        switch b["state"] as? String {
        case "running":
          let line = lastLines(out, 1)
          self.showBar(line.isEmpty ? "Building…" : line, busy: true, button: nil)
        case "done":
          self.buildWaiting = false
          self.relaunchPending = true
          self.scheduleServerPoll()
          self.showBar("Installed. Restarting Shipyard…", busy: true, button: nil)
        case "failed":
          self.buildWaiting = false
          self.buildFailed = true
          self.scheduleServerPoll()
          self.showBar(lastLines(out, 3), error: true, button: "Try again")
        default: break
        }
        return
      }
      if self.relaunchPending || self.buildFailed { return }
      let mine = Bundle.main.object(forInfoDictionaryKey: "ShellHash") as? String ?? ""
      if let hash = app["shellHash"] as? String, hash != mine {
        self.showBar("New version ready", button: "Build and install")
      } else {
        self.hideBar()
      }
    }
  }

  // --- the update bar (AppKit, so it works while the page is old or broken)

  /// Makes the bar: a label, a spinner and the Build and install button. It starts hidden.
  func makeBar() {
    bar = NSView()
    bar.translatesAutoresizingMaskIntoConstraints = false
    bar.wantsLayer = true
    bar.layer?.backgroundColor = NSColor.windowBackgroundColor.cgColor
    bar.isHidden = true
    barLabel = NSTextField(wrappingLabelWithString: "New version ready")
    barLabel.maximumNumberOfLines = 3
    barLabel.lineBreakMode = .byTruncatingTail
    barLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    barSpin = NSProgressIndicator()
    barSpin.style = .spinning
    barSpin.controlSize = .small
    barSpin.isDisplayedWhenStopped = false
    barButton = NSButton(title: "Build and install", target: self, action: #selector(buildApp(_:)))
    let row = NSStackView(views: [barSpin, barLabel, barButton])
    row.orientation = .horizontal
    row.spacing = 8
    row.edgeInsets = NSEdgeInsets(top: 0, left: 12, bottom: 0, right: 12)
    row.translatesAutoresizingMaskIntoConstraints = false
    bar.addSubview(row)
    NSLayoutConstraint.activate([
      row.leadingAnchor.constraint(equalTo: bar.leadingAnchor),
      row.trailingAnchor.constraint(equalTo: bar.trailingAnchor),
      row.centerYAnchor.constraint(equalTo: bar.centerYAnchor),
    ])
  }

  /// Shows the bar with a text, a spinner when busy, red text for an error, and a button when button is set.
  func showBar(_ text: String, busy: Bool = false, error: Bool = false, button: String?) {
    bar.isHidden = false
    barHeight.constant = error ? 60 : 36
    barLabel.stringValue = text
    barLabel.textColor = error ? .systemRed : .labelColor
    if busy { barSpin.startAnimation(nil) } else { barSpin.stopAnimation(nil) }
    barButton.isHidden = button == nil
    if let b = button { barButton.title = b; barButton.isEnabled = true }
  }

  /// Hides the bar: height 0 and no spinner.
  func hideBar() {
    bar.isHidden = true
    barHeight.constant = 0
    barSpin.stopAnimation(nil)
  }

  /// Build and install (and Try again): POSTs /api/app/build. ok → the bar follows the build (the 2 s poll);
  /// "A build is already running." → it follows that build; another refusal shows its text.
  @objc func buildApp(_ sender: Any?) {
    barButton.isEnabled = false
    buildFailed = false
    showBar("Starting the build…", busy: true, button: nil)
    var req = URLRequest(url: apiURL("/api/app/build"))
    req.httpMethod = "POST"
    req.timeoutInterval = 10
    URLSession.shared.dataTask(with: req) { data, _, err in
      let j = data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
      DispatchQueue.main.async {
        let out = j?["output"] as? String
        if j?["ok"] as? Bool == true || out == "A build is already running." {
          self.buildWaiting = true
          self.scheduleServerPoll()
          self.serverTick()
        } else {
          self.buildFailed = true
          self.showBar(out ?? err?.localizedDescription ?? "The build could not start.", error: true, button: "Try again")
        }
      }
    }.resume()
  }

  /// Restarts into the new build: a helper shell waits until this PID is gone (kill -0 only checks it, it sends no
  /// signal), then opens ~/Applications/Shipyard.app; then this app quits itself. It never stops another process.
  /// The PID and the path go as arguments, never into the script text.
  func relaunch() {
    relaunchPending = false
    let path = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Applications/Shipyard.app").path
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/bin/sh")
    p.arguments = ["-c", "while kill -0 \"$1\" 2>/dev/null; do sleep 0.2; done; exec /usr/bin/open \"$2\"", "sh", "\(ProcessInfo.processInfo.processIdentifier)", path]
    do { try p.run() } catch {
      // the next server poll must not replace this text with "New version ready"
      buildFailed = true
      showBar("Could not restart Shipyard (\(error.localizedDescription)). Quit it (⌘Q) and open it again.", error: true, button: nil)
      return
    }
    NSApp.terminate(nil)
  }

  // --- the menu bar

  /// Calls one window.dashboard hook, only while the window is on screen and the web view shows the app's origin.
  /// A hidden window gets no call: ⌘W after ⇧⌘W must not close a tab that nobody sees.
  func call(_ js: String) {
    guard window.isVisible, sameOrigin(web.url) else { return }
    web.evaluateJavaScript("window.dashboard && window.dashboard." + js, completionHandler: nil)
  }

  // --- the title bar: the window buttons in the page's header row

  /// Makes the page's header row the title bar (on), or shows the normal title bar (off).
  /// It is on only after headerScript found the page's header: a page without it (the waiting page) has no header
  /// to drag the window by.
  func headerTitleBar(_ on: Bool) {
    if on { window.styleMask.insert(.fullSizeContentView) } else { window.styleMask.remove(.fullSizeContentView) }
    window.titlebarAppearsTransparent = on
    window.titleVisibility = on ? .hidden : .visible
    placeWindowButtons()
  }

  /// Puts the close, minimize and zoom buttons in the middle of the page's header row (as far as the title bar allows).
  func placeWindowButtons() {
    let buttons = [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton].compactMap { window.standardWindowButton($0) }
    guard let bar = buttons.first?.superview else { return }
    // the normal title bar: the buttons where AppKit puts them
    guard window.styleMask.contains(.fullSizeContentView) else { return }
    let middle = min(headerHeight * web.pageZoom / 2, bar.frame.height - 7)
    for (i, b) in buttons.enumerated() {
      b.setFrameOrigin(NSPoint(x: 14 + CGFloat(i) * 20, y: bar.frame.height - middle - b.frame.height / 2))
    }
  }

  /// Tells the page that its ⋯ menu items are in the menu bar (View and Shipyard menus), so it hides the ⋯ button.
  func useNativeMenu() {
    guard sameOrigin(web.url) else { return }
    web.evaluateJavaScript("window.dashboard && window.dashboard.useNativeMenu()", completionHandler: nil)
  }

  /// Tells the page how much room its header leaves on the left for the window buttons, in page pixels (none in full screen).
  func tellPageInset() {
    guard sameOrigin(web.url) else { return }
    let px = window.styleMask.contains(.fullScreen) ? 14 : Int((headerInset / web.pageZoom).rounded())
    web.evaluateJavaScript("document.documentElement.style.setProperty('--macinset', '\(px)px')", completionHandler: nil)
  }

  /// Takes the "header", "drag" and "zoom" messages of headerScript, only from the main frame of the app's origin.
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard message.frameInfo.isMainFrame, sameOrigin(message.frameInfo.request.url), let what = message.body as? String else { return }
    if what == "header" { headerTitleBar(true); tellPageInset(); useNativeMenu() }
    if what == "drag", let down = web.lastMouseDown { window.performDrag(with: down) }
    if what == "zoom" {
      // a double-click on the title bar does what System Settings → Desktop & Dock says
      switch UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") {
      case "Minimize": window.performMiniaturize(nil)
      case "None": break
      default: window.performZoom(nil)
      }
    }
  }

  // --- page zoom (⌘+, ⌘−, ⌘0); the zoom is kept across a quit

  func savedZoom() -> CGFloat {
    let z = UserDefaults.standard.double(forKey: "PageZoom")
    return z >= Double(zoomSteps.first!) && z <= Double(zoomSteps.last!) ? CGFloat(z) : 1
  }

  /// Sets the page zoom, keeps it, and moves the window buttons and the header room with it. The normal size also ends a pinch zoom.
  func setZoom(_ z: CGFloat) {
    web.pageZoom = z
    UserDefaults.standard.set(Double(z), forKey: "PageZoom")
    placeWindowButtons()
    tellPageInset()
    if z == 1 { web.magnification = 1 }
  }

  @objc func zoomIn(_ sender: Any?) { setZoom(nextZoom(web.pageZoom, 1)) }
  @objc func zoomOut(_ sender: Any?) { setZoom(nextZoom(web.pageZoom, -1)) }
  @objc func actualSize(_ sender: Any?) { setZoom(1) }

  @objc func settings(_ sender: Any?) { call("openSettings()") }
  @objc func board(_ sender: Any?) { call("toggleBoard()") }
  @objc func sideBar(_ sender: Any?) { call("toggleSideBar()") }
  @objc func chats(_ sender: Any?) { call("showChats()") }
  @objc func nextAsk(_ sender: Any?) { call("nextAsk()") }
  @objc func scout(_ sender: Any?) { call("toggleScout()") }
  @objc func checklist(_ sender: Any?) { call("toggleChecklist()") }
  @objc func fleet(_ sender: Any?) { call("toggleFleet()") }
  @objc func testLine(_ sender: Any?) { call("toggleTestLine()") }
  @objc func telegram(_ sender: Any?) { call("toggleTelegram()") }
  @objc func note(_ sender: Any?) { call("toggleNote()") }
  @objc func qaReports(_ sender: Any?) { call("openQaReports()") }
  @objc func addProject(_ sender: Any?) { call("addProject()") }
  @objc func theme(_ sender: Any?) { call("toggleTheme()") }
  @objc func alerts(_ sender: Any?) { call("toggleAlerts()") }
  @objc func palette(_ sender: Any?) { call("openSearch()") }
  @objc func chatBox(_ sender: Any?) { call("focusChat()") }
  @objc func tab1(_ sender: Any?) { call("switchSession(1)") }
  @objc func tab2(_ sender: Any?) { call("switchSession(2)") }
  @objc func tab3(_ sender: Any?) { call("switchSession(3)") }
  @objc func tab4(_ sender: Any?) { call("switchSession(4)") }
  @objc func tab5(_ sender: Any?) { call("switchSession(5)") }
  @objc func tab6(_ sender: Any?) { call("switchSession(6)") }
  @objc func tab7(_ sender: Any?) { call("switchSession(7)") }
  @objc func tab8(_ sender: Any?) { call("switchSession(8)") }
  @objc func lastTab(_ sender: Any?) { call("switchSession(9)") }
  @objc func prevTab(_ sender: Any?) { call("nextSession(-1)") }
  @objc func nextTab(_ sender: Any?) { call("nextSession(1)") }
  @objc func closeTab(_ sender: Any?) { call("closeSession()") }
  @objc func reopenTab(_ sender: Any?) { call("reopenSession()") }
  @objc func newSession(_ sender: Any?) { call("newSession()") }

  /// Reloads the dashboard; on the waiting page it loads the URL that failed.
  @objc func reload(_ sender: Any?) {
    if sameOrigin(web.url) { web.reload() } else { web.load(URLRequest(url: retryURL ?? appURL)) }
  }

  /// Adds one menu item with this delegate as its target.
  func item(_ menu: NSMenu, _ it: NSMenuItem) {
    if it.target == nil && it.action != nil && responds(to: it.action!) { it.target = self }
    menu.addItem(it)
  }

  func buildMenu() {
    let bar = NSMenu()

    let appMenu = NSMenu(title: "Shipyard")
    item(appMenu, NSMenuItem(title: "About Shipyard", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: ""))
    appMenu.addItem(.separator())
    item(appMenu, NSMenuItem(title: "Settings…", action: #selector(settings(_:)), keyEquivalent: ","))
    item(appMenu, NSMenuItem(title: "Add Project…", action: #selector(addProject(_:)), keyEquivalent: ""))
    appMenu.addItem(.separator())
    item(appMenu, NSMenuItem(title: "Hide Shipyard", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h"))
    let others = NSMenuItem(title: "Hide Others", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
    others.keyEquivalentModifierMask = [.command, .option]
    item(appMenu, others)
    appMenu.addItem(.separator())
    item(appMenu, NSMenuItem(title: "Quit Shipyard", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))

    // the standard selectors go to the first responder, so text boxes get the keys
    let edit = NSMenu(title: "Edit")
    item(edit, NSMenuItem(title: "Undo", action: Selector(("undo:")), keyEquivalent: "z"))
    item(edit, NSMenuItem(title: "Redo", action: Selector(("redo:")), keyEquivalent: "Z"))
    edit.addItem(.separator())
    item(edit, NSMenuItem(title: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x"))
    item(edit, NSMenuItem(title: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c"))
    item(edit, NSMenuItem(title: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v"))
    item(edit, NSMenuItem(title: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a"))

    let view = NSMenu(title: "View")
    item(view, NSMenuItem(title: "Side Bar", action: #selector(sideBar(_:)), keyEquivalent: "b"))
    item(view, NSMenuItem(title: "Chats", action: #selector(chats(_:)), keyEquivalent: "C"))
    item(view, NSMenuItem(title: "Next Ask", action: #selector(nextAsk(_:)), keyEquivalent: "A"))
    item(view, NSMenuItem(title: "Board", action: #selector(board(_:)), keyEquivalent: "B"))
    item(view, NSMenuItem(title: "Scout", action: #selector(scout(_:)), keyEquivalent: ""))
    item(view, NSMenuItem(title: "Checklist", action: #selector(checklist(_:)), keyEquivalent: ""))
    item(view, NSMenuItem(title: "Fleet", action: #selector(fleet(_:)), keyEquivalent: ""))
    item(view, NSMenuItem(title: "Test Line", action: #selector(testLine(_:)), keyEquivalent: ""))
    item(view, NSMenuItem(title: "Telegram", action: #selector(telegram(_:)), keyEquivalent: ""))
    item(view, NSMenuItem(title: "Sticky Note", action: #selector(note(_:)), keyEquivalent: ""))
    item(view, NSMenuItem(title: "QA Reports", action: #selector(qaReports(_:)), keyEquivalent: ""))
    view.addItem(.separator())
    item(view, NSMenuItem(title: "Command Palette", action: #selector(palette(_:)), keyEquivalent: "k"))
    item(view, NSMenuItem(title: "Chat Box", action: #selector(chatBox(_:)), keyEquivalent: "l"))
    view.addItem(.separator())
    item(view, NSMenuItem(title: "Actual Size", action: #selector(actualSize(_:)), keyEquivalent: "0"))
    item(view, NSMenuItem(title: "Zoom In", action: #selector(zoomIn(_:)), keyEquivalent: "+"))
    // ⌘= is ⌘+ without Shift, as in Safari: a hidden item with the same action
    let zoomInEq = NSMenuItem(title: "Zoom In", action: #selector(zoomIn(_:)), keyEquivalent: "=")
    zoomInEq.isHidden = true
    zoomInEq.allowsKeyEquivalentWhenHidden = true
    item(view, zoomInEq)
    item(view, NSMenuItem(title: "Zoom Out", action: #selector(zoomOut(_:)), keyEquivalent: "-"))
    view.addItem(.separator())
    item(view, NSMenuItem(title: "Reload", action: #selector(reload(_:)), keyEquivalent: "r"))
    view.addItem(.separator())
    item(view, NSMenuItem(title: "Light or Dark Theme", action: #selector(theme(_:)), keyEquivalent: ""))
    item(view, NSMenuItem(title: "Alerts On or Off", action: #selector(alerts(_:)), keyEquivalent: ""))

    // ⇧⌘[ and ⇧⌘] are the key equivalents "{" and "}": Shift is implied
    let tabs = NSMenu(title: "Tabs")
    item(tabs, NSMenuItem(title: "New Session…", action: #selector(newSession(_:)), keyEquivalent: "n"))
    tabs.addItem(.separator())
    item(tabs, NSMenuItem(title: "Tab 1", action: #selector(tab1(_:)), keyEquivalent: "1"))
    item(tabs, NSMenuItem(title: "Tab 2", action: #selector(tab2(_:)), keyEquivalent: "2"))
    item(tabs, NSMenuItem(title: "Tab 3", action: #selector(tab3(_:)), keyEquivalent: "3"))
    item(tabs, NSMenuItem(title: "Tab 4", action: #selector(tab4(_:)), keyEquivalent: "4"))
    item(tabs, NSMenuItem(title: "Tab 5", action: #selector(tab5(_:)), keyEquivalent: "5"))
    item(tabs, NSMenuItem(title: "Tab 6", action: #selector(tab6(_:)), keyEquivalent: "6"))
    item(tabs, NSMenuItem(title: "Tab 7", action: #selector(tab7(_:)), keyEquivalent: "7"))
    item(tabs, NSMenuItem(title: "Tab 8", action: #selector(tab8(_:)), keyEquivalent: "8"))
    item(tabs, NSMenuItem(title: "Last Tab", action: #selector(lastTab(_:)), keyEquivalent: "9"))
    tabs.addItem(.separator())
    item(tabs, NSMenuItem(title: "Previous Tab", action: #selector(prevTab(_:)), keyEquivalent: "{"))
    item(tabs, NSMenuItem(title: "Next Tab", action: #selector(nextTab(_:)), keyEquivalent: "}"))
    tabs.addItem(.separator())
    item(tabs, NSMenuItem(title: "Close Tab", action: #selector(closeTab(_:)), keyEquivalent: "w"))
    item(tabs, NSMenuItem(title: "Reopen Closed Tab", action: #selector(reopenTab(_:)), keyEquivalent: "T"))

    let win = NSMenu(title: "Window")
    item(win, NSMenuItem(title: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m"))
    item(win, NSMenuItem(title: "Close Window", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "W"))

    for m in [appMenu, edit, view, tabs, win] {
      let top = NSMenuItem(title: m.title, action: nil, keyEquivalent: "")
      top.submenu = m
      bar.addItem(top)
    }
    NSApp.mainMenu = bar
    NSApp.windowsMenu = win
  }

  // --- links: only the app's origin stays in the window

  func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
               decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let url = navigationAction.request.url, let scheme = url.scheme?.lowercased() else { return decisionHandler(.allow) }
    // the app's own waiting page and page parts
    if scheme == "about" || scheme == "data" || scheme == "blob" { return decisionHandler(.allow) }
    // vscode:, mailto: and the other apps' schemes
    if scheme != "http" && scheme != "https" {
      NSWorkspace.shared.open(url)
      return decisionHandler(.cancel)
    }
    if navigationAction.targetFrame?.isMainFrame == true && !sameOrigin(url) {
      NSWorkspace.shared.open(url)
      return decisionHandler(.cancel)
    }
    decisionHandler(.allow)
  }

  // target="_blank" and window.open go to the default browser
  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
               for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = navigationAction.request.url { NSWorkspace.shared.open(url) }
    return nil
  }

  func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
               decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
    guard navigationResponse.isForMainFrame else { return decisionHandler(.allow) }
    let url = navigationResponse.response.url
    // Caddy answers 502, 503 or 504 while the dashboard service is down or restarts
    if let http = navigationResponse.response as? HTTPURLResponse, sameOrigin(url),
       [502, 503, 504].contains(http.statusCode) {
      decisionHandler(.cancel)
      showWaiting(for: url ?? appURL, certificate: false)
      return
    }
    // a file the web view cannot show (a download) opens in the default browser
    if !navigationResponse.canShowMIMEType, let url = url {
      NSWorkspace.shared.open(url)
      return decisionHandler(.cancel)
    }
    decisionHandler(.allow)
  }

  // --- the waiting page

  /// Shows "Waiting for the dashboard…" and loads the URL again after 5 s (one timer only).
  func showWaiting(for url: URL, certificate: Bool) {
    retryURL = sameOrigin(url) ? url : appURL
    let hint = certificate ? "<p>Run <code>caddy trust</code> (scripts/setup-macos.sh does it).</p>" : ""
    let page = """
    <!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><style>
    body { font: 15px -apple-system, sans-serif; display: flex; align-items: center; justify-content: center;
      height: 100vh; margin: 0; background: #fff; color: #222; }
    @media (prefers-color-scheme: dark) { body { background: #1e1e1e; color: #ddd; } }
    main { text-align: center; } code { font: 13px ui-monospace, monospace; }
    </style></head><body><main><p>Waiting for the dashboard at <code>\(htmlEscape(appURL.absoluteString))</code>…</p>
    \(hint)</main></body></html>
    """
    headerTitleBar(false)
    web.loadHTMLString(page, baseURL: nil)
    retry?.invalidate()
    retry = Timer.scheduledTimer(withTimeInterval: 5, repeats: false) { [weak self] _ in
      guard let self = self else { return }
      self.web.load(URLRequest(url: self.retryURL ?? appURL))
    }
  }

  /// Shows the waiting page for a connection or certificate error; a cancelled load (-999) keeps the page.
  func failed(_ error: Error) {
    let e = error as NSError
    guard e.domain == NSURLErrorDomain, e.code != NSURLErrorCancelled else { return }
    let url = e.userInfo[NSURLErrorFailingURLErrorKey] as? URL ?? appURL
    // -1206 … -1200: NSURLErrorClientCertificateRequired … NSURLErrorSecureConnectionFailed
    showWaiting(for: url, certificate: (-1206 ... -1200).contains(e.code))
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    failed(error)
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    failed(error)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    if sameOrigin(webView.url) {
      retry?.invalidate(); retry = nil
    } else {
      headerTitleBar(false)
    }
  }

  // --- shipyard:// links (a Telegram Open link goes through the server's /open page, which sends one)

  /// Opens each shipyard:// link as its dashboard page in the window, as a notification click does.
  func application(_ application: NSApplication, open urls: [URL]) {
    for url in urls { if let page = pageURL(fromLink: url) { openFromNotification(page) } }
  }

  // --- notification clicks

  // a notification also shows while the Shipyard window is in front
  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                              withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
    completionHandler([.banner, .list])
  }

  // Allow or Deny on a permission ask answers it (answerAsk); a click opens its -open URL: a page of the app's origin
  // in the window, any other URL in the default browser
  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                              withCompletionHandler completionHandler: @escaping () -> Void) {
    let info = response.notification.request.content.userInfo
    let action = response.actionIdentifier
    if action == "allow" || action == "deny", let ask = info["ask"] as? [String: String] {
      // the handler runs after the answer: macOS may suspend an app that called it before its network call ended
      answerAsk(ask, allow: action == "allow", open: (info["open"] as? String).flatMap { URL(string: $0) }, done: completionHandler)
      return
    }
    defer { completionHandler() }
    guard let s = info["open"] as? String, let url = URL(string: s) else { return }
    openFromNotification(url)
  }

  /// Opens a notification's URL: a page of the app's origin in the window (kept in pendingOpen while the window
  /// does not exist yet), any other URL in the default browser. When the window shows the app's page, the page opens
  /// the URL itself (window.dashboard.openUrl), so the open chats, tabs and drafts stay; when that hook is not there
  /// or does not open it (an old page, a page that did not load), the window loads the URL.
  func openFromNotification(_ url: URL) {
    if !sameOrigin(url) { NSWorkspace.shared.open(url); return }
    guard let web = web else { pendingOpen = url; return }
    showForPanel()
    NSApp.activate(ignoringOtherApps: true)
    guard sameOrigin(web.url), let arg = String(data: (try? JSONSerialization.data(withJSONObject: [url.absoluteString])) ?? Data(), encoding: .utf8)
    else { web.load(URLRequest(url: url)); return }
    web.evaluateJavaScript("window.dashboard && window.dashboard.openUrl ? window.dashboard.openUrl(...\(arg)) : false") { r, _ in
      if (r as? Bool) != true { web.load(URLRequest(url: url)) }
    }
  }

  /// Answers a permission ask from its notification button: POSTs { project, slug, id, allow } to /api/chat/answer
  /// on appURL. When the answer is not ok (the agent no longer waits, the server does not answer), it opens the plan
  /// in the window, so nothing fails in silence. It calls done once, on every path, after the answer or the fallback.
  func answerAsk(_ ask: [String: String], allow: Bool, open: URL?, done: @escaping () -> Void) {
    var req = URLRequest(url: apiURL("/api/chat/answer"))
    req.httpMethod = "POST"
    req.timeoutInterval = 10
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    let body: [String: Any] = ["project": ask["project"] ?? "", "slug": ask["slug"] ?? "", "id": ask["id"] ?? "", "allow": allow]
    req.httpBody = try? JSONSerialization.data(withJSONObject: body)
    URLSession.shared.dataTask(with: req) { data, _, err in
      let j = data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
      let ok = err == nil && (j?["ok"] as? Bool) == true
      DispatchQueue.main.async {
        if !ok, let url = open { self.openFromNotification(url) }
        done()
      }
    }.resume()
  }

  // --- the page's alert() and confirm() as native panels

  /// Shows the hidden window before a panel: a sheet on a hidden window waits unseen, and the page's script waits with it.
  func showForPanel() {
    if window.isMiniaturized { window.deminiaturize(nil) }
    if !window.isVisible { window.makeKeyAndOrderFront(nil) }
  }

  func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
               initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
    showForPanel()
    let a = NSAlert()
    a.messageText = message
    a.addButton(withTitle: "OK")
    a.beginSheetModal(for: window) { _ in completionHandler() }
  }

  func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
               initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
    showForPanel()
    let a = NSAlert()
    a.messageText = message
    a.addButton(withTitle: "OK")
    a.addButton(withTitle: "Cancel")
    a.beginSheetModal(for: window) { r in completionHandler(r == .alertFirstButtonReturn) }
  }
}

// the notifier mode (-message): no window, no Dock icon; it sends the notification and exits
if CommandLine.arguments.contains("-message") {
  exit(sendNotification(notifierArgs(Array(CommandLine.arguments.dropFirst()))))
}

let app = NSApplication.shared
// a top-level let: NSApplication.delegate is weak
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
