"use strict";

import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createServer } from "vite";
import solid from "vite-plugin-solid";
import { chromium } from "playwright";

const suite = process.argv.includes("--suite");
const server = await createServer({ configFile: false, plugins: [solid()], resolve: { dedupe: ["solid-js", "@opencode/plugin"] }, server: { host: "127.0.0.1", port: 5198, strictPort: true, fs: { allow: [".."] } } });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => { if (message.type() === "error" || message.text().includes("[panel-recovery]")) errors.push(message.text()); });
try {
  await page.goto(`http://127.0.0.1:5198/test/panel-fallback.html${suite ? "?suite" : ""}`);
  await page.waitForFunction(() => window.fallbackTest);
  await page.evaluate(() => window.fallbackTest.activate());
  if (suite) {
  await page.locator("#session-header").getByText("75%", { exact: true }).waitFor();
  assert.equal(await page.locator("#session-header").getByText("Context", { exact: true }).count(), 0);
  assert.equal(await page.getByRole("button", { name: "Save & Copy Handoff", exact: true }).count(), 0);
   await page.evaluate(() => window.fallbackTest.commands.get("tokens:handoff").run());
  await page.waitForFunction(() => window.fallbackTest.copies.length === 1);
  assert.equal(await page.evaluate(() => window.fallbackTest.drafts.length), 0);
  assert.equal(await page.evaluate(() => window.fallbackTest.copies[0]), "Continue from the saved checkpoint.");
  await page.evaluate(() => { window.fallbackTest.copies.length = 0; });
  assert.equal(await page.locator("#session-header button[aria-label]").count(), 0, "header has percentage badges only, no shortcut icons");
  await mkdir(".screenshots", { recursive: true });
  await page.screenshot({ path: ".screenshots/session-header-percentages-1280.png" });
  assert.equal(await page.locator('button[data-action="vertical-tabs-search"] span').first().innerText(), "Search");
  assert.equal(await page.locator('button[data-action="vertical-tabs-usage"] span').first().innerText(), "DLab Balance");
  assert.equal(await page.locator('button[data-action="vertical-tabs-tokens"] span').first().innerText(), "Token Audit");
  assert.equal((await page.locator("#sidebar").innerText()).includes("Ctrl+"), false, "no shortcuts shown in left sidebar");
  await page.locator("#sidebar").screenshot({ path: ".screenshots/sidebar-nav-items.png" });
  }
  await mkdir(".screenshots", { recursive: true });
  for (const name of suite ? ["usage", "tokens", "search", "memory", "backup"] : ["backup"]) {
    await page.evaluate(() => window.fallbackTest.blank());
    await page.getByRole("button", { name, exact: true }).click();
    await page.locator("dialog").waitFor();
    await page.waitForFunction(() => !document.querySelector('[role="progressbar"]'));
    await page.evaluate(name => window.fallbackTest.commands.get(`${name}:${name === "backup" ? "backups" : name}`).run(), name);
    assert.equal(await page.locator("dialog").count(), 1, `${name}: repeated open does not stack`);
    if (name === "usage") {
      assert.equal(await page.getByText("Token Explorer", { exact: true }).count(), 0);
      assert.equal(await page.getByRole("button", { name: "30 Days", exact: true }).count(), 0);
      await page.locator("dialog").getByText("DLab Balance").first().waitFor();
      await page.locator("dialog").getByText("Models Usage Breakdown", { exact: true }).waitFor();
      await page.locator("dialog").getByRole("tab", { name: "Today", exact: true }).click();
      await page.locator("dialog").getByRole("tab", { name: "This Week", exact: true }).click();
      await page.locator("dialog").getByRole("tab", { name: "All Time", exact: true }).click();
      await page.locator("dialog").getByRole("tab", { name: "Date Range", exact: true }).click();
      await page.locator("dialog").getByRole("button", { name: "Apply Range", exact: true }).waitFor();
      await page.screenshot({ path: ".screenshots/dlab-balance-date-range-1280.png" });
      await page.locator("dialog").getByRole("tab", { name: "This Month", exact: true }).click();
    }
    if (name === "tokens") {
      await page.locator("dialog").getByText("Token Audit").first().waitFor();
      await page.getByText("1.0K", { exact: true }).waitFor();
      await page.getByRole("button", { name: "All-Time", exact: true }).click();
      await page.getByText("3.0K", { exact: true }).waitFor();
      await page.getByRole("button", { name: "30 Days", exact: true }).click();
      await page.locator("dialog summary").filter({ hasText: "Sort:" }).click();
      await page.locator("dialog").getByRole("menuitem", { name: "Total w/ cache", exact: true }).click();
      await page.locator("dialog input.olu-tag-add-input").fill("audit-verified");
      await page.locator("dialog").getByRole("button", { name: "+ Tag", exact: true }).click();
      await page.locator("dialog .olu-tag-pill-label").filter({ hasText: "#audit-verified" }).waitFor();
      await page.screenshot({ path: ".screenshots/token-audit-per-session-1280.png" });
      await page.locator("dialog").getByRole("tab", { name: /Per Tag/ }).click();
      await page.locator("dialog").getByText(/Sessions Tagged #/).waitFor();
      await page.screenshot({ path: ".screenshots/token-audit-per-tag-1280.png" });
      await page.locator("dialog").getByRole("tab", { name: /Per Session/ }).click();
      await page.getByPlaceholder("Search topics or filter: project:cms model:claude #playwright * ...").fill("project:cms");
      await page.getByRole("button", { name: "★ Liked", exact: true }).first().click();
      await page.getByRole("button", { name: "Clear", exact: true }).click();
      assert.equal(await page.locator(".olu-provider-card").count(), 0);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: `.screenshots/${name}-fallback-1280.png` });
    await page.keyboard.press("Escape");
    await page.locator("dialog").waitFor({ state: "detached" });
    await page.getByRole("button", { name, exact: true }).click();
    await page.locator("dialog").waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.evaluate(() => window.fallbackTest.activate());
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(await page.locator("dialog").count(), 0, `${name}: active session uses panel`);
    assert.equal(await page.locator("#review-panel").getAttribute("aria-hidden"), "false", `${name}: stored session opens review panel directly`);
    assert.equal(await page.evaluate(() => window.fallbackTest.reviewToggleCalls.length), 0, `${name}: stored session does not call review.toggle`);
    assert.ok(await page.evaluate(name => window.fallbackTest.calls.some(key => key.startsWith(`${name}:`)), name));
    await page.waitForFunction(() => !document.querySelector('[role="progressbar"]'));
    if (name === "search") {
      await page.evaluate(() => window.fallbackTest.setSearchDelay(600));
      await page.locator("#panel input").first().fill("architecture");
      await page.locator("#panel .ols-loading-center").waitFor();
      await page.screenshot({ path: ".screenshots/search-centered-spinner-1280.png" });
      await page.waitForFunction(() => !document.querySelector("#panel .ols-loading-center"));
      await page.evaluate(() => window.fallbackTest.setSearchDelay(0));
    }
    await page.screenshot({ path: `.screenshots/${name}-panel-1280.png` });
    await page.evaluate(() => window.fallbackTest.activatePreview());
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(await page.locator("dialog").count(), 0, `${name}: preview session uses panel`);
    assert.equal(await page.locator("#review-panel").getAttribute("aria-hidden"), "false", `${name}: preview session opens closed review panel`);
    assert.equal(await page.evaluate(() => window.fallbackTest.reviewToggleCalls.length), 1, `${name}: preview session invokes review.toggle once`);
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(await page.locator("#review-panel").getAttribute("aria-hidden"), "false", `${name}: preview session keeps already-open review panel open`);
    assert.equal(await page.evaluate(() => window.fallbackTest.reviewToggleCalls.length), 1, `${name}: preview session does not re-toggle when already open`);
    await page.evaluate(() => window.fallbackTest.activateTabless());
    await page.getByRole("button", { name, exact: true }).click();
    await page.waitForFunction(() => document.getElementById("review-panel").getAttribute("aria-hidden") === "false");
    assert.deepEqual(await page.evaluate(() => window.fallbackTest.tabOpenCalls), [{ server: "test", id: "tabless-pinned" }], `${name}: registers the missing tab without requesting focus`);
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(await page.locator("#review-panel").getAttribute("aria-hidden"), "false", `${name}: repeat open does not close panel`);
    assert.equal(await page.evaluate(() => window.fallbackTest.tabOpenCalls.length), 1, `${name}: does not re-register tab`);
    await page.waitForFunction(() => !document.querySelector('[role="progressbar"]'));
    await page.screenshot({ path: `.screenshots/${name}-tabless-1280.png` });
  }
  if (suite) {
    await page.evaluate(() => window.fallbackTest.commands.get("tokens:handoff").run());
  await page.waitForFunction(() => window.fallbackTest.copies.length === 1);
  assert.equal(await page.evaluate(() => window.fallbackTest.copies[0]), "Continue from the saved checkpoint.");
  assert.equal(await page.evaluate(() => window.fallbackTest.drafts.length), 0);
  for (const name of ["editor", "relay"]) {
    await page.evaluate(() => window.fallbackTest.activate());
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(await page.locator("#review-panel").getAttribute("aria-hidden"), "false", `${name}: stored panel opens natively`);
    assert.equal(await page.evaluate(() => window.fallbackTest.reviewToggleCalls.length), 0);
    await page.evaluate(() => window.fallbackTest.activatePreview());
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(await page.locator("#review-panel").getAttribute("aria-hidden"), "false", `${name}: preview panel opens`);
    assert.equal(await page.evaluate(() => window.fallbackTest.reviewToggleCalls.length), 1);
    await page.evaluate(() => window.fallbackTest.activateTabless());
    await page.getByRole("button", { name, exact: true }).click();
    await page.waitForFunction(() => document.getElementById("review-panel").getAttribute("aria-hidden") === "false");
    assert.equal(await page.evaluate(() => window.fallbackTest.tabOpenCalls.length), 1);
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(await page.locator("#review-panel").getAttribute("aria-hidden"), "false", `${name}: repeat open keeps panel visible`);
    assert.equal(await page.evaluate(() => window.fallbackTest.tabOpenCalls.length), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: `.screenshots/${name}-tabless-1280.png` });
  }
  }
  for (const name of suite ? ["usage", "tokens", "search", "memory", "backup", "editor", "relay"] : ["backup"]) {
    await page.evaluate(async name => {
      const test = window.fallbackTest;
      const command = test.commands.get(`${name}:${name === "backup" ? "backups" : name === "editor" ? "open" : name === "relay" ? "relay-status" : name}`);
      const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
      test.activateTabless();
      test.setRegistration(2);
      command.run();
      await settle();
      if (document.getElementById("review-panel").getAttribute("aria-hidden") !== "false") throw new Error(`${name}: delayed registration did not recover`);
      test.activateTabless();
      command.run();
      test.blank();
      await settle();
      if (document.getElementById("review-panel").getAttribute("aria-hidden") !== "true") throw new Error(`${name}: recovery reopened after leaving session`);
      test.activateTabless();
      command.run();
      test.closePanel();
      await settle();
      if (document.getElementById("review-panel").getAttribute("aria-hidden") !== "true") throw new Error(`${name}: recovery reopened a closed panel`);
      test.activateTabless();
      command.run();
      test.blank();
      test.returnToSession({ id: "tabless-pinned", server: { id: "test" } });
      await settle();
      if (document.getElementById("review-panel").getAttribute("aria-hidden") !== "true") throw new Error(`${name}: stale recovery reopened after leaving and returning`);
      test.activateTabless();
      command.run();
      test.setNarrow(true);
      test.setNarrow(false);
      await settle();
      if (document.getElementById("review-panel").getAttribute("aria-hidden") !== "true") throw new Error(`${name}: stale recovery reopened after narrow-mode transition`);
      test.setRegistration(0);
    }, name);
    await page.evaluate(() => { window.fallbackTest.activateTabless(); window.fallbackTest.setNarrow(true); });
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(await page.evaluate(() => window.fallbackTest.tabOpenCalls.length), 0, `${name}: narrow layout does not register tabs`);
    assert.equal(await page.evaluate(() => window.fallbackTest.reviewToggleCalls.length), 0, `${name}: narrow layout does not toggle desktop side region`);
    await page.evaluate(() => window.fallbackTest.setNarrow(false));
  }
  for (const name of suite ? ["usage", "tokens", "search", "memory", "backup", "editor", "relay"] : ["backup"]) await page.evaluate(async name => {
    const test = window.fallbackTest;
    test.activateTabless();
    test.setRegistration(0, true);
    test.commands.get(`${name}:${name === "backup" ? "backups" : name === "editor" ? "open" : name === "relay" ? "relay-status" : name}`).run();
    test.setRegistration(0);
    for (let frame = 0; frame < 65; frame++) await new Promise(requestAnimationFrame);
    const writes = test.calls.length;
    for (let frame = 0; frame < 5; frame++) await new Promise(requestAnimationFrame);
    if (test.calls.length !== writes) throw new Error(`${name}: retry writes continued after exhaustion`);
  }, name);
  assert.equal(await page.evaluate(() => window.fallbackTest.toasts.filter(value => value.title === "Unable to open panel").length), suite ? 7 : 1, "failed registration stops retrying and reports a user-facing error");
  await page.setViewportSize({ width: 375, height: 900 });
  for (const name of suite ? ["usage", "tokens", "search", "memory", "backup", "editor", "relay"] : ["backup"]) {
    await page.evaluate(() => { window.fallbackTest.activateTabless(); window.fallbackTest.setNarrow(true); });
    await page.getByRole("button", { name, exact: true }).click();
    assert.equal(await page.evaluate(() => window.fallbackTest.tabOpenCalls.length), 0);
    assert.equal(await page.evaluate(() => window.fallbackTest.reviewToggleCalls.length), 0);
    await page.waitForFunction(() => !document.querySelector('[role="progressbar"]'));
    await page.screenshot({ path: `.screenshots/${name}-narrow-375.png`, fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${name}: narrow viewport overflow`);
  }
  assert.deepEqual(errors, []);
  console.log(`PASS: ${suite ? "all seven plugins" : "standalone backup"}: first-click tabless panels, duplicate-open guards, Escape, close/reopen, active-session panels, console and page overflow`);
} finally {
  await browser.close();
  await server.close();
}
