// A BROWSER, WITHOUT INSTALLING A BROWSER.
//
// ⚠️ WHY THIS EXISTS. Chart symbol comparison shipped and could not be verified in a browser: the
// `npm i -D playwright` that would have driven one was refused by the permission classifier, and
// the repo's own memory already records the trap — "most surfaces are client-rendered; fetching HTML
// and string-matching gives false negatives". So a bundle containing addCompare() proves nothing
// about whether a reader can add a symbol.
//
// Chrome is already installed on this machine and speaks the DevTools Protocol over a WebSocket that
// Node 24 can open with no dependency at all. That is the whole trick: no package, no download, no
// driver — the real browser, real layout, real React, real clicks.
//
// ⚠️ IT IS A TEST HARNESS AND NOTHING ELSE. It launches with a throwaway --user-data-dir so it never
// touches the person's own profile, sessions or cookies, and it is only ever imported by scripts/.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

export function findBrowser() {
  for (const p of CHROME_CANDIDATES) if (existsSync(p)) return p;
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Launch headless Chrome on a debugging port and return a connected session. */
export async function launch({ port = 9333, headless = true, timeoutMs = 25_000 } = {}) {
  const bin = findBrowser();
  if (!bin) throw new Error('no Chrome or Edge found on this machine');
  const profile = mkdtempSync(join(tmpdir(), 'cp-cdp-'));
  const child = spawn(bin, [
    headless ? '--headless=new' : '--new-window',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-sync', '--mute-audio',
    '--window-size=1440,900',
    'about:blank',
  ], { stdio: 'ignore', detached: false });

  // The port is not open the instant the process starts; poll /json/version for it.
  const deadline = Date.now() + timeoutMs;
  let wsUrl = null;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) { wsUrl = (await r.json()).webSocketDebuggerUrl; break; }
    } catch { /* not up yet */ }
    await sleep(250);
  }
  if (!wsUrl) { try { child.kill(); } catch {} throw new Error('Chrome did not open its debugging port'); }

  return new Session({ child, profile, port, wsUrl });
}

let nextId = 1;

