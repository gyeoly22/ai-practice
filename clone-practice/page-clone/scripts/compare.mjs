#!/usr/bin/env node
// compare.mjs — capture.mjs 결과 두 벌(원본/복제본)을 나란히 놓고 차이를 표시한 compare.html을 만든다.
//
// 사용법:
//   node compare.mjs --config config.json --original out/original --replica out/replica --out out/compare.html
//
// 차이 판정 (허용 오차 config.tolerance, 기본 2px):
//   kind "position" → x·y 가 다르면 "위치" 차이 (예: 제목 위치)
//   kind "size"     → w·h 가 다르면 "크기" 차이 (예: 제품 이미지 크기). x·y 차이도 함께 적는다.
//   config.gaps     → 두 요소 사이 간격 또는 페이지 가장자리까지 거리가 다르면 "여백" 차이

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, v, i, a) => (v.startsWith('--') ? [...acc, [v.slice(2), a[i + 1]]] : acc), [])
);
for (const k of ['config', 'original', 'replica', 'out']) if (!args[k]) { console.error(`--${k} 가 필요합니다`); process.exit(2); }

const config = JSON.parse(readFileSync(resolve(args.config), 'utf8'));
const O = JSON.parse(readFileSync(resolve(args.original) + '.json', 'utf8'));
const R = JSON.parse(readFileSync(resolve(args.replica) + '.json', 'utf8'));
const outPath = resolve(args.out);
const rel = (p) => relative(dirname(outPath), resolve(p) + '.png');
const W = config.width, H = config.height, TOL = config.tolerance ?? 2;

const CATEGORY = { position: '위치', size: '크기', gap: '여백' };
const diffs = []; const rows = [];

for (const c of config.checks) {
  const o = O.elements[c.key], r = R.elements[c.key];
  if (!o || !r) { rows.push({ cat: CATEGORY[c.kind], label: c.label, note: !o ? '원본에서 요소를 못 찾음' : '복제본에 data-clone="' + c.key + '" 없음', bad: true }); continue; }
  const d = { x: r.x - o.x, y: r.y - o.y, w: r.w - o.w, h: r.h - o.h };
  const posBad = Math.abs(d.x) > TOL || Math.abs(d.y) > TOL;
  const sizeBad = Math.abs(d.w) > TOL || Math.abs(d.h) > TOL;
  const bad = c.kind === 'size' ? sizeBad || posBad : posBad;
  const parts = [];
  if (Math.abs(d.x) > TOL) parts.push(`가로 ${sign(d.x)}px`);
  if (Math.abs(d.y) > TOL) parts.push(`세로 ${sign(d.y)}px`);
  if (c.kind === 'size' && Math.abs(d.w) > TOL) parts.push(`폭 ${sign(d.w)}px`);
  if (c.kind === 'size' && Math.abs(d.h) > TOL) parts.push(`높이 ${sign(d.h)}px`);
  const fontNote = c.kind === 'position' && o.text && o.fontSize !== r.fontSize ? ` · 글자 ${o.fontSize}→${r.fontSize}` : '';
  const row = { cat: CATEGORY[c.kind], label: c.label, o: box(o), r: box(r), note: (bad ? parts.join(', ') : '일치') + fontNote, bad };
  rows.push(row);
  if (bad) diffs.push({ n: diffs.length + 1, kind: c.kind, label: c.label, o, r, text: parts.join(', ') });
}

for (const g of config.gaps ?? []) {
  const ov = gapValue(g, O.elements), rv = gapValue(g, R.elements);
  if (ov == null || rv == null) { rows.push({ cat: '여백', label: g.label, note: '요소를 못 찾아 계산 불가', bad: true }); continue; }
  const d = rv - ov; const bad = Math.abs(d) > TOL;
  rows.push({ cat: '여백', label: g.label, o: ov + 'px', r: rv + 'px', note: bad ? `${sign(d)}px` : '일치', bad });
  if (bad) diffs.push({ n: diffs.length + 1, kind: 'gap', label: g.label, line: { o: gapLine(g, O.elements), r: gapLine(g, R.elements) }, text: `${ov}px → ${rv}px (${sign(d)}px)` });
}

