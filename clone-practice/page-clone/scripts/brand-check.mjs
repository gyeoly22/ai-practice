#!/usr/bin/env node
// brand-check.mjs — 내 제품 버전 페이지에 원본 브랜드의 흔적(로고·브랜드명·광고 문구·이미지)이 남았는지 검사한다.
//
// 사용법:
//   node brand-check.mjs --config config.json --original out/original --page adapted.html [--out out/brand-check.md]
//
// 검사 대상: 페이지 html 원문 전체(본문, alt, title, meta, 주석, CSS, 스크립트 포함)
//   1) 브랜드 이름  : config.brand.terms + 원본 URL 도메인 이름 (대소문자·공백·& 표기 무시)
//   2) 원본 이미지  : 원본 페이지 이미지 주소/파일명 (capture.mjs 가 original.json.assets 에 저장)
//   3) 원본 문구    : 원본 화면의 문구 줄(original.json.textLines)이 그대로 들어 있으면 실패.
//                     12자 이상 이어서 같으면 "부분 일치"로 표시.
//                     장바구니·구매하기 같은 일반 UI 단어는 config.brand.allowText 로 제외한다.
// 하나라도 실패하면 종료 코드 1.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, basename } from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, v, i, a) => (v.startsWith('--') ? [...acc, [v.slice(2), a[i + 1]]] : acc), [])
);
for (const k of ['config', 'original', 'page']) if (!args[k]) { console.error(`--${k} 가 필요합니다`); process.exit(2); }

const config = JSON.parse(readFileSync(resolve(args.config), 'utf8'));
const O = JSON.parse(readFileSync(resolve(args.original) + '.json', 'utf8'));
if (!O.textLines) { console.error('original.json 에 textLines 가 없습니다. 최신 capture.mjs 로 원본을 다시 캡처하세요.'); process.exit(2); }
const html = readFileSync(resolve(args.page), 'utf8');
const brand = config.brand ?? {};

const norm = (s) => s.toLowerCase().replace(/&amp;/g, '&').replace(/[\s&·.\-_]+/g, '');
const lines = html.split('\n');
const where = (needle, normalize = false) => {
  const hits = [];
  lines.forEach((l, i) => { if ((normalize ? norm(l) : l).includes(needle)) hits.push(i + 1); });
  return hits;
};
const findings = [];

// 1) 브랜드 이름
const host = new URL(config.url).hostname.replace(/^www\./, '').split('.')[0];
const terms = [...new Set([...(brand.terms ?? []), host])];
for (const t of terms) {
  const hits = where(norm(t), true);
  if (hits.length) findings.push({ type: '브랜드 이름', item: t, lines: hits, level: '실패' });
}

// 2) 원본 이미지
for (const src of O.assets ?? []) {
  let file; try { file = basename(new URL(src).pathname); } catch { continue; }
  if (!file || file.length < 6) continue;
  const hits = [...new Set([...where(src), ...where(file)])];
  if (hits.length) findings.push({ type: '원본 이미지', item: file, lines: hits, level: '실패' });
}

// 3) 원본 문구
const allow = new Set((brand.allowText ?? []).map(norm));
const MIN = brand.minTextLength ?? 6, SHINGLE = brand.shingle ?? 12;
const text = html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&');
const ntext = norm(text);
for (const line of O.textLines) {
  const n = norm(line);
  if (n.length < MIN || allow.has(n)) continue;
  if (ntext.includes(n)) { findings.push({ type: '원본 문구', item: line, lines: where(n, true), level: '실패' }); continue; }
  for (let i = 0; i + SHINGLE <= n.length; i++) {
    const part = n.slice(i, i + SHINGLE);
    if (ntext.includes(part)) { findings.push({ type: '원본 문구', item: `${line}  (부분: "${part}")`, lines: where(part, true), level: '확인 필요' }); break; }
  }
}

const fails = findings.filter((f) => f.level === '실패').length, warns = findings.length - fails;
const report = [`# 브랜드 흔적 검사 — ${basename(args.page)}`, '',
  `- 원본: ${config.url}`,
  `- 검사한 브랜드 이름: ${terms.join(', ')}`,
  `- 비교한 원본 문구 ${O.textLines.length}줄 · 원본 이미지 ${O.assets?.length ?? 0}개`,
  `- 결과: **${fails ? `실패 ${fails}건` : '통과'}**${warns ? ` · 확인 필요 ${warns}건` : ''}`, '',
  ...(findings.length ? ['| 종류 | 항목 | 줄 | 판정 |', '|---|---|---|---|', ...findings.map((f) => `| ${f.type} | ${f.item.replace(/\|/g, '/')} | ${f.lines.slice(0, 6).join(', ')} | ${f.level} |`)]
    : ['남은 흔적 없음: 브랜드 이름, 원본 이미지, 원본 광고 문구가 페이지에 없습니다.'])].join('\n');
if (args.out) writeFileSync(resolve(args.out), report + '\n');
console.log(report);
process.exit(fails ? 1 : 0);