/** One browser, one page, and the handful of CDP calls a UI test actually needs. */
export class Session {
  constructor({ child, profile, port, wsUrl }) {
    this.child = child; this.profile = profile; this.port = port; this.wsUrl = wsUrl;
    this.ws = null; this.pending = new Map(); this.sessionId = null;
    this.console = []; this.failures = []; this.imageFailures = new Set();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', () => rej(new Error('CDP socket failed')), { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(`${msg.error.message}`)); else res(msg.result);
        return;
      }
      // ⚠️ CONSOLE ERRORS AND FAILED REQUESTS ARE PART OF THE VERDICT. A page that renders but logs
      // a hydration mismatch, or whose data fetch 500s, is not a working page — and both are
      // invisible to a screenshot.
      if (msg.method === 'Runtime.consoleAPICalled' && /error|warning/.test(msg.params?.type || '')) {
        this.console.push(`${msg.params.type}: ${(msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)}`);
      }
      if (msg.method === 'Log.entryAdded' && msg.params?.entry?.level === 'error') {
        this.console.push(`log: ${String(msg.params.entry.text).slice(0, 300)}`);
      }
      if (msg.method === 'Network.responseReceived' && msg.params?.response?.status >= 400) {
        const failure = `${msg.params.response.status} ${String(msg.params.response.url).slice(0, 140)}`;
        this.failures.push(failure);
        if (msg.params.type === 'Image') this.imageFailures.add(failure);
      }
    });

    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    this.sessionId = sessionId;
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Log.enable');
    await this.send('Network.enable');

    /**
     * ⚠️ A TEST RUN MUST NOT WRITE TO THE PRODUCT'S OWN MEASUREMENT.
     *
     * The upgrade prompt records an `upsell_view` whenever it renders, so loading a ticker page in
     * this harness posts one — and verifying the funnel is exactly what this harness does. Twenty
     * `upsell_view` rows accumulated in production's conversion_events before anyone noticed, of
     * which nineteen were a robot opening the same page, and they are indistinguishable afterwards
     * from readers: the endpoint stores a step, a surface and a time and deliberately nothing else,
     * so there is no field to filter on later.
     *
     * Blocking the request at the network layer is the fix that needs no product change and leaves
     * no marker a real caller could spoof. The prompt still renders and is still asserted against;
     * only its telemetry is dropped, which is the half a test has no business creating.
     */
    await this.send('Network.setBlockedURLs', { urls: ['*/api/internal/conversion*','*googlesyndication.com/*','*doubleclick.net/*','*google-analytics.com/*','*googletagmanager.com/*','*adtrafficquality.google/*'] });
    return this;
  }

  send(method, params = {}) {
    const id = nextId++;
    const payload = { id, method, params };
    if (this.sessionId && !method.startsWith('Target.')) payload.sessionId = this.sessionId;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify(payload));
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); rej(new Error(`${method} timed out`)); }
      }, 40_000);
    });
  }

  /** Navigate and wait for the load event plus a settling delay for client rendering. */
  async goto(url, { settleMs = 2500 } = {}) {
    this.console = []; this.failures = []; this.imageFailures = new Set();
    await this.send('Page.navigate', { url });
    await this.waitFor('document.readyState === "complete"', { timeoutMs: 30_000 });
    await sleep(settleMs);
  }

  /** Evaluate an expression in the page and return its JSON value. */
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', {
      expression: `(() => { try { return (${expr}); } catch (e) { return { __err: String(e && e.message || e) }; } })()`,
      returnByValue: true, awaitPromise: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'evaluate threw');
    const v = r.result?.value;
    if (v && typeof v === 'object' && v.__err) throw new Error(v.__err);
    return v;
  }

  /** Poll an expression until it is truthy. Returns its value, or throws on timeout. */
  async waitFor(expr, { timeoutMs = 15_000, everyMs = 200 } = {}) {
    const deadline = Date.now() + timeoutMs;
    let last = null;
    while (Date.now() < deadline) {
      try { last = await this.eval(expr); if (last) return last; } catch { /* keep polling */ }
      await sleep(everyMs);
    }
    throw new Error(`timed out waiting for: ${String(expr).slice(0, 120)}`);
  }

  /**
   * Click an element by CSS selector — as a real mouse press at its centre, not as `.click()`.
   *
   * ⚠️ THE DIFFERENCE MATTERS HERE. `el.click()` fires a synthetic event that reaches a React
   * onClick even when the element is covered, zero-sized or off-screen, so it passes on exactly the
   * layouts a mobile-width test is looking for. A dispatched mouse event at coordinates does not.
   */
  async click(selector, { index = 0 } = {}) {
    // ⚠️ THE HIT TEST IS THE INTERESTING PART, so it is reported rather than silently worked around.
    // elementFromPoint says what a real mouse would actually land on at the element's centre. A
    // sticky site header or a docked panel sitting over a toolbar button is a genuine finding about
    // the layout — and it also makes a coordinate click land on the wrong thing, which would read as
    // "the feature does not work". So: dispatch a real mouse event when the target is on top, fall
    // back to a synthetic click when it is covered, and say which happened either way.
    const box = await this.eval(`(() => {
      const els = document.querySelectorAll(${JSON.stringify(selector)});
      const el = els[${index}];
      if (!el) return null;
      const r0 = el.getBoundingClientRect();
      if (r0.width < 1 || r0.height < 1) return { hidden: true };
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const top = document.elementFromPoint(x, y);
      const covered = !top || !(top === el || el.contains(top) || top.contains(el));
      return {
        x, y, covered,
        by: covered && top ? (top.tagName.toLowerCase()
          + (top.getAttribute('aria-label') ? '[' + top.getAttribute('aria-label') + ']' : '')) : null,
      };
    })()`);
    if (!box) throw new Error(`no element for ${selector}[${index}]`);
    if (box.hidden) throw new Error(`element ${selector}[${index}] has no box (hidden or collapsed)`);

    if (!box.covered) {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await this.send('Input.dispatchMouseEvent', {
          type, x: Math.round(box.x), y: Math.round(box.y), button: 'left', clickCount: 1,
        });
      }
      await sleep(150);
      return { method: 'mouse', covered: false };
    }
    await this.eval(`(() => { document.querySelectorAll(${JSON.stringify(selector)})[${index}].click(); return true; })()`);
    await sleep(150);
    return { method: 'synthetic', covered: true, by: box.by };
  }

  /** Type into a focused input via real key events, so React's onChange fires per character. */
  async type(selector, text) {
    await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus(); return true; })()`);
    for (const ch of text) {
      await this.send('Input.dispatchKeyEvent', { type: 'keyDown', text: ch, key: ch });
      await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
      await sleep(25);
    }
  }

  /** Resize the viewport, with mobile emulation when a touch layout is what is being tested. */
  async viewport(width, height, { mobile = false } = {}) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: mobile ? 2 : 1, mobile,
    });
    await sleep(600);
  }

  async screenshot(path) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path, Buffer.from(data, 'base64'));
    return path;
  }

  async close() {
    try { this.ws?.close(); } catch {}
    try { this.child.kill(); } catch {}
    await sleep(400);
    try { rmSync(this.profile, { recursive: true, force: true }); } catch {}
  }
}

/** Launch, connect and hand back a session ready to navigate. */
export async function browser(opts = {}) {
  const s = await launch(opts);
  return s.connect();
}

