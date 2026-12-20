#!/usr/bin/env node
// structure.mjs — "내 제품으로 바꾼 페이지"가 원본의 뼈대를 지켰는지 비율로 검사한다.
// 픽셀이 같을 필요는 없고(문구·사진이 바뀌었으니), 아래 세 가지만 지키면 된다.
//   1) 제목과 제품의 상대 위치 : 기준 요소(anchor, 보통 제품 이미지) 박스에 대한 각 요소 좌상단의 상대 좌표
//   2) 화면 비율             : 지정한 요소의 가로:세로 비, 페이지 폭 대비 폭 비율
//   3) 읽는 순서             : 요소를 위→아래, 같은 줄이면 왼→오른쪽으로 정렬한 순서
//
// 사용법:
//   node structure.mjs --config config.json --original out/original --adapted out/adapted --out out/structure.html
//
// config.structure 예:
//   { "anchor": "product", "tolerance": 0.02,
//     "relative": [{ "key": "title", "label": "제목" }],
//     "ratios":   [{ "key": "product", "label": "제품 이미지" }],
//     "order":    ["product", "title", "price", "buyButton"] }

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, v, i, a) => (v.startsWith('--') ? [...acc, [v.slice(2), a[i + 1]]] : acc), [])
);
for (const k of ['config', 'original', 'adapted', 'out']) if (!args[k]) { console.error(`--${k} 가 필요합니다`); process.exit(2); }

const config = JSON.parse(readFileSync(resolve(args.config), 'utf8'));
const S = config.structure;
if (!S) { console.error('config.structure 가 없습니다'); process.exit(2); }
const O = JSON.parse(readFileSync(resolve(args.original) + '.json', 'utf8'));
const A = JSON.parse(readFileSync(resolve(args.adapted) + '.json', 'utf8'));
const outPath = resolve(args.out);
const rel = (p) => relative(dirname(outPath), resolve(p) + '.png');
const W = config.width, H = config.height, TOL = S.tolerance ?? 0.02;
const pctf = (v) => (v * 100).toFixed(1) + '%';
const rows = [];

// 1) 상대 위치
const ao = O.elements[S.anchor], aa = A.elements[S.anchor];
for (const r of S.relative ?? []) {
  const o = O.elements[r.key], a = A.elements[r.key];
  if (!o || !a || !ao || !aa) { rows.push({ cat: '상대 위치', label: r.label, o: '-', a: '-', note: '요소를 못 찾음', bad: true }); continue; }
  const ro = { x: (o.x - ao.x) / ao.w, y: (o.y - ao.y) / ao.h }, ra = { x: (a.x - aa.x) / aa.w, y: (a.y - aa.y) / aa.h };
  const dx = ra.x - ro.x, dy = ra.y - ro.y; const bad = Math.abs(dx) > TOL || Math.abs(dy) > TOL;
  rows.push({ cat: '상대 위치', label: `${r.label} (제품 기준)`, o: `${pctf(ro.x)}, ${pctf(ro.y)}`, a: `${pctf(ra.x)}, ${pctf(ra.y)}`,
    note: bad ? `가로 ${(dx * 100).toFixed(1)}%p, 세로 ${(dy * 100).toFixed(1)}%p` : '유지', bad });
}

// 2) 비율
const section = (E) => `${E.width}:${E.height}`;
rows.push({ cat: '화면 비율', label: '첫 구간(캡처 영역)', o: section(O), a: section(A), note: O.width === A.width && O.height === A.height ? '유지' : '다름', bad: !(O.width === A.width && O.height === A.height) });
for (const r of S.ratios ?? []) {
  const o = O.elements[r.key], a = A.elements[r.key];
  if (!o || !a) { rows.push({ cat: '화면 비율', label: r.label, o: '-', a: '-', note: '요소를 못 찾음', bad: true }); continue; }
  const ar = (e) => e.w / e.h; const d = ar(a) / ar(o) - 1;
  const wr = (e) => e.w / W; const dw = wr(a) - wr(o);
  const bad = Math.abs(d) > TOL || Math.abs(dw) > TOL;
  rows.push({ cat: '화면 비율', label: `${r.label} 가로:세로 · 폭 비중`, o: `${ar(o).toFixed(3)} · ${pctf(wr(o))}`, a: `${ar(a).toFixed(3)} · ${pctf(wr(a))}`,
    note: bad ? `비율 ${(d * 100).toFixed(1)}%, 폭 ${(dw * 100).toFixed(1)}%p` : '유지', bad });
}

