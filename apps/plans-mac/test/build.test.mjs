// Tests for apps/plans-mac/build.mjs and the source of Shipyard, the Mac app. No test starts the app.
//
//   npm test
// test-worker: macos-only
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync, renameSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appUrl, iconsetFiles, infoPlist, installApp, LINK_SCHEME, reindexApp, shellHash, siteUrl } from '../build.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, '..', 'build.mjs');
const BUILD_SRC = readFileSync(SCRIPT, 'utf8');
const SWIFT = readFileSync(path.join(HERE, '..', 'src', 'main.swift'), 'utf8');
// the page module that sets window.dashboard (the hooks the Mac app calls)
const APP_JS = readFileSync(path.join(HERE, '..', '..', 'dashboard', 'page', 'js', 'shell', 'keys.js'), 'utf8');
const IS_MAC = process.platform === 'darwin';
const canCompile = IS_MAC && spawnSync(process.execPath, [SCRIPT, '--check']).status === 0;

test('siteUrl gives the first site of the Caddy file, or null', () => {
  assert.equal(siteUrl('shipyard.test {\n\ttls internal\n}'), 'https://shipyard.test');
  assert.equal(siteUrl('dash.example.test {\n}'), 'https://dash.example.test');
  assert.equal(siteUrl('# made by setup-macos.sh {\ndash.example.test {\n}'), 'https://dash.example.test');
  // the same reading as apps/dashboard/server.mjs: a tab or no space before the brace
  assert.equal(siteUrl('dash.example.test\t{\n}'), 'https://dash.example.test');
  assert.equal(siteUrl('dash.example.test{\n}'), 'https://dash.example.test');
  assert.equal(siteUrl(''), null);
  assert.equal(siteUrl('nothing here'), null);
});

test('appUrl takes --url as given, else the Caddy site, else https://shipyard.test, and accepts only https', () => {
  assert.equal(appUrl({ flag: 'https://dash.example.test:8443' }), 'https://dash.example.test:8443');
  assert.equal(appUrl({ caddyText: 'dash.example.test {\n}' }), 'https://dash.example.test');
  assert.equal(appUrl({ caddyText: '' }), 'https://shipyard.test');
  assert.equal(appUrl({ flag: 'https://dash.example.test:8443', caddyText: 'shipyard.test {\n}' }), 'https://dash.example.test:8443', '--url wins over the Caddy site');
  assert.throws(() => appUrl({ flag: 'http://shipyard.test' }), /--url must be an https:\/\/ URL/);
  assert.throws(() => appUrl({ flag: 'not a url' }), /--url must be an https:\/\/ URL/);
});

test('infoPlist writes the bundle keys and an XML-escaped PlansURL', () => {
  const x = infoPlist({ url: 'https://dash.example.test/?a=1&b=2', version: '1.0' });
  assert.match(x, /<key>PlansURL<\/key>\s*<string>https:\/\/dash\.example\.test\/\?a=1&amp;b=2<\/string>/);
  assert.match(x, /<key>CFBundleIdentifier<\/key>\s*<string>com\.plans-dashboard\.mac<\/string>/);
  assert.match(x, /<key>CFBundleExecutable<\/key>\s*<string>Shipyard<\/string>/);
  assert.match(x, /<key>CFBundlePackageType<\/key>\s*<string>APPL<\/string>/);
  assert.match(x, /<key>LSMinimumSystemVersion<\/key>\s*<string>13\.0<\/string>/);
  assert.match(x, /<key>CFBundleIconFile<\/key>\s*<string>AppIcon<\/string>/);
  assert.doesNotMatch(x, /&b=/);
  // without a hash the key is there and empty
  assert.match(x, /<key>ShellHash<\/key>\s*<string><\/string>/);
});

