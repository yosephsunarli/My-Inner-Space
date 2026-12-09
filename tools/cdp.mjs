// Tiny Chrome DevTools Protocol driver for headless tests and screenshots (no puppeteer needed).
// Each page gets its own browser context, so storage is separate (like separate people).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const problems = [];

export async function launch({ profileDir } = {}) {
  const PORT = 9300 + Math.floor(Math.random() * 600);
  const profile = fs.mkdtempSync(path.join(profileDir || os.tmpdir(), 'lembar-chrome-'));
  const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });
  let ver;
  for (let i = 0; i < 80 && !ver; i++) {
    await sleep(200);
    try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch (e) { /* starting */ }
  }
  if (!ver) throw new Error('Chrome did not start');
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? p.rej(new Error(JSON.stringify(msg.error))) : p.res(msg.result);
    } else if (msg.sessionId && listeners.has(msg.sessionId)) listeners.get(msg.sessionId)(msg);
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params, sessionId }));
  });
  return {
    send, listeners,
    close: () => { try { ws.close(); } catch (e) { /* */ } proc.kill(); setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* locked */ } }, 800); }
  };
}

export const VIEWPORTS = {
  phone: { width: 390, height: 844, deviceScaleFactor: 2, mobile: true },
  small: { width: 360, height: 680, deviceScaleFactor: 2, mobile: true },
  tablet: { width: 820, height: 1180, deviceScaleFactor: 1, mobile: true },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }
};

export async function openPage(b, name, url, view = 'phone', { ready = 'return document.readyState === "complete" && !!window.__lembar' } = {}) {
  const { browserContextId } = await b.send('Target.createBrowserContext', { disposeOnDetach: true });
  const { targetId } = await b.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => b.send(m, p, sessionId);
  b.listeners.set(sessionId, (msg) => {
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      problems.push(`[${name}] exception: ${(d.exception && d.exception.description) || d.text}`);
    } else if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) {
      const text = msg.params.args.map((a) => a.value ?? a.description).join(' ');
      if (!/AudioContext|GPU stall|swiftshader|WebGL|GroupMarkerNotSet/i.test(text)) problems.push(`[${name}] console.${msg.params.type}: ${text}`);
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      const e = msg.params.entry;
      if (!/favicon|WebGL|GPU|status of 400/i.test(e.text + e.url)) problems.push(`[${name}] log: ${e.text} ${e.url || ''}`);
    }
  });
  await s('Runtime.enable');
  await s('Page.enable');
  await s('Log.enable');
  await s('Emulation.setDeviceMetricsOverride', VIEWPORTS[view] || view);
  if ((VIEWPORTS[view] || view).mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const page = {
    name, s,
    async eval(expr) {
      const r = await s('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(`[${name}] eval: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}\n  in: ${expr.slice(0, 300)}`);
      return r.result.value;
    },
    async go(u) {
      await s('Page.navigate', { url: u });
      await page.waitFor(ready, 20000, 'page load ' + u);
    },
    async waitFor(expr, ms = 10000, what) {
      const t0 = Date.now();
      let last;
      while (Date.now() - t0 < ms) {
        last = await page.eval(expr).catch((e) => { last = e.message; return false; });
        if (last) return last;
        await sleep(150);
      }
      throw new Error(`[${name}] timed out waiting for ${what || expr}`);
    },
    click: (sel) => page.eval(`const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('no ' + ${JSON.stringify(sel)}); el.click(); return true;`),
    type: (sel, text) => page.eval(`const el = document.querySelector(${JSON.stringify(sel)}); el.focus(); el.value = ${JSON.stringify(text)}; el.dispatchEvent(new Event('input', {bubbles: true})); el.dispatchEvent(new Event('change', {bubbles: true})); return true;`),
    text: (sel) => page.eval(`const el = document.querySelector(${JSON.stringify(sel)}); return el ? el.textContent.trim() : null;`),
    // a real tap through the input pipeline (pointer events on the canvas)
    async tap(x, y) {
      const mobile = (VIEWPORTS[view] || view).mobile;
      if (mobile) {
        await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await sleep(40);
        await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await s('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await sleep(40);
        await s('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      }
    },
    // a finger (on touch views) or the mouse sliding from one point to another
    async slide(x0, y0, x1, y1, steps = 10) {
      if (!(VIEWPORTS[view] || view).mobile) return page.drag(x0, y0, x1, y1, steps);
      await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
      for (let i = 1; i <= steps; i++) { await s('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps }] }); await sleep(20); }
      await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
    async drag(x0, y0, x1, y1, steps = 8) {
      await s('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', clickCount: 1 });
      for (let i = 1; i <= steps; i++) { await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps, button: 'left', buttons: 1 }); await sleep(16); }
      await s('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y: y1, button: 'left', clickCount: 1 });
    },
    async shot(file) {
      await sleep(300);
      const r = await s('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
      return file;
    },
    setView: (v) => s('Emulation.setDeviceMetricsOverride', VIEWPORTS[v] || v),
    close: () => b.send('Target.closeTarget', { targetId })
  };
  await page.go(url);
  return page;
}