// 3) 읽는 순서 — y 차이가 rowTol 이내면 같은 줄로 보고 x 순
const rowTol = S.rowTolerance ?? 12;
const readingOrder = (els) => (S.order ?? []).filter((k) => els[k]).sort((p, q) => {
  const a = els[p], b = els[q]; return Math.abs(a.y - b.y) <= rowTol ? a.x - b.x : a.y - b.y; });
const oo = readingOrder(O.elements), oa = readingOrder(A.elements);
const label = (k) => (config.checks?.find((c) => c.key === k)?.label) || k;
const sameOrder = oo.join() === oa.join();
rows.push({ cat: '읽는 순서', label: (S.order ?? []).length + '개 요소', o: oo.map(label).join(' → '), a: oa.map(label).join(' → '), note: sameOrder ? '유지' : '순서 바뀜', bad: !sameOrder });

const marks = (E, order) => order.map((k, i) => { const e = E.elements[k];
  return `<div class="mk" style="left:${e.x / W * 100}%;top:${e.y / H * 100}%;width:${e.w / W * 100}%;height:${e.h / H * 100}%"></div><b class="badge" style="left:${e.x / W * 100}%;top:${e.y / H * 100}%">${i + 1}</b>`; }).join('');
const bad = rows.filter((r) => r.bad).length;

writeFileSync(outPath, `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${config.name} · 구조 유지 검사</title>
<style>
  * { box-sizing: border-box; } body { margin: 0; font: 14px/1.5 -apple-system, "Apple SD Gothic Neo", sans-serif; background: #f4f4f2; color: #111; }
  header { padding: 20px 24px 8px; } h1 { font-size: 18px; margin: 0 0 6px; } .meta { color: #666; font-size: 13px; }
  .chip { display: inline-block; margin-top: 8px; padding: 3px 12px; border-radius: 999px; background: #fff; border: 1px solid ${bad ? '#dc2626' : '#16a34a'}; color: ${bad ? '#dc2626' : '#16a34a'}; }
  main { padding: 12px 24px 24px; } .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  h2 { font-size: 13px; margin: 0 0 6px; } .stage { position: relative; background: #fff; box-shadow: 0 0 0 1px #e5e5e5; } .stage img { display: block; width: 100%; }
  .mk { position: absolute; outline: 2px solid #7c3aed; } .badge { position: absolute; transform: translate(-50%, -50%); width: 22px; height: 22px; border-radius: 50%; background: #7c3aed; color: #fff; font-size: 12px; display: grid; place-items: center; box-shadow: 0 0 0 2px #fff; }
  table { width: 100%; border-collapse: collapse; background: #fff; margin-top: 16px; font-size: 13px; } th, td { border-bottom: 1px solid #e5e5e5; padding: 7px 10px; text-align: left; vertical-align: top; } th { background: #fafafa; } th, td:first-child, td:nth-child(2), td:last-child { white-space: nowrap; }
  tr.bad td:last-child { color: #dc2626; font-weight: 600; } tr:not(.bad) td:last-child { color: #16a34a; }
</style></head><body>
<header><h1>${config.name} — 원본 뼈대 유지 검사</h1>
<div class="meta">픽셀이 아니라 비율로 봅니다 · 허용 오차 ±${(TOL * 100).toFixed(0)}% · 보라색 번호 = 읽는 순서</div>
<span class="chip">${bad ? `유지 안 된 항목 ${bad}개` : '제목·제품 상대 위치, 화면 비율, 읽는 순서 모두 유지'}</span></header>
<main><div class="pair">
  <div><h2>원본(복제 기준)</h2><div class="stage"><img src="${rel(args.original)}" alt="">${marks(O, oo)}</div></div>
  <div><h2>내 제품 버전</h2><div class="stage"><img src="${rel(args.adapted)}" alt="">${marks(A, oa)}</div></div>
</div>
<table><thead><tr><th>구분</th><th>항목</th><th>원본</th><th>내 제품 버전</th><th>판정</th></tr></thead><tbody>
${rows.map((r) => `<tr class="${r.bad ? 'bad' : ''}"><td>${r.cat}</td><td>${r.label}</td><td>${r.o}</td><td>${r.a}</td><td>${r.note}</td></tr>`).join('')}
</tbody></table></main></body></html>`);

console.log(`saved ${args.out}\n` + (bad ? `유지 안 된 항목 ${bad}개` : '구조 유지: 상대 위치·비율·읽는 순서 모두 통과'));
for (const r of rows.filter((x) => x.bad)) console.log(`  - [${r.cat}] ${r.label}: ${r.note}`);