test('infoPlist registers the shipyard:// link type, and the app opens such a link as its root page in the window', () => {
  const x = infoPlist({ url: 'https://shipyard.test', version: '1.0' });
  assert.match(x, /<key>CFBundleURLTypes<\/key>\s*<array>\s*<dict>[\s\S]*<key>CFBundleURLSchemes<\/key>\s*<array>\s*<string>shipyard<\/string>\s*<\/array>/);
  assert.equal(LINK_SCHEME, 'shipyard');
  assert.ok(SWIFT.includes(`let linkScheme = "${LINK_SCHEME}"`), 'the Swift scheme is the one in Info.plist');
  assert.match(SWIFT, /link\.scheme\?\.lowercased\(\) == linkScheme, link\.host\?\.lowercased\(\) == "open"/);
  assert.match(SWIFT, /out\.path = "\/"\n\s*out\.percentEncodedQuery = parts\.percentEncodedQuery/, 'only the query comes from the link');
  assert.match(SWIFT, /func application\(_ application: NSApplication, open urls: \[URL\]\) \{\n\s*for url in urls \{ if let page = pageURL\(fromLink: url\) \{ openFromNotification\(page\) \} \}/);
});

test('infoPlist writes the given source hash as ShellHash', () => {
  assert.match(infoPlist({ url: 'https://shipyard.test', version: '1.0', hash: 'abc123' }), /<key>ShellHash<\/key>\s*<string>abc123<\/string>/);
});

test('shellHash covers src/*.swift and build.mjs, in name order, and nothing else', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'plans-hash-'));
  try {
    mkdirSync(path.join(tmp, 'src'));
    writeFileSync(path.join(tmp, 'src', 'a.swift'), 'let a = 1\n');
    writeFileSync(path.join(tmp, 'src', 'b.swift'), 'let b = 2\n');
    writeFileSync(path.join(tmp, 'build.mjs'), '// build\n');
    const h = shellHash(tmp);
    assert.match(h, /^[0-9a-f]{64}$/);
    assert.equal(shellHash(tmp), h, 'the same input gives the same hash');
    // a .txt file does not count
    writeFileSync(path.join(tmp, 'src', 'notes.txt'), 'x');
    writeFileSync(path.join(tmp, 'README.md'), 'x');
    assert.equal(shellHash(tmp), h);
    // one changed byte in a .swift file
    writeFileSync(path.join(tmp, 'src', 'a.swift'), 'let a = 2\n');
    const h2 = shellHash(tmp);
    assert.notEqual(h2, h);
    writeFileSync(path.join(tmp, 'src', 'a.swift'), 'let a = 1\n');
    assert.equal(shellHash(tmp), h);
    // one changed byte in build.mjs
    writeFileSync(path.join(tmp, 'build.mjs'), '// build!\n');
    assert.notEqual(shellHash(tmp), h);
    writeFileSync(path.join(tmp, 'build.mjs'), '// build\n');
    // a new .swift file
    writeFileSync(path.join(tmp, 'src', 'c.swift'), '');
    assert.notEqual(shellHash(tmp), h);
    rmSync(path.join(tmp, 'src', 'c.swift'));
    // the name counts too: the same content under another name gives another hash
    renameSync(path.join(tmp, 'src', 'b.swift'), path.join(tmp, 'src', 'c.swift'));
    assert.notEqual(shellHash(tmp), h);
    // no src/ folder
    rmSync(path.join(tmp, 'src'), { recursive: true });
    assert.equal(shellHash(tmp), null);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('build.mjs hashes the source again after codesign and installs nothing when it changed', () => {
  const main = BUILD_SRC.slice(BUILD_SRC.indexOf('if (IS_MAIN) {'));
  const first = main.indexOf('const hash = shellHash(HERE)');
  const sign = main.indexOf("execFileSync('codesign'");
  const again = main.indexOf('shellHash(HERE) !== hash');
  const install = main.indexOf('installApp(');
  assert.ok(first > 0 && first < main.indexOf('infoPlist({ url, version, hash })'), 'the hash is taken before the Info.plist is written');
  assert.ok(sign > first && again > sign && again < install, 'the second hash comes after codesign and before the install');
  assert.match(main.slice(again, install), /dropOut\(\);\s*console\.error\('The source changed during the build\. Build again\.'\);\s*process\.exit\(1\);/);
});

test('iconsetFiles lists the ten PNG files of a macOS iconset, 16 to 1024 px', () => {
  const f = iconsetFiles();
  assert.equal(f.length, 10);
  assert.deepEqual(f[0], ['icon_16x16.png', 16]);
  assert.deepEqual(f[1], ['icon_16x16@2x.png', 32]);
  assert.deepEqual(f.at(-1), ['icon_512x512@2x.png', 1024]);
});

// the window.dashboard object of the page, as its key names
const pageHooks = () => {
  const m = /window\.dashboard = \{([^}]*)\}/.exec(APP_JS);
  assert.ok(m, 'shell/keys.js has window.dashboard = { … }');
  // each hook starts the object or follows a comma: `name: value` or the shorthand `name`
  return [...m[1].matchAll(/(?:^|,)\s*(\w+)/g)].map((x) => x[1]);
};

