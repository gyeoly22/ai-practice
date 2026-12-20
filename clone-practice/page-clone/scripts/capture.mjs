#!/usr/bin/env node
// capture.mjs — 한 페이지를 정해진 폭으로 열어 첫 구간 스크린샷과 요소 치수를 함께 뽑는다.
// 외부 패키지 없이 Node 22+ 내장 WebSocket과 로컬 Chrome(DevTools Protocol)만 쓴다.
//
// 사용법:
//   node capture.mjs --config config.json --target original --out out/original
//   node capture.mjs --config config.json --target replica  --out out/replica
//
// target=original: config.url 을 열고 config.elements 의 CSS 선택자로 요소를 찾는다.
// target=replica : config.replica(로컬 html 경로, config 기준 상대경로)를 열고
//                  [data-clone="키"] 속성으로 같은 키의 요소를 찾는다.
// 결과: <out>.png (폭 config.width × 높이 config.height), <out>.json (요소별 박스·스타일)

import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, v, i, a) => (v.startsWith('--') ? [...acc, [v.slice(2), a[i + 1]]] : acc), [])
);
if (!args.config || !args.target || !args.out) {
  console.error('usage: node capture.mjs --config config.json --target original|replica --out path/prefix');
  process.exit(2);
}
const configPath = resolve(args.config);
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const W = config.width, H = config.height;
const isReplica = args.target === 'replica';
// --page 로 다른 로컬 html(예: 내 제품으로 바꾼 adapted.html)을 지정할 수 있다. 요소는 replica와 같이 data-clone 으로 찾는다.
const url = isReplica
  ? pathToFileURL(args.page ? resolve(args.page) : resolve(dirname(configPath), config.replica)).href
  : config.url;
const waitMs = Number(args.wait ?? config.waitMs ?? 4000);

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean);
const { existsSync } = await import('node:fs');
const chromePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!chromePath) { console.error('Chrome을 찾지 못했습니다. CHROME_PATH 환경변수로 경로를 지정하세요.'); process.exit(1); }

const profile = mkdtempSync(join(tmpdir(), 'page-clone-'));
const chrome = spawn(chromePath, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-device-scale-factor=1',
  `--window-size=${W},${H}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

const wsUrl = await new Promise((res, rej) => {
  let buf = '';
  const t = setTimeout(() => rej(new Error('Chrome DevTools 시작 시간 초과')), 15000);
  chrome.stderr.on('data', (d) => {
    buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) { clearTimeout(t); res(m[1]); }
  });
});

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let nextId = 1; const pending = new Map(); const listeners = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id); pending.delete(msg.id);
    msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
  } else if (msg.method) listeners.forEach((fn) => fn(msg));
});
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = nextId++; pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});
const once = (method) => new Promise((r) => { const fn = (m) => { if (m.method === method) { listeners.splice(listeners.indexOf(fn), 1); r(m); } }; listeners.push(fn); });

try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, s);
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }, s);
  const loaded = once('Page.loadEventFired');
  await send('Page.navigate', { url }, s);
  await Promise.race([loaded, new Promise((r) => setTimeout(r, 30000))]);
  await new Promise((r) => setTimeout(r, waitMs));

  // 채팅 버튼·쿠키 배너처럼 비교에 방해되는 떠 있는 요소 숨김 (원본에만 적용)
  const hide = (!isReplica && config.hide?.length) ? config.hide.join(',') : '';
  const measureExpr = `(() => {
    const hide = ${JSON.stringify(hide)};
    if (hide) { const st = document.createElement('style'); st.textContent = hide + '{visibility:hidden!important}'; document.head.appendChild(st); }
    window.scrollTo(0, 0);
    const keys = ${JSON.stringify(config.elements)};
    const replica = ${isReplica};
    const visible = (el) => { const r = el.getBoundingClientRect(); const c = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && c.display !== 'none' && c.visibility !== 'hidden' && r.right > 0 && r.left < innerWidth; };
    const out = {};
    for (const [key, sel] of Object.entries(keys)) {
      const list = [...document.querySelectorAll(replica ? '[data-clone="' + key + '"]' : sel)];
      const el = list.find(visible);
      if (!el) { out[key] = null; continue; }
      const r = el.getBoundingClientRect(); const c = getComputedStyle(el);
      out[key] = { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height),
        text: (el.innerText || '').trim().slice(0, 60), fontSize: c.fontSize, fontWeight: c.fontWeight, lineHeight: c.lineHeight,
        color: c.color, background: c.backgroundColor, fontFamily: c.fontFamily.split(',')[0].replace(/"/g, '') };
    }
    // 브랜드 흔적 검사(brand-check.mjs)용: 첫 구간에 보이는 문구 줄과 이미지·로고 주소
    const lines = [...new Set((document.body.innerText || '').split('\\n').map((s) => s.trim()).filter(Boolean))];
    const assets = [...new Set([...document.images].map((i) => i.currentSrc || i.src).filter((s) => s && !s.startsWith('data:')))];
    const title = document.title, metaDesc = document.querySelector('meta[name="description"]')?.content || '';
    return { url: location.href, title, metaDesc, viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth,
      elements: out, textLines: lines.slice(0, 400), assets: assets.slice(0, 200) };
  })()`;
  const { result } = await send('Runtime.evaluate', { expression: measureExpr, returnByValue: true, awaitPromise: true }, s);
  const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 }, captureBeyondViewport: true }, s);

  mkdirSync(dirname(resolve(args.out)), { recursive: true });
  writeFileSync(resolve(args.out) + '.png', Buffer.from(shot.data, 'base64'));
  writeFileSync(resolve(args.out) + '.json', JSON.stringify({ target: args.target, width: W, height: H, ...result.value }, null, 2));
  const missing = Object.entries(result.value.elements).filter(([, v]) => !v).map(([k]) => k);
  console.log(`saved ${args.out}.png / .json  (viewport ${result.value.viewport}px)` + (missing.length ? `\n찾지 못한 요소: ${missing.join(', ')}` : ''));
} finally {
  ws.close(); chrome.kill('SIGTERM');
  setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(0); }, 500);
}