function sign(v) { return (v > 0 ? '+' : '') + v; }
function box(e) { return `${e.x}, ${e.y} · ${e.w}×${e.h}`; }
function edge(e, side) { return { left: e.x, right: e.x + e.w, top: e.y, bottom: e.y + e.h }[side]; }
// gap 정의: {from, to, axis:'x'|'y'} → to의 시작 − from의 끝 / {key, edge:'left'|'right'|'top'} → 페이지 가장자리까지 거리
function gapValue(g, els) {
  if (g.edge) { const e = els[g.key]; if (!e) return null; return g.edge === 'left' ? e.x : g.edge === 'right' ? W - (e.x + e.w) : e.y; }
  const a = els[g.from], b = els[g.to]; if (!a || !b) return null;
  return g.axis === 'x' ? b.x - (a.x + a.w) : b.y - (a.y + a.h);
}
function gapLine(g, els) {
  if (g.edge) { const e = els[g.key]; const my = e.y + Math.min(e.h / 2, 40), mx = e.x + Math.min(e.w / 2, 60);
    return g.edge === 'left' ? { x1: 0, y1: my, x2: e.x, y2: my } : g.edge === 'right' ? { x1: e.x + e.w, y1: my, x2: W, y2: my } : { x1: mx, y1: 0, x2: mx, y2: e.y }; }
  const a = els[g.from], b = els[g.to];
  if (g.axis === 'x') { const y = Math.max(a.y, b.y) + 20; return { x1: a.x + a.w, y1: y, x2: b.x, y2: y }; }
  const x = Math.max(a.x, b.x) + 20; return { x1: x, y1: a.y + a.h, x2: x, y2: b.y };
}

const pct = (v, total) => (v / total * 100).toFixed(3) + '%';
// 번호 배지가 서로 겹치지 않게 자리를 잡는다 (페이지 px 기준, 패널이 작게 그려져도 읽히도록 간격을 넉넉히)
const placed = [];
const BADGE = Math.round(W / 36);
function badgeSpot(x, y) {
  let bx = x, by = y;
  while (placed.some((p) => Math.abs(p.x - bx) < BADGE * 1.2 && Math.abs(p.y - by) < BADGE * 1.2)) bx -= BADGE * 1.3;
  placed.push({ x: bx, y: by }); return { bx, by };
}
const badges = {};
for (const d of diffs) {
  const e = d.kind === 'gap' ? null : d.r;
  const at = e ? { x: e.x, y: e.y } : { x: Math.min(d.line.r.x1, d.line.r.x2), y: (d.line.r.y1 + d.line.r.y2) / 2 };
  badges[d.n] = badgeSpot(at.x, at.y);
}
const badgeDiv = (n, cls) => { const b = badges[n]; return `<b class="badge ${cls}" style="left:${pct(b.bx, W)};top:${pct(b.by, H)}">${n}</b>`; };
const boxDiv = (e, cls) => `<div class="mk ${cls}" style="left:${pct(e.x, W)};top:${pct(e.y, H)};width:${pct(e.w, W)};height:${pct(e.h, H)}"></div>`;
const lineSvg = (l, cls, n) => l ? `<line class="${cls}" stroke-width="${Math.max(3, Math.round(W / 360))}" x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}"/><circle class="${cls}" cx="${l.x1}" cy="${l.y1}" r="${Math.round(W / 300)}"/><circle class="${cls}" cx="${l.x2}" cy="${l.y2}" r="${Math.round(W / 300)}"/>` : '';

function panel(side) {
  const isO = side === 'o';
  const marks = diffs.map((d) => {
    if (d.kind === 'gap') return badgeDiv(d.n, 'g');
    if (isO) return boxDiv(d.o, 'orig') + badgeDiv(d.n, 'o');
    return boxDiv(d.o, 'ghost') + boxDiv(d.r, 'bad') + badgeDiv(d.n, 'r');
  }).join('');
  const lines = diffs.filter((d) => d.kind === 'gap').map((d) => lineSvg(d.line[side], 'gap', d.n)).join('');
  return `<div class="stage"><img src="${isO ? rel(args.original) : rel(args.replica)}" alt="">${marks}
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${lines}</svg></div>`;
}

