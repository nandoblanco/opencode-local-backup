"use strict";

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import ts from "typescript";
import { createServer } from "vite";
import solid from "vite-plugin-solid";
import { chromium } from "playwright";

const debug = false;
const versions = ["2.4.1", "2.4.2", "2.4.3", "2.4.4", "2.4.5", "2.4.6"];
const output = ".screenshots/release-panel-compat";
const paths = {
  host: "packages/app/src/runtime/plugin/host-apis.tsx",
  tabs: "packages/app/src/shell/tabs/tabs.tsx",
  navigation: "packages/app/src/shell/navigation/sidebar.tsx",
  machine: "packages/app/src/runtime/plugin/host-layout-machine.ts",
  panel: "packages/app/src/shell/state/session-tabs.ts",
};
await mkdir(output, { recursive: true });
const evidence = [];

function extract(text, name, kind = "variable") {
  const file = ts.createSourceFile("release.tsx", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const matches = [];
  function visit(node) {
    if (node.name?.getText(file) === name) {
      if (kind === "variable" && ts.isVariableDeclaration(node) && node.initializer) matches.push(`const ${name} = ${node.initializer.getText(file)};`);
      if (kind === "function" && ts.isFunctionDeclaration(node)) matches.push(node.getText(file).replace(/^export /, ""));
      if (kind === "method" && ts.isMethodDeclaration(node) && node.body) matches.push(`function ${node.getText(file)}`);
      if (kind === "property" && ts.isPropertyAssignment(node)) matches.push(`const ${name} = ${node.initializer.getText(file)};`);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.equal(matches.length, 1, `Expected exactly one ${kind} ${name}`);
  return matches[0];
}

for (const version of versions) {
  const sources = Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([key, path]) => {
    if (key === "navigation" && ["2.4.1", "2.4.2", "2.4.3"].includes(version)) path = "packages/app/src/shell/titlebar/sidebar-customized.tsx";
    const response = await fetch(`https://raw.githubusercontent.com/anomalyco/opencode/v${version}/${path}`);
    assert.equal(response.status, 200, `${version}: ${path}`);
    const text = await response.text();
    await writeFile(`${output}/${version}-${key}.txt`, text);
    return [key, text];
  })));
  const olderNavigation = ["2.4.1", "2.4.2", "2.4.3"].includes(version);
  const navigation = extract(sources.navigation, olderNavigation ? "openSession" : "open");
  assert.match(navigation, olderNavigation ? /preview: true/ : /tabs\.select\(/, `${version}: navigation opens session`);
  assert.doesNotMatch(navigation, /addSessionTab/, `${version}: navigation does not register a tab`);
  const production = [
    extract(sources.tabs, "findSessionTab", "function"),
    extract(sources.tabs, "navigateTab"),
    extract(sources.tabs, "sessionTab", "method"),
    extract(sources.tabs, "addSessionTab", "property"),
    extract(sources.tabs, "region", "method"),
    extract(sources.tabs, "setRegion", "method"),
    ...["shellTab", "sideOpened", "paneOpened", "reveal", "place", "openAt", "state", "openSession"].map(name => extract(sources.host, name)),
    extract(sources.machine, "selectPanelState", "function"),
    ...["sessionTabPane", "sessionTabPreview"].map(name => extract(sources.panel, name)),
    ...["sessionPaneTab", "openSessionTab"].map(name => extract(sources.panel, name, "function")),
  ].join("\n");
  const factory = `
import { createRoot, startTransition, batch } from "solid-js";
import { createStore, produce } from "solid-js/store";
export function createReleaseHost(mode) {
  const server = "test";
  const session = { id: "test-session", key: "test\\ntest-session", tab: "", server: { id: server } };
  const tab = { type: "session", server, sessionId: session.id };
  const [store, setStore] = createStore(mode === "stored" ? [tab] : []);
  const [regions, setRegions] = createStore({});
  let previewTab = mode === "preview" ? tab : undefined;
  const preview = { current: () => previewTab, release: () => { previewTab = undefined; }, clear: () => { previewTab = undefined; } };
  const shared = () => false;
  const sharedSide = {};
  const setSharedSide = () => { throw new Error("Unexpected shared region write"); };
  const tabKey = tab => tab.server + "\\n" + tab.sessionId;
  const tabHref = tabKey;
  let route;
  const navigate = href => { route = href; };
  const setRecentKey = () => {};
  const ServerConnection = { Key: { make: id => id }, key: connection => connection.id };
  const servers = { list: [{ id: server }] };
  let storedPanel = { tabs: { all: [] } };
  const stateKey = () => session.key;
  const mountedSession = () => false;
  const narrow = () => false;
  const provider = () => undefined;
  const listed = () => [];
  const uncover = () => {};
  const dispatchSide = () => {};
  const layout = { panel: {
    state: () => storedPanel.tabs,
    open: (value, key, transient, first) => { storedPanel = openSessionTab(storedPanel, key, transient, first); },
  } };
  const openNotificationSession = () => { throw new Error("Unexpected focus request"); };
  ${production}
  const tabs = { store, region, setRegion, sessionTab, addSessionTab, select: navigateTab };
  const hidden = () => !tabs.region(tabs.sessionTab(server, session.id), "side");
  function sync() { document.getElementById("review-panel").setAttribute("aria-hidden", String(hidden())); }
  const registrations = [];
  const ctx = {
    sessions: { current: () => session },
    toast: { show: value => { throw new Error(value.title); } },
    layout: {
      narrow,
      open(key, ref) { openAt(key, ref, stateKey(ref), undefined, "open"); sync(); },
      state,
      side: { opened: sideOpened },
    },
    commands: { run(id) {
      if (id !== "review.toggle") throw new Error("Unexpected command");
      const current = tabs.sessionTab(server, session.id);
      tabs.setRegion(current, "side", !tabs.region(current, "side"));
      sync();
    } },
    tabs: { open(...args) { registrations.push(args); openSession(...args); sync(); } },
  };
  if (mode !== "preview") tabs.select(tab);
  sync();
  return { ctx, session, hidden, registrations, count: () => store.length, route: () => route };
}
export { createRoot };
`;
  await writeFile(`${output}/${version}-host.js`, ts.transpileModule(factory, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText);
  evidence.push({ version, hashes: Object.fromEntries(Object.entries(sources).map(([key, text]) => [key, createHash("sha256").update(text).digest("hex")])), navigation: navigation.trim() });
}

const backup = await readFile("gui.tsx", "utf8");
await writeFile(`${output}/recovery.js`, ts.transpileModule(`import { createComputed, createRoot } from "solid-js";\n${extract(backup, "ensureSidePanelVisible", "function")}\nexport { ensureSidePanelVisible };`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText);
const server = await createServer({ configFile: false, plugins: [solid()], resolve: { dedupe: ["solid-js"] }, server: { host: "127.0.0.1", port: 5197, strictPort: true } });
await server.listen();
const browser = await chromium.launch();
const results = [];
try {
  for (const version of versions) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.goto("http://127.0.0.1:5197/test/panel-fallback.html");
    await page.waitForFunction(() => window.fallbackTest);
    const rows = await page.evaluate(async version => {
      const { createReleaseHost, createRoot } = await import(`/.screenshots/release-panel-compat/${version}-host.js`);
      const { ensureSidePanelVisible } = await import("/.screenshots/release-panel-compat/recovery.js");
      const rows = [];
      for (const mode of ["stored", "preview", "tabless"]) {
        let dispose;
        const host = createRoot(stop => { dispose = stop; return createReleaseHost(mode); });
        const key = "backup:backups";
        host.ctx.layout.open(key, host.session);
        const before = { hidden: host.hidden(), state: host.ctx.layout.state(key, host.session), tabs: host.count() };
        ensureSidePanelVisible(host.ctx, key, host.session);
        const firstClick = { hidden: host.hidden(), state: host.ctx.layout.state(key, host.session), tabs: host.count() };
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const afterSettled = { hidden: host.hidden(), state: host.ctx.layout.state(key, host.session), tabs: host.count() };
        host.ctx.layout.open(key, host.session);
        ensureSidePanelVisible(host.ctx, key, host.session);
        rows.push({ mode, before, firstClick, afterSettled, afterRepeatHidden: host.hidden(), registrations: host.registrations, route: host.route() });
        dispose();
      }
      return rows;
    }, version);
    for (const row of rows) {
      assert.equal(row.before.hidden, row.mode !== "stored", `${version} ${row.mode}: native symptom`);
      assert.equal(row.before.state, row.mode === "stored" ? "visible" : "active");
      assert.equal(row.afterRepeatHidden, false, `${version} ${row.mode}: second click opens panel`);
      assert.equal(row.registrations.length, row.mode === "tabless" ? 1 : 0);
      if (row.mode === "tabless") {
        assert.deepEqual(row.registrations[0], [{ server: "test", id: "test-session" }]);
        assert.equal(row.afterSettled.tabs, 1);
      }
    }
    assert.deepEqual(errors, []);
    await page.evaluate(({ version, rows }) => {
      document.body.replaceChildren();
      const title = document.createElement("h1");
      title.textContent = `OpenCode ${version}: released host-code test`;
      const details = document.createElement("pre");
      details.textContent = JSON.stringify(rows, null, 2);
      document.body.append(title, details);
    }, { version, rows });
    await page.screenshot({ path: `${output}/${version}-results-1280.png`, fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    results.push({ version, rows });
    console.log(`${version}: ${rows.map(row => `${row.mode}: native=${row.before.hidden ? "hidden" : "visible"}, first-click=${row.firstClick.hidden ? "hidden" : "visible"}, settled=${row.afterSettled.hidden ? "hidden" : "visible"}, second-click=${row.afterRepeatHidden ? "hidden" : "visible"}`).join("; ")}`);
    if (debug) console.log(JSON.stringify(rows));
    await page.close();
  }
  await writeFile(`${output}/results.json`, JSON.stringify({ evidence, results, limitation: "Extracted official release functions in Chromium with isolated fixture dependencies. Not installed historical Electron apps or a full navigation integration test." }, null, 2));
  const failures = results.flatMap(result => result.rows.filter(row => row.afterSettled.hidden).map(row => `${result.version} ${row.mode}`));
  if (failures.length) {
    console.error(`FAIL first-click recovery after render settles: ${failures.join(", ")}`);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  await server.close();
}