test('every hook the Swift menu calls exists in the page, and the menu calls all twenty-two', () => {
  const called = [...new Set([...SWIFT.matchAll(/call\("(\w+)\(/g)].map((m) => m[1]))];
  const page = pageHooks();
  for (const name of called) assert.ok(page.includes(name), `the page has window.dashboard.${name}`);
  assert.deepEqual(called.sort(), ['addProject', 'closeSession', 'focusChat', 'newSession', 'nextAsk', 'nextSession', 'openQaReports', 'openSearch',
    'openSettings', 'reopenSession', 'showChats', 'switchSession', 'toggleAlerts', 'toggleBoard', 'toggleChecklist', 'toggleFleet', 'toggleNote', 'toggleScout', 'toggleSideBar', 'toggleTelegram', 'toggleTestLine', 'toggleTheme']);
});

test('the ⋯ menu items are in the menu bar, and the app tells the page to hide its ⋯ button', () => {
  for (const [title, action] of [['Scout', 'scout'], ['Checklist', 'checklist'], ['Fleet', 'fleet'], ['Test Line', 'testLine'], ['Telegram', 'telegram'], ['Sticky Note', 'note'], ['QA Reports', 'qaReports'],
    ['Add Project…', 'addProject'], ['Light or Dark Theme', 'theme'], ['Alerts On or Off', 'alerts']])
    assert.ok(SWIFT.includes(`NSMenuItem(title: "${title}", action: #selector(${action}(_:))`), title);
  assert.ok(pageHooks().includes('useNativeMenu'), 'the page has window.dashboard.useNativeMenu');
  assert.match(SWIFT, /window\.dashboard && window\.dashboard\.useNativeMenu\(\)/);
  assert.match(SWIFT, /if what == "header" \{[^}]*useNativeMenu\(\) \}/, 'once the page header is the title bar');
});

test('each menu key calls its hook', () => {
  // key equivalent → the action of its menu item → the call(…) of that action
  const actions = Object.fromEntries([...SWIFT.matchAll(/@objc func (\w+)\(_ sender: Any\?\) \{ call\("([^"]+)"\) \}/g)].map((m) => [m[1], m[2]]));
  const keys = {};
  for (const m of SWIFT.matchAll(/NSMenuItem\(title: "[^"]*", action: #selector\((\w+)\(_:\)\), keyEquivalent: "([^"]*)"\)/g))
    if (actions[m[1]]) keys[m[2]] = actions[m[1]];
  const want = {
    1: 'switchSession(1)', 2: 'switchSession(2)', 3: 'switchSession(3)', 4: 'switchSession(4)',
    5: 'switchSession(5)', 6: 'switchSession(6)', 7: 'switchSession(7)', 8: 'switchSession(8)', 9: 'switchSession(9)',
    '{': 'nextSession(-1)', '}': 'nextSession(1)', w: 'closeSession()', T: 'reopenSession()',
    k: 'openSearch()', l: 'focusChat()', b: 'toggleSideBar()', B: 'toggleBoard()', ',': 'openSettings()', n: 'newSession()',
    C: 'showChats()', A: 'nextAsk()',
  };
  for (const [k, hook] of Object.entries(want)) assert.equal(keys[k], hook, `⌘${k} → ${hook}`);
});

test('⌘0, ⌘+ (also ⌘=) and ⌘− set the page zoom in Safari\'s steps, and the app keeps it', () => {
  const actions = Object.fromEntries([...SWIFT.matchAll(/@objc func (\w+)\(_ sender: Any\?\) \{ (setZoom\([^)]*\)\)?) \}/g)].map((m) => [m[1], m[2]]));
  const keys = {};
  for (const m of SWIFT.matchAll(/NSMenuItem\(title: "[^"]*", action: #selector\((\w+)\(_:\)\), keyEquivalent: "([^"]*)"\)/g))
    if (actions[m[1]]) keys[m[2]] = actions[m[1]];
  assert.deepEqual(keys, { 0: 'setZoom(1)', '+': 'setZoom(nextZoom(web.pageZoom, 1))', '=': 'setZoom(nextZoom(web.pageZoom, 1))',
    '-': 'setZoom(nextZoom(web.pageZoom, -1))' });
  // the ⌘= item is hidden but still takes its key
  assert.match(SWIFT, /zoomInEq\.isHidden = true\s*zoomInEq\.allowsKeyEquivalentWhenHidden = true/);
  assert.match(SWIFT, /let zoomSteps: \[CGFloat\] = \[0\.5, 0\.67, 0\.75, 0\.8, 0\.9, 1, 1\.1, 1\.25, 1\.5, 1\.75, 2, 2\.5, 3\]/);
  // the zoom is saved, read back at start, and moves the window buttons and the header room
  assert.match(SWIFT, /func setZoom\(_ z: CGFloat\) \{\s*web\.pageZoom = z\s*UserDefaults\.standard\.set\(Double\(z\), forKey: "PageZoom"\)\s*placeWindowButtons\(\)\s*tellPageInset\(\)/);
  assert.match(SWIFT, /web\.pageZoom = savedZoom\(\)/);
});

test('a two-finger pinch magnifies the page, and ⌘0 ends the pinch zoom', () => {
  assert.match(SWIFT, /^\s*web\.allowsMagnification = true$/m);
  assert.match(SWIFT, /func setZoom\(_ z: CGFloat\) \{[^}]*if z == 1 \{ web\.magnification = 1 \}/);
});

test('the page header is the title bar: the window buttons sit in it, and its empty part drags and zooms the window', () => {
  // on only after the page script found the header; the waiting page keeps the normal title bar
  assert.match(SWIFT, /if on \{ window\.styleMask\.insert\(\.fullSizeContentView\) \} else \{ window\.styleMask\.remove\(\.fullSizeContentView\) \}/);
  assert.match(SWIFT, /window\.titlebarAppearsTransparent = on\s*window\.titleVisibility = on \? \.hidden : \.visible/);
  assert.match(SWIFT, /\} else \{\s*headerTitleBar\(false\)\s*\}/);
  assert.match(SWIFT, /headerTitleBar\(false\)\s*web\.loadHTMLString\(page, baseURL: nil\)/);
  // the page messages come only from the main frame of the app's origin
  assert.match(SWIFT, /config\.userContentController\.add\(self, name: "plans"\)/);
  assert.match(SWIFT, /guard message\.frameInfo\.isMainFrame, sameOrigin\(message\.frameInfo\.request\.url\)/);
  assert.match(SWIFT, /if what == "drag", let down = web\.lastMouseDown \{ window\.performDrag\(with: down\) \}/);
  // the app's own page script: it finds the header, makes room for the window buttons and drags only from empty parts
  assert.match(SWIFT, /addUserScript\(WKUserScript\(source: headerScript, injectionTime: \.atDocumentEnd, forMainFrameOnly: true\)\)/);
  assert.match(SWIFT, /const app = window\.webkit && window\.webkit\.messageHandlers && window\.webkit\.messageHandlers\.plans;/);
  assert.match(SWIFT, /const empty = \(t\) => t === hd \|\| \(t\.matches && t\.matches\('\.hdl, #stabs, \.hright'\)\);/);
  // the header is the title bar in every view: only it gets the room for the window buttons
  assert.match(SWIFT, /st\.textContent = '\.shipyard header\.mainhd \{ padding-left: var\(--macinset, 80px\); \}';/);
  assert.match(SWIFT, /document\.addEventListener\('mousedown',/);
  assert.match(SWIFT, /if \(e\.button === 0 && e\.detail === 1 && empty\(e\.target\)\) app\.postMessage\('drag'\)/);
  // a double-click zooms only from an empty part of the header
  assert.match(SWIFT, /document\.addEventListener\('dblclick', \(e\) => \{ if \(empty\(e\.target\)\) app\.postMessage\('zoom'\); \}\);/);
  assert.match(SWIFT, /if what == "header" \{ headerTitleBar\(true\); tellPageInset\(\); useNativeMenu\(\) \}/);
  // the page still has every part the script reads
  const PAGE_HTML = readFileSync(path.join(HERE, '..', '..', 'dashboard', 'page', 'page.html'), 'utf8');
  for (const part of ['<header class="mainhd">', 'class="hdl"', 'id="stabs"', 'class="hright"'])
    assert.ok(PAGE_HTML.includes(part), 'page.html has ' + part);
  // the script reads no part that the page dropped
  const at = SWIFT.indexOf('let headerScript = """');
  assert.ok(at >= 0, 'main.swift has headerScript');
  const script = SWIFT.slice(at, SWIFT.indexOf('"""', at + 22));
  assert.ok(script.includes('header.mainhd'), 'the slice is the script');
  for (const gone of ['.rbar', '.rsw', '--hdl', '--asw', '#hdtabs']) assert.ok(!script.includes(gone), 'headerScript does not read ' + gone);
  // full screen has no window buttons: the header gets its normal padding
  assert.match(SWIFT, /window\.styleMask\.contains\(\.fullScreen\) \? 14 :/);
  for (const ev of ['windowDidResize', 'windowDidExitFullScreen']) assert.match(SWIFT, new RegExp('func ' + ev + '\\([^)]*\\) \\{[^}]*placeWindowButtons\\(\\)'));
});

test('the delegates are set, and closing the window hides it and keeps the app running', () => {
  assert.match(SWIFT, /^let delegate = AppDelegate\(\)$/m);
  assert.match(SWIFT, /^app\.delegate = delegate$/m);
  assert.match(SWIFT, /window\.delegate = self/);
  assert.match(SWIFT, /web\.navigationDelegate = self/);
  assert.match(SWIFT, /web\.uiDelegate = self/);
  assert.match(SWIFT, /func applicationShouldTerminateAfterLastWindowClosed\([^)]*\) -> Bool \{\s*return false\s*\}/);
  assert.match(SWIFT, /func windowShouldClose\([^)]*\) -> Bool \{\s*window\.orderOut\(nil\)\s*return false\s*\}/);
  assert.match(SWIFT, /window\.initialFirstResponder = web/);
});

test('the macOS 14 line compiles with an older SDK, and alert() and confirm() show a hidden window first', () => {
  assert.match(SWIFT, /#if compiler\(>=5\.9\)\s*if #available\(macOS 14\.0, \*\) \{[^}]*inactiveSchedulingPolicy[^}]*\}\s*#endif/);
  assert.match(SWIFT, /func showForPanel\(\) \{[\s\S]{0,120}if !window\.isVisible \{ window\.makeKeyAndOrderFront\(nil\) \}/);
  for (const panel of ['runJavaScriptAlertPanelWithMessage', 'runJavaScriptConfirmPanelWithMessage']) {
    const body = SWIFT.slice(SWIFT.indexOf(panel));
    assert.ok(body.indexOf('showForPanel()') >= 0 && body.indexOf('showForPanel()') < body.indexOf('beginSheetModal'), panel);
  }
});

test('the menu calls go only to the app origin, and the app pages stay in the window', () => {
  // a hidden window gets no menu call (⌘W after ⇧⌘W closes no tab that nobody sees)
  assert.match(SWIFT, /func call\(_ js: String\) \{\s*guard window\.isVisible, sameOrigin\(web\.url\) else \{ return \}/);
  assert.match(SWIFT, /return a\.0 == b\.0 && a\.1 == b\.1 && a\.2 == b\.2/);
  assert.match(SWIFT, /url\.port \?\? \(scheme == "https" \? 443/);
  assert.match(SWIFT, /if scheme == "about" \|\| scheme == "data" \|\| scheme == "blob" \{ return decisionHandler\(\.allow\) \}/);
  // a link to another origin, and a vscode: or mailto: link, open outside and are cancelled in the window
  assert.match(SWIFT, /if scheme != "http" && scheme != "https" \{\s*NSWorkspace\.shared\.open\(url\)\s*return decisionHandler\(\.cancel\)\s*\}/);
  assert.match(SWIFT, /if navigationAction\.targetFrame\?\.isMainFrame == true && !sameOrigin\(url\) \{\s*NSWorkspace\.shared\.open\(url\)\s*return decisionHandler\(\.cancel\)\s*\}/);
});

test('target="_blank", window.open and downloads open in the default browser', () => {
  assert.match(SWIFT, /createWebViewWith[^{]*\{\s*if let url = navigationAction\.request\.url \{ NSWorkspace\.shared\.open\(url\) \}\s*return nil\s*\}/);
  assert.match(SWIFT, /if !navigationResponse\.canShowMIMEType, let url = url \{\s*NSWorkspace\.shared\.open\(url\)\s*return decisionHandler\(\.cancel\)\s*\}/);
});

test('confirm() answers true only for OK, the first of the two buttons', () => {
  const body = SWIFT.slice(SWIFT.indexOf('runJavaScriptConfirmPanelWithMessage'));
  assert.match(body, /a\.addButton\(withTitle: "OK"\)\s*a\.addButton\(withTitle: "Cancel"\)/);
  assert.match(body, /beginSheetModal\(for: window\) \{ r in completionHandler\(r == \.alertFirstButtonReturn\) \}/);
});

test('the waiting page: cancelled loads skip it, one timer, the failed plan link comes back, 502-504 show it', () => {
  assert.match(SWIFT, /guard e\.domain == NSURLErrorDomain, e\.code != NSURLErrorCancelled else \{ return \}/);
  assert.match(SWIFT, /retryURL = sameOrigin\(url\) \? url : appURL/);
  const wait = SWIFT.slice(SWIFT.indexOf('func showWaiting'));
  assert.ok(wait.indexOf('retry?.invalidate()') >= 0 && wait.indexOf('retry?.invalidate()') < wait.indexOf('Timer.scheduledTimer'),
    'the old timer stops before a new one starts');
  assert.match(SWIFT, /as\? HTTPURLResponse, sameOrigin\(url\),\s*\[502, 503, 504\]\.contains\(http\.statusCode\)[\s\S]{0,80}decisionHandler\(\.cancel\)\s*showWaiting\(/);
  // the timer loads the kept URL, so a failed plan link comes back to that plan
  assert.match(wait, /Timer\.scheduledTimer\(withTimeInterval: 5, repeats: false\)[\s\S]{0,120}self\.web\.load\(URLRequest\(url: self\.retryURL \?\? appURL\)\)/);
  // a certificate error (-1206 … -1200) shows the caddy trust hint
  assert.match(SWIFT, /showWaiting\(for: url, certificate: \(-1206 \.\.\. -1200\)\.contains\(e\.code\)\)/);
  assert.match(wait, /let hint = certificate \? "<p>Run <code>caddy trust<\/code>/);
  assert.match(SWIFT, /func webView\(_ webView: WKWebView, didFinish[^{]*\{\s*if sameOrigin\(webView\.url\) \{\s*retry\?\.invalidate\(\); retry = nil/);
});

// a fake .app folder with one file and a relative symlink
const fakeApp = (dir, file) => {
  mkdirSync(path.join(dir, 'Contents', 'MacOS'), { recursive: true });
  writeFileSync(path.join(dir, 'Contents', 'MacOS', file), file);
  symlinkSync('MacOS/' + file, path.join(dir, 'Contents', 'link'));
  return dir;
};

test('reindexApp: registers the installed app and indexes it for Spotlight, and ignores a failure', () => {
  const calls = [];
  reindexApp('/Users/ana/Applications/Shipyard.app', { run: (cmd, args) => { calls.push([path.basename(cmd), ...args]); throw new Error('busy'); } });
  assert.deepEqual(calls, [['lsregister', '-f', '/Users/ana/Applications/Shipyard.app'], ['mdimport', '/Users/ana/Applications/Shipyard.app']]);
  // the install runs it after the swap, before it says that it installed the app
  const main = readFileSync(new URL('../build.mjs', import.meta.url), 'utf8');
  assert.match(main, /installApp\(APP, dest\);[\s\S]*?reindexApp\(dest\);\n\s*console\.log\('Installed '/);
});

test('installApp: makes the folder, swaps an old app, keeps the old app on a failure', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'plans-install-'));
  try {
    const built = fakeApp(path.join(tmp, 'build', 'Shipyard.app'), 'new');
    const dest = path.join(tmp, 'home', 'Applications', 'Shipyard.app');

    // a missing parent folder is made; the symlink stays a link
    assert.deepEqual(installApp(built, dest), { path: dest });
    assert.ok(existsSync(path.join(dest, 'Contents', 'MacOS', 'new')));
    assert.ok(lstatSync(path.join(dest, 'Contents', 'link')).isSymbolicLink());
    assert.equal(readlinkSync(path.join(dest, 'Contents', 'link')), 'MacOS/new');

    // over an old app: the new file is there, the old one is gone, nothing is left beside it
    rmSync(dest, { recursive: true });
    fakeApp(dest, 'old');
    installApp(built, dest);
    assert.ok(existsSync(path.join(dest, 'Contents', 'MacOS', 'new')));
    assert.ok(!existsSync(path.join(dest, 'Contents', 'MacOS', 'old')));
    assert.ok(!existsSync(dest + '.new') && !existsSync(dest + '.old'));

    // a source that does not exist: it throws, and the old app stays
    rmSync(dest, { recursive: true });
    fakeApp(dest, 'old');
    assert.throws(() => installApp(path.join(tmp, 'missing.app'), dest));
    assert.ok(existsSync(path.join(dest, 'Contents', 'MacOS', 'old')));

    // the .new → dest swap fails: it throws, and the old app is put back
    let n = 0;
    const rename = (a, b) => { if (++n === 2) throw new Error('rename failed'); renameSync(a, b); };
    assert.throws(() => installApp(built, dest, { rename }), /rename failed/);
    assert.ok(existsSync(path.join(dest, 'Contents', 'MacOS', 'old')));
    assert.ok(!existsSync(dest + '.old'));

    // a stale .old and .new from a stopped install are removed (the failed swap above left its .new)
    rmSync(dest + '.new', { recursive: true, force: true });
    fakeApp(dest + '.old', 'stale');
    fakeApp(dest + '.new', 'stale');
    installApp(built, dest);
    assert.ok(existsSync(path.join(dest, 'Contents', 'MacOS', 'new')));
    assert.ok(!existsSync(dest + '.new') && !existsSync(dest + '.old'));

    // stopped between the two renames (no dest, only .old): .old is the last working app and comes back
    rmSync(dest, { recursive: true });
    fakeApp(dest + '.old', 'old');
    assert.throws(() => installApp(path.join(tmp, 'missing.app'), dest));
    assert.ok(existsSync(path.join(dest, 'Contents', 'MacOS', 'old')));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('with -message the program is a notifier: it sends one notification from the bundle and exits, before any window', () => {
  const mode = SWIFT.indexOf('if CommandLine.arguments.contains("-message")');
  assert.ok(mode > 0 && mode < SWIFT.indexOf('let app = NSApplication.shared'), 'the notifier mode exits before the app starts');
  assert.match(SWIFT, /exit\(sendNotification\(notifierArgs\(/);
  // the terminal-notifier flags that apps/scout/scout.mjs and apps/dashboard/server.mjs pass
  for (const flag of ['title', 'subtitle', 'message', 'open', 'group']) assert.ok(SWIFT.includes('opts["' + flag + '"]'), flag);
  assert.match(SWIFT, /status != \.authorized && status != \.provisional \{\s*return notifyFail\(/, 'not allowed → exit 1, so the caller falls back');
  assert.match(SWIFT, /func notifyFail\(_ why: String\) -> Int32 \{\s*FileHandle\.standardError\.write\([^\n]*\n\s*return 1\s*\}/, 'a failure says why on stderr and gives 1');
  assert.match(SWIFT, /UNUserNotificationCenter\.current\(\)\.delegate = self/, 'the app gets the clicks');
  assert.match(SWIFT, /if !sameOrigin\(url\) \{ NSWorkspace\.shared\.open\(url\); return \}/, 'a click on another origin opens the browser');
});

// the text of one Swift function, from its `func <name>(` line to the next `func ` at the same or a lower indent
const swiftFunc = (name) => {
  const i = SWIFT.indexOf('func ' + name + '(');
  assert.ok(i >= 0, 'main.swift has func ' + name);
  const lineStart = SWIFT.lastIndexOf('\n', i) + 1;
  const indent = SWIFT.slice(lineStart, i).match(/^\s*/)[0].length;
  const rest = SWIFT.slice(i + 1);
  const next = [...rest.matchAll(/\n(\s*)(?:@objc )?func /g)].find((m) => m[1].length <= indent);
  return next ? SWIFT.slice(i, i + 1 + next.index) : SWIFT.slice(i);
};

test('a notification click opens its link in the open page (openUrl hook), and loads it only as a fallback', () => {
  const fn = swiftFunc('openFromNotification');
  assert.ok(pageHooks().includes('openUrl'), 'the page has window.dashboard.openUrl');
  assert.match(fn, /if !sameOrigin\(url\) \{ NSWorkspace\.shared\.open\(url\); return \}/, 'another origin opens in the browser');
  assert.match(fn, /guard let web = web else \{ pendingOpen = url; return \}/, 'no window yet: the URL waits');
  assert.match(fn, /window\.dashboard && window\.dashboard\.openUrl \? window\.dashboard\.openUrl\(\.\.\.\\\(arg\)\) : false/);
  assert.match(fn, /if \(r as\? Bool\) != true \{ web\.load\(URLRequest\(url: url\)\) \}/, 'no hook or not opened: the window loads the URL');
  // the link goes to the page as one JSON string, never pasted into the script as raw text
  assert.match(fn, /JSONSerialization\.data\(withJSONObject: \[url\.absoluteString\]\)/);
});

test('a permission ask notification has Allow (unlock first) and Deny, set by the Shipyard ask flags', () => {
  const cat = swiftFunc('askCategory');
  assert.match(cat, /UNNotificationAction\(identifier: "allow", title: "Allow", options: \[\.authenticationRequired\]\)/);
  assert.match(cat, /UNNotificationAction\(identifier: "deny", title: "Deny", options: \[\.destructive\]\)/);
  assert.match(cat, /UNNotificationCategory\(identifier: "plans-ask"/);
  assert.match(swiftFunc('sendNotification'), /setNotificationCategories\(\[askCategory\(\)\]\)/);
  assert.match(swiftFunc('applicationDidFinishLaunching'), /setNotificationCategories\(\[askCategory\(\)\]\)/);
  assert.match(SWIFT, /if let project = opts\["askProject"\], let slug = opts\["askSlug"\], let askId = opts\["askId"\] \{\s*content\.categoryIdentifier = "plans-ask"\s*info\["ask"\] = \["project": project, "slug": slug, "id": askId\]/);
  // the click: the buttons answer the ask before the open-URL path, and the handler runs after the answer
  const from = SWIFT.indexOf('didReceive response: UNNotificationResponse');
  assert.ok(from > 0, 'main.swift has the didReceive delegate');
  const click = SWIFT.slice(from, SWIFT.indexOf('func openFromNotification', from));
  const buttons = click.indexOf('if action == "allow" || action == "deny"');
  assert.ok(buttons > 0 && buttons < click.indexOf('defer { completionHandler() }'), 'the buttons come before the click path');
  assert.match(click, /answerAsk\(ask, allow: action == "allow", open: [^\n]*done: completionHandler\)\s*return/);
  const answer = swiftFunc('answerAsk');
  assert.match(answer, /apiURL\("\/api\/chat\/answer"\)/);
  assert.match(answer, /req\.httpMethod = "POST"/);
  assert.match(answer, /"allow": allow/);
  assert.match(answer, /if !ok, let url = open \{ self\.openFromNotification\(url\) \}\s*done\(\)/, 'a failed answer opens the plan, and done runs once on every path');
  assert.equal((answer.match(/done\(\)/g) || []).length, 1);
});

test('the status poll sets the Dock badge and keeps the Mac awake, and reloads or relaunches only without unsent text', () => {
  assert.ok(SWIFT.includes('window.dashboard && window.dashboard.appStatus ? window.dashboard.appStatus() : null'));
  assert.ok(pageHooks().includes('appStatus'), 'the page has window.dashboard.appStatus');
  assert.match(SWIFT, /statusTimer = Timer\.scheduledTimer\(withTimeInterval: 5, repeats: true\)/);
  const tick = swiftFunc('statusTick');
  assert.match(tick, /NSApp\.dockTile\.badgeLabel = needs > 0 \? "\\\(needs\)" : nil/);
  assert.match(tick, /self\.setAwake\(working > 0\)/);
  // inside the appStatus() callback: the typing check first, then the relaunch or the reload
  const typing = tick.indexOf('if typing {');
  assert.ok(typing > tick.indexOf('readStatus {'), 'the checks sit in the appStatus() callback');
  assert.ok(tick.indexOf('if self.relaunchPending { self.relaunch(); return }') > typing);
  assert.ok(tick.indexOf('self.reloadAfterRestart()') > typing);
  assert.match(tick, /if let sb = self\.serverBoot, !boot\.isEmpty, boot != sb, !self\.reloading \{ self\.reloadAfterRestart\(\) \}/);
  // the reload: a fresh GET /api/app, then a second appStatus() call, then web.reload() only when both checks hold
  const reload = swiftFunc('reloadAfterRestart');
  assert.match(reload, /reloading = true/);
  const get = reload.indexOf('fetchApp {'), again = reload.indexOf('self.readStatus {'), doIt = reload.indexOf('self.web.reload()');
  assert.ok(get > 0 && again > get && doIt > again);
  assert.match(reload, /if !boot\.isEmpty && boot != fresh && !typing \{ self\.web\.reload\(\) \}/);
  assert.match(reload, /self\.serverBoot = nil; self\.reloading = false/, 'a failed GET clears serverBoot');
  // keep awake with a power assertion, ended at quit
  assert.match(swiftFunc('setAwake'), /beginActivity\(options: \.idleSystemSleepDisabled, reason: "Shipyard: a run or a chat works"\)/);
  assert.match(swiftFunc('setAwake'), /endActivity\(a\)/);
  assert.match(swiftFunc('applicationWillTerminate'), /setAwake\(false\)/);
  assert.match(swiftFunc('applicationWillTerminate'), /statusTimer\?\.invalidate\(\)[\s\S]*serverTimer\?\.invalidate\(\)/);
});

test('the update bar compares the source hash with ShellHash, builds through the server and restarts by PID, never by name', () => {
  assert.match(SWIFT, /Bundle\.main\.object\(forInfoDictionaryKey: "ShellHash"\)/);
  assert.match(SWIFT, /apiURL\("\/api\/app"\)/);
  assert.match(swiftFunc('buildApp'), /apiURL\("\/api\/app\/build"\)/);
  assert.match(SWIFT, /NSButton\(title: "Build and install", target: self, action: #selector\(buildApp\(_:\)\)\)/);
  assert.match(swiftFunc('serverTick'), /self\.showBar\("New version ready", button: "Build and install"\)/);
  assert.match(swiftFunc('serverTick'), /case "done":[\s\S]*self\.relaunchPending = true/);
  assert.match(swiftFunc('serverTick'), /case "failed":[\s\S]*self\.showBar\(lastLines\(out, 3\), error: true, button: "Try again"\)/);
  assert.match(swiftFunc('scheduleServerPoll'), /withTimeInterval: buildWaiting \? 2 : 10/);
  // a build that the server no longer knows ends the wait with Try again, never a spinner for ever
  assert.match(swiftFunc('serverTick'), /guard let b = app\["build"\] as\? \[String: Any\] else \{\s*self\.buildWaiting = false\s*self\.buildFailed = true[\s\S]{0,120}button: "Try again"\)/);
  // the relaunch: a helper waits with kill -0 (no signal) and opens the new build; the values go as arguments
  const rel = swiftFunc('relaunch');
  assert.ok(rel.includes('"-c", "while kill -0 \\"$1\\" 2>/dev/null; do sleep 0.2; done; exec /usr/bin/open \\"$2\\"", "sh", "\\(ProcessInfo.processInfo.processIdentifier)", path]'));
  assert.ok(rel.indexOf('NSApp.terminate(nil)') > rel.indexOf('try p.run()'));
  // relaunch() is called only from the status poll
  const calls = [...SWIFT.matchAll(/relaunch\(\)/g)].length;
  assert.equal(calls - 1, (swiftFunc('statusTick').match(/relaunch\(\)/g) || []).length, 'every relaunch() call sits in statusTick');
  // AGENTS.md: never stop processes by name; the app quits only itself
  for (const bad of ['pkill', 'killall', 'forceTerminate']) assert.ok(!SWIFT.includes(bad), 'main.swift has no ' + bad);
  assert.doesNotMatch(SWIFT, /NSRunningApplication[\s\S]{0,200}\.terminate\(\)/);
  assert.doesNotMatch(SWIFT, /\.terminate\(\)/);
});

test('build.mjs compiles, signs and does not install with --no-install', { skip: !canCompile }, () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'plans-build-'));
  const home = mkdtempSync(path.join(os.tmpdir(), 'plans-home-'));
  try {
    const r = spawnSync(process.execPath, [SCRIPT, '--out', tmp, '--no-install', '--url', 'https://shipyard.test'],
      { env: { ...process.env, HOME: home }, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const bin = path.join(tmp, 'Shipyard.app', 'Contents', 'MacOS', 'Shipyard');
    assert.ok(existsSync(bin));
    assert.ok(statSync(bin).mode & 0o111, 'the binary is executable');
    assert.ok(existsSync(path.join(tmp, 'Shipyard.app', 'Contents', 'Resources', 'AppIcon.icns')), 'the app has its icon');
    const plist = readFileSync(path.join(tmp, 'Shipyard.app', 'Contents', 'Info.plist'), 'utf8');
    assert.match(plist, /https:\/\/shipyard\.test/);
    // the app keeps the hash of the source it was built from
    assert.match(plist, new RegExp('<key>ShellHash</key>\\s*<string>' + shellHash(path.join(HERE, '..')) + '</string>'));
    assert.equal(spawnSync('codesign', ['--verify', path.join(tmp, 'Shipyard.app')]).status, 0);
    assert.ok(!existsSync(path.join(home, 'Applications', 'Shipyard.app')));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

test('without --url the build opens the site of the Caddy file in HOME', { skip: !canCompile }, () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'plans-build-'));
  const home = mkdtempSync(path.join(os.tmpdir(), 'plans-home-'));
  try {
    mkdirSync(path.join(home, '.claude', 'pipeline-dashboard'), { recursive: true });
    writeFileSync(path.join(home, '.claude', 'pipeline-dashboard', 'caddy-site.caddy'), 'dash.example.test {\n\ttls internal\n}\n');
    const r = spawnSync(process.execPath, [SCRIPT, '--out', tmp, '--no-install'], { env: { ...process.env, HOME: home }, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.match(readFileSync(path.join(tmp, 'Shipyard.app', 'Contents', 'Info.plist'), 'utf8'),
      /<key>PlansURL<\/key>\s*<string>https:\/\/dash\.example\.test<\/string>/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

test('npm run build-app runs build.mjs', () => {
  const { scripts } = JSON.parse(readFileSync(path.join(HERE, '..', '..', '..', 'package.json'), 'utf8'));
  assert.equal(scripts['build-app'], 'node apps/plans-mac/build.mjs');
  assert.ok(existsSync(path.join(HERE, '..', '..', '..', 'apps', 'plans-mac', 'build.mjs')));
});

test('build.mjs refuses an http --url before it compiles', { skip: !IS_MAC }, () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--url', 'http://shipyard.test', '--no-install'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--url must be an https:\/\/ URL/);
});

test('build.mjs stops when --url or --out has no value', { skip: !IS_MAC }, () => {
  for (const args of [['--url'], ['--out', '--no-install'], ['--url', '--no-install']]) {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, /needs a value/, args.join(' '));
  }
});

test('build.mjs builds only on macOS', { skip: IS_MAC }, () => {
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /builds only on macOS/);
});