const counts = Object.fromEntries(['위치', '크기', '여백'].map((c) => [c, rows.filter((r) => r.cat === c && r.bad).length]));
const html = `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><title>${config.name} · 원본 vs 복제본</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root { --o:#2563eb; --r:#dc2626; --g:#ea580c; --ink:#111; --mute:#666; --line:#e5e5e5; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 -apple-system, "Apple SD Gothic Neo", sans-serif; color: var(--ink); background: #f4f4f2; }
  header { padding: 20px 24px 12px; }
  h1 { margin: 0 0 4px; font-size: 18px; }
  .meta { color: var(--mute); font-size: 13px; }
  .chips { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
  .chip { background: #fff; border: 1px solid var(--line); border-radius: 999px; padding: 3px 12px; font-size: 13px; }
  .chip.bad { border-color: var(--r); color: var(--r); }
  .legend { display: flex; gap: 16px; font-size: 12px; color: var(--mute); margin-top: 8px; flex-wrap: wrap; }
  .legend i { display: inline-block; width: 14px; height: 10px; margin-right: 4px; vertical-align: -1px; }
  .tabs { display: flex; gap: 4px; padding: 0 24px; }
  .tabs button { border: 1px solid var(--line); background: #fff; padding: 6px 14px; cursor: pointer; font: inherit; }
  .tabs button[aria-selected=true] { background: var(--ink); color: #fff; border-color: var(--ink); }
  .view { display: none; padding: 12px 24px 24px; } .view.on { display: block; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .pair.zoom { grid-template-columns: 1fr; }
  .col h2 { font-size: 13px; margin: 0 0 6px; font-weight: 600; }
  .stage { position: relative; background: #fff; box-shadow: 0 0 0 1px var(--line); }
  .stage img { display: block; width: 100%; height: auto; }
  .stage svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
  .mk { position: absolute; pointer-events: none; }
  .badge { position: absolute; z-index: 2; transform: translate(-50%, -50%); width: 22px; height: 22px; border-radius: 50%; color: #fff; font-size: 12px; display: grid; place-items: center; box-shadow: 0 0 0 2px #fff; }
  .badge.o { background: var(--o); } .badge.r { background: var(--r); } .badge.g { background: var(--g); }
  .mk.orig { outline: 2px solid var(--o); }
  .mk.bad { outline: 2px solid var(--r); background: rgba(220,38,38,.06); }
  .mk.ghost { outline: 2px dashed var(--o); }
  line.gap { stroke: var(--g); } circle.gap { fill: var(--g); }
  .onion { position: relative; max-width: ${W}px; } .onion img { display: block; width: 100%; }
  .onion img + img { position: absolute; inset: 0; }
  .ctl { display: flex; gap: 16px; align-items: center; margin-bottom: 8px; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; background: #fff; margin-top: 16px; font-size: 13px; }
  th, td { border-bottom: 1px solid var(--line); padding: 7px 10px; text-align: left; vertical-align: top; }
  th { background: #fafafa; font-weight: 600; }
  tr.bad td:last-child { color: var(--r); font-weight: 600; }
  td.n { width: 32px; text-align: center; }
</style></head><body>
<header>
  <h1>${config.name} — 원본 vs 복제본 (첫 구간 ${W}×${H}px)</h1>
  <div class="meta">원본: ${O.url}<br>허용 오차 ±${TOL}px · 원본 viewport ${O.viewport}px / 복제본 viewport ${R.viewport}px</div>
  <div class="chips">${Object.entries(counts).map(([k, v]) => `<span class="chip ${v ? 'bad' : ''}">${k} 차이 ${v}곳</span>`).join('')}</div>
  <div class="legend"><span><i style="outline:2px solid var(--o)"></i>원본 위치</span><span><i style="outline:2px dashed var(--o)"></i>복제본 위 원본 자리</span><span><i style="outline:2px solid var(--r)"></i>복제본에서 어긋난 요소</span><span><i style="background:var(--g)"></i>달라진 여백</span></div>
</header>
<div class="tabs" role="tablist">
  <button role="tab" aria-selected="true" data-v="side">나란히 보기</button>
  <button role="tab" aria-selected="false" data-v="onion">겹쳐 보기</button>
</div>
<section class="view on" id="side">
  <div class="ctl"><label><input id="zm" type="checkbox"> 크게 보기(위아래로 배치)</label></div>
  <div class="pair" id="pair">
    <div class="col"><h2>원본</h2>${panel('o')}</div>
    <div class="col"><h2>복제본</h2>${panel('r')}</div>
  </div>
  <table><thead><tr><th>#</th><th>구분</th><th>항목</th><th>원본 (x, y · 폭×높이)</th><th>복제본</th><th>차이</th></tr></thead><tbody>
  ${rows.map((r) => { const d = diffs.find((x) => x.label === r.label); return `<tr class="${r.bad ? 'bad' : ''}"><td class="n">${d ? d.n : ''}</td><td>${r.cat}</td><td>${r.label}</td><td>${r.o ?? '-'}</td><td>${r.r ?? '-'}</td><td>${r.note}</td></tr>`; }).join('')}
  </tbody></table>
</section>
<section class="view" id="onion">
  <div class="ctl"><label>복제본 불투명도 <input id="op" type="range" min="0" max="100" value="50"></label>
    <label><input id="df" type="checkbox"> 차이만 보기(difference)</label></div>
  <div class="onion"><img src="${rel(args.original)}" alt="원본"><img id="top" src="${rel(args.replica)}" alt="복제본" style="opacity:.5"></div>
</section>
<script>
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', x === b));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === b.dataset.v));
  });
  const layer = document.getElementById('top'), op = document.getElementById('op'), df = document.getElementById('df');
  document.getElementById('zm').onchange = (e) => document.getElementById('pair').classList.toggle('zoom', e.target.checked);
  op.oninput = () => layer.style.opacity = op.value / 100;
  df.onchange = () => { layer.style.mixBlendMode = df.checked ? 'difference' : 'normal'; if (df.checked) { op.value = 100; layer.style.opacity = 1; } };
</script>
</body></html>`;

writeFileSync(outPath, html);
console.log(`saved ${args.out}\n` + Object.entries(counts).map(([k, v]) => `${k} 차이 ${v}곳`).join(' · '));
for (const d of diffs) console.log(`  ${d.n}. [${CATEGORY[d.kind]}] ${d.label}: ${d.text}`);
