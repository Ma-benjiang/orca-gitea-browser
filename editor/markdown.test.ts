import { assert, test } from 'orca/testing'
import { parse, parseInline } from './markdown'

test('links only to web addresses and supports italic and strike', () => {
  assert.deepEqual(parseInline('a [x](https://e.test) [y](javascript:alert) `c` *em* ~~del~~'), [
    { kind: 'text', text: 'a ' },
    { kind: 'link', text: 'x', url: 'https://e.test' },
    { kind: 'text', text: ' ' },
    { kind: 'text', text: 'y' },
    { kind: 'text', text: ' ' },
    { kind: 'code', text: 'c' },
    { kind: 'text', text: ' ' },
    { kind: 'italic', text: 'em' },
    { kind: 'text', text: ' ' },
    { kind: 'strike', text: 'del' }
  ])
})

test('reads blocks with heading levels, code language, and unclosed fence to the end', () => {
  const blocks = parse('## T\r\n\r\none\ntwo\n- [x] done\n  1. sub\n---\n> q\n```js\n# not a heading')
  assert.deepEqual(blocks.map((block) => block.kind), ['heading', 'paragraph', 'item', 'item', 'rule', 'quote', 'code'])
  assert.deepEqual(blocks[0], { kind: 'heading', level: 2, content: [{ kind: 'text', text: 'T' }] })
  assert.deepEqual(blocks[2], { kind: 'item', mark: '☑', depth: 0, content: [{ kind: 'text', text: 'done' }] })
  assert.deepEqual(blocks[6], { kind: 'code', lang: 'js', text: '# not a heading' })
})

test('hides comments, but not inside code', () => {
  assert.deepEqual(parse('<!-- a\nb -->\nhi\n```\n<!-- c -->\n```').map((block) => block.kind), ['paragraph', 'code'])
})
