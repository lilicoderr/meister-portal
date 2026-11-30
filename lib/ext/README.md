# 기능(확장) 만드는 규칙

기능 하나는 파일 세 개다. **다른 파일은 고치지 않는다.**

- `lib/ext/<id>.js` — 서버: 데이터를 가져와 JSON 으로 준다
- `public/ext/<id>.js` — 화면: 탭 하나를 그린다
- `test/ext-<id>.test.js` — 네트워크 없이 도는 테스트

## 서버

```js
export default {
  id: 'example',                 // 파일 이름과 같게(영문 소문자·숫자·-)
  label: '예시',                  // 탭 이름
  hosts: ['www.example.go.kr'],  // 읽어도 되는 도메인(정확히). 여기 없는 곳은 못 읽는다
  routes: {
    // GET /api/ext/example/list?q=...  → query = { q: '...' }
    async list(query, ctx) { return { items: [] }; },
  },
};
```

- 웹 페이지는 **반드시 `ctx.fetchPage(url, {method, body, headers})`** 로 읽는다(`lib/polite.js`). robots.txt 를 지키고, 사이트마다 1.5초 간격이며, 쿠키를 보낼 수 없다.
  `error.blocked` 이면 그 사이트는 읽으면 안 되는 곳이다. **우회하지 않는다**(다른 User-Agent, 프록시, 캐시 사이트, 직접 fetch 금지). 다른 허용된 출처를 찾고, 없으면 없다고 보고한다.
- 로그인해야 보이는 내용, 캡차, 유료 내용은 가져오지 않는다.
- 공공데이터포털 API 는 `ctx.datago(url, params)` (응답 본문 문자열). 인증키를 직접 읽거나 출력하지 않는다. 활용신청은 하지 않는다.
- HTML → 글자는 `lib/polite.js` 의 `htmlToText` 를 쓴다. 해석은 순수 함수로 export 해서 테스트한다.
- 개인정보(이름·연락처·이메일)가 섞인 글은 해당 부분을 가린다.
- 결과를 지어내지 않는다. 못 가져오면 이유를 `note` 에 적는다. 의존성 추가 금지.

## 화면

```js
export default function render(view, { el, api, link, loadInto, store, save }) {
  // view 안만 그린다. 서버 호출: api('/api/ext/example/list?q=' + encodeURIComponent(q))
}
```

- 가져온 글자는 `el()` 의 자식(textContent)으로만 넣는다. `innerHTML` 금지.
- **내용을 포털 안에서 바로 읽을 수 있어야 한다.** 목록에서 누르면 그 자리에 상세가 펼쳐진다. 원문 링크는 출처 표시로 작게 하나만 둔다.
- 저장이 필요하면 `store.ext ??= {}; store.ext['<id>'] = ...; save();`
- 있는 CSS 클래스를 쓴다: card, row, grow, sub, tag, warn, ok, controls, scroll, button.act, button.ghost
- 휴대폰 폭에서도 읽히게.
