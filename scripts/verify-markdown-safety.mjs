import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'

// Load the real browser renderer only after installing a real DOM for DOMPurify.
// Inline test handlers can run, so missing sanitization would affect the marker.
const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'https://ogame.example/',
  runScripts: 'dangerously'
})
const savedWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
Object.defineProperty(globalThis, 'window', { configurable: true, value: dom.window })

const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] }
})
after(async () => {
  await server.close()
  dom.window.close()
  if (savedWindow) Object.defineProperty(globalThis, 'window', savedWindow)
  else delete globalThis.window
})
const { renderSafeMarkdown } = await server.ssrLoadModule('/src/utils/markdown.ts')

const render = markdown => {
  const container = dom.window.document.createElement('div')
  container.innerHTML = renderSafeMarkdown(markdown)
  return container
}

const assertSafeDOM = container => {
  assert.equal(container.querySelector('script, style, svg, math, iframe, object, embed'), null)
  for (const element of container.querySelectorAll('*')) {
    for (const attribute of element.attributes) {
      assert.equal(attribute.name.toLowerCase().startsWith('on'), false, attribute.name)
      assert.notEqual(attribute.name, 'style')
    }
  }
}

test('release-note markdown preserves headings, lists and safe links', () => {
  const container = render('# Release 1.6.5\n\n更新说明\n\n- First fix\n- **Second** fix\n\n[Details](https://github.com/setube/ogame-vue-ts/releases)')
  assert.equal(container.querySelector('h1')?.textContent, 'Release 1.6.5')
  assert.equal(container.querySelector('p')?.textContent, '更新说明')
  assert.equal(container.querySelectorAll('ul > li').length, 2)
  assert.equal(container.querySelector('strong')?.textContent, 'Second')
  assert.equal(container.querySelector('a')?.getAttribute('href'), 'https://github.com/setube/ogame-vue-ts/releases')
  assertSafeDOM(container)
})

test('release-note markdown preserves escaped code instead of creating HTML nodes', () => {
  const source = '<img src=x onerror="window.__markdownXss=1">'
  const container = render(['~~~html', source, '~~~'].join('\n'))
  assert.equal(container.querySelector('pre > code')?.textContent.trim(), source)
  assert.equal(container.querySelector('code')?.getAttribute('class'), 'language-html')
  assert.equal(container.querySelector('img'), null)
  assertSafeDOM(container)
})

test('release-note markdown preserves GFM tables and ordinary blockquotes', () => {
  const container = render('| Fix | Status |\n| --- | --- |\n| Fleet | Ready |\n\n> Compatible saves')
  assert.equal(container.querySelectorAll('thead th').length, 2)
  assert.equal(container.querySelector('tbody td')?.textContent, 'Fleet')
  assert.equal(container.querySelector('blockquote')?.textContent.trim(), 'Compatible saves')
  assertSafeDOM(container)
})

test('release-note markdown removes event handlers before live DOM events run', () => {
  dom.window.__markdownXss = 0
  const container = render('<img src="https://example.invalid/image.png" onerror="window.__markdownXss=1"><p onclick="window.__markdownXss=2">Click</p>')
  assert.ok(container.querySelector('img'))
  container.querySelector('img').dispatchEvent(new dom.window.Event('error'))
  container.querySelector('p').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
  assert.equal(dom.window.__markdownXss, 0)
  assertSafeDOM(container)
})

for (const [name, link] of [
  ['markdown JavaScript', '[Unsafe](javascript:alert%281%29)'],
  ['mixed-case JavaScript', '<a href="JaVaScRiPt:alert(1)">Unsafe</a>'],
  ['encoded control character', '<a href="java&#x09;script:alert(1)">Unsafe</a>'],
  ['VBScript', '<a href="vbscript:msgbox(1)">Unsafe</a>'],
  ['HTML data URI', '<a href="data:text/html,&lt;script&gt;alert(1)&lt;/script&gt;">Unsafe</a>']
]) {
  test('release-note markdown removes ' + name + ' links', () => {
    const container = render(link)
    const anchor = container.querySelector('a')
    assert.ok(anchor)
    assert.equal(anchor.textContent, 'Unsafe')
    assert.equal(anchor.hasAttribute('href'), false)
    assertSafeDOM(container)
  })
}

test('release-note markdown removes scripts, SVG, MathML and embedded documents', () => {
  const container = render('<script>window.__markdownXss=1</script><svg onload="window.__markdownXss=2"><circle /></svg><math><mi>x</mi></math><iframe srcdoc="<script>alert(1)</script>"></iframe><object data="javascript:alert(1)"></object><embed src="javascript:alert(1)"><p>Keep this</p>')
  assert.equal(container.querySelector('p')?.textContent, 'Keep this')
  assertSafeDOM(container)
})

test('release-note markdown removes CSS that could overlay the update dialog', () => {
  const container = render('<style>body { display: none }</style><p style="position:fixed;inset:0">Release text</p>')
  assert.equal(container.querySelector('p')?.textContent, 'Release text')
  assertSafeDOM(container)
})

test('release-note markdown remains safe when malformed mixed-namespace HTML is reparsed', () => {
  const container = render('<math><mtext><table><mglyph><style><!--</style><img title="--><img src=x onerror=window.__markdownXss=1>">')
  assertSafeDOM(container)
})

test('release-note markdown handles empty content without introducing elements', () => {
  assert.equal(renderSafeMarkdown(''), '')
  assert.equal(render('   ').children.length, 0)
})
