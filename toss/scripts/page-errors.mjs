// 화면을 옮기면 받던 음원과 모형 그림이 취소되고, WebKit은 이를 「access control checks」 오류로 남긴다.
// 화면을 옮기는 동안 난, 우리 서버로 간 요청의 취소만 거른다. 그 밖의 때에 난 같은 문구와 다른 오류는 모두 남긴다.
export function watchErrors(page, errors) {
  let moving = 0
  for (const name of ['goto', 'reload', 'goBack']) {
    const run = page[name].bind(page)
    page[name] = async (...args) => { moving++; try { return await run(...args) } finally { moving-- } }
  }
  page.on('pageerror', e => { if (!(moving && /127\.0\.0\.1:\d+\/\S+ due to access control checks/.test(e.message))) errors.push(e.message) })
}
