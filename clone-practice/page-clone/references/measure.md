# 원본 측정 가이드

브라우저 도구(내장 브라우저 등)에서 원본을 기준 폭으로 맞춘 뒤(`resize_window` 등) 아래 스니펫을 실행한다.

## 1. 첫 구간 요소 목록 (박스 + 글자 스타일)

`LIMIT_Y`를 첫 구간 높이로 바꿔 쓴다. 텍스트가 있는 요소, 이미지, 큰 컨테이너만 남긴다.

```js
const LIMIT_Y = 1200, W = innerWidth, out = [];
document.querySelectorAll('body *').forEach(el => {
  const r = el.getBoundingClientRect(), y = r.top + scrollY, c = getComputedStyle(el);
  if (y > LIMIT_Y || r.left > W || r.right < 0 || r.width < 20 || r.height < 8) return;
  if (c.display === 'none' || c.visibility === 'hidden' || c.opacity === '0') return;
  const txt = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').slice(0, 40);
  const cls = (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  if (el.tagName === 'IMG' || txt || (r.width > 200 && r.height > 30 && (el.id || el.className)))
    out.push([el.tagName, cls, Math.round(r.left), Math.round(y), Math.round(r.width), Math.round(r.height),
      txt || (el.tagName === 'IMG' ? el.src.slice(-30) : ''), c.fontSize, c.fontWeight, c.lineHeight, c.color].join('|'));
});
innerWidth + '\n' + out.join('\n');
```

## 2. 개별 스타일 확인

선, 배경, 둥근 모서리처럼 박스 목록에 안 나오는 것:

```js
const st = (s, props) => { const e = document.querySelector(s); if (!e) return s + ': none';
  const c = getComputedStyle(e), r = e.getBoundingClientRect();
  return s + ' [' + [r.left, r.top + scrollY, r.width, r.height].map(Math.round) + '] ' + props.map(p => p + '=' + c[p]).join('; '); };
[st('#header .inner', ['borderBottom', 'backgroundColor']),
 st('#buy-button', ['backgroundColor', 'borderRadius', 'padding'])].join('\n');
```

## 3. 좌표로 선택자 찾기

로고처럼 텍스트가 없는 요소는 화면 좌표로 찾는다:

```js
const path = e => { const p = []; while (e && e !== document.body) { p.unshift(e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : '')); e = e.parentElement; } return p.slice(-4).join(' > '); };
document.elementsFromPoint(700, 35).slice(0, 3).map(path).join('\n');
```

## 확인 항목 체크리스트

- [ ] 기준 폭에서 데스크톱/모바일 중 어느 레이아웃이 나오는가 (`.mobile-only`, `.desktop-only` 같은 클래스 확인)
- [ ] 헤더 높이, 하단선, 고정(fixed) 여부
- [ ] 본문 래퍼의 좌우 여백과 폭, 열 분할 비율
- [ ] 대표 이미지 박스 크기와 배경색, 슬라이더 페이지네이션 위치
- [ ] 제목·가격의 글자 크기/굵기/줄 높이와 서로 간 간격
- [ ] 버튼 높이·색, 말풍선/배지 같은 절대 위치 요소
- [ ] 아코디언·탭의 행 높이와 구분선
- [ ] 사용 폰트 (스타일시트 목록: `[...document.styleSheets].map(s => s.href).filter(Boolean)`)
- [ ] 떠 있는 요소(채팅·맨 위로·쿠키 배너) → config `hide`
