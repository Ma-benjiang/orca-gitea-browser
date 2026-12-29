// Small building blocks: elements, icons, buttons, popovers, pickers, dialogs, and toasts.
import { ICONS } from './icons'

export type Child = Node | string | null | undefined | false

export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
export const modKey = (key: string): string => (IS_MAC ? `⌘${key}` : `Ctrl+${key}`)
export const modEnter = (): string => (IS_MAC ? '⌘↵' : 'Ctrl+Enter')

type Props<K extends keyof HTMLElementTagNameMap> = Partial<HTMLElementTagNameMap[K]>

export const nodes = (...children: Child[]): (Node | string)[] => children.filter((child): child is Node | string => Boolean(child))

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> | string = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), typeof props === 'string' ? { className: props } : props)
  node.append(...nodes(...children))
  return node
}

export function icon(name: string, size = 14, className = ''): SVGSVGElement {
  const make = (tag: string, attributes: Record<string, string>) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value)
    return node
  }
  const svg = make('svg', {
    width: String(size), height: String(size), viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: `icon ${className}`
  }) as SVGSVGElement
  svg.append(...(ICONS[name] ?? []).map(([tag, attributes]) => make(tag, attributes)))
  return svg
}

type ButtonOptions = { icon?: string; after?: string; className?: string; label?: string; disabled?: boolean; onclick?: (event: MouseEvent) => void }
export function btn(text: string | null, { icon: before, after, className = '', label, disabled = false, onclick }: ButtonOptions = {}): HTMLButtonElement {
  const node = el('button', { type: 'button', className: `btn ${className}`, disabled }, before ? icon(before) : null, text !== null && el('span', {}, text), after ? icon(after, 12) : null)
  if (label) node.title = node.ariaLabel = label
  if (onclick)
    node.addEventListener('click', (event) => {
      // Rows open on click, and their buttons do something else.
      event.stopPropagation()
      onclick(event)
    })
  return node
}

// ---- Popovers and menus
let closeOpen: (() => void) | null = null
export const closePopover = () => closeOpen?.()

/** One at a time. Closes on Escape, a click outside, resize, outer scroll, or a second click on its anchor. */
export function popover(anchor: HTMLElement, content: HTMLElement, { className = '', end = false } = {}): () => void {
  const again = anchor.dataset.open === 'true'
  closeOpen?.()
  if (again) return () => undefined
  const box = el('div', `popover ${className}`, content)
  const place = () => {
    const at = anchor.getBoundingClientRect()
    const [width, height] = [box.offsetWidth, box.offsetHeight]
    const left = end ? at.right - width : at.left
    box.style.left = `${Math.max(8, Math.min(left, innerWidth - width - 8))}px`
    box.style.top = `${at.bottom + 4 + height > innerHeight - 8 ? Math.max(8, at.top - height - 4) : at.bottom + 4}px`
  }
  const outside = (event: Event) => {
    if (!box.contains(event.target as Node) && !anchor.contains(event.target as Node)) close()
  }
  const scrolled = (event: Event) => {
    if (!box.contains(event.target as Node)) close()
  }
  const key = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    close()
    anchor.focus()
  }
  const close = () => {
    box.remove()
    delete anchor.dataset.open
    watcher.disconnect()
    window.removeEventListener('resize', place)
    document.removeEventListener('scroll', scrolled, true)
    document.removeEventListener('pointerdown', outside, true)
    document.removeEventListener('keydown', key, true)
    if (closeOpen === close) closeOpen = null
  }
  const watcher = new ResizeObserver(place)
  // A click inside must not reach a row or a dialog's backdrop.
  box.addEventListener('click', (event) => event.stopPropagation())
  document.body.append(box)
  anchor.dataset.open = 'true'
  watcher.observe(box)
  place()
  window.addEventListener('resize', place)
  document.addEventListener('scroll', scrolled, true)
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('keydown', key, true)
  closeOpen = close
  box.querySelector<HTMLElement>('input,button:not(:disabled)')?.focus()
  return close
}

export type MenuItem = { text: string; icon?: string; now?: boolean; danger?: boolean; disabled?: boolean; run: () => void } | null
export function menu(anchor: HTMLElement, items: MenuItem[], end = true): void {
  const list = el('div', { className: 'menu', role: 'menu' })
  for (const item of items) {
    if (!item) {
      list.append(el('hr'))
      continue
    }
    const entry = btn(item.text, {
      icon: item.icon, className: `item ${item.danger ? 'danger' : ''}`, disabled: item.disabled,
      onclick: () => {
        closePopover()
        item.run()
      }
    })
    entry.role = 'menuitem'
    if (item.now) entry.append(icon('check', 14, 'now'))
    list.append(entry)
  }
  list.addEventListener('keydown', (event) => step(event, list))
  popover(anchor, list, { end })
}

/** Arrow keys walk through the buttons of a list. */
function step(event: KeyboardEvent, list: HTMLElement): void {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  const entries = Array.from(list.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
  const now = entries.indexOf(document.activeElement as HTMLButtonElement)
  entries[(now + (event.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length]?.focus()
}

export type Choice = {
  value: string
  text: string
  hint?: string
  badge?: string
  badgeTone?: 'good' | 'accent' | 'muted'
  mark?: () => Node | null
}
type PickerOptions = { choices: Choice[]; selected: string[]; many?: boolean; placeholder: string; end?: boolean; onpick: (selected: string[]) => void }
/**
 * A searchable list. With `many`, Escape or outside clicks cancel without saving;
 * only clicking "应用" or pressing Cmd/Ctrl+Enter commits changed selections.
 */
export function picker(anchor: HTMLElement, { choices, selected, many = false, placeholder, end, onpick }: PickerOptions): void {
  const initial = new Set(selected)
  const chosen = new Set(selected)
  const input = el('input', { className: 'pick-search', placeholder, ariaLabel: placeholder })
  const list = el('div', { className: 'pick-list', role: 'listbox' })
  const countLabel = el('span', 'muted', `已选 ${chosen.size} 项`)

  const commit = () => {
    closePopover()
    const changed = chosen.size !== initial.size || [...initial].some((value) => !chosen.has(value))
    if (changed) onpick([...chosen])
  }

  const draw = () => {
    const words = input.value.trim().toLowerCase()
    const shown = choices.filter(({ text, hint }) => `${text} ${hint ?? ''}`.toLowerCase().includes(words)).slice(0, 200)
    list.replaceChildren(
      ...shown.map(({ value, text, hint, badge, badgeTone = 'good', mark }) => {
        const entry = btn(null, {
          className: 'item',
          onclick: () => {
            if (!many) {
              closePopover()
              return onpick([value])
            }
            if (!chosen.delete(value)) chosen.add(value)
            entry.ariaSelected = String(chosen.has(value))
            countLabel.textContent = `已选 ${chosen.size} 项`
          }
        })
        entry.role = 'option'
        entry.ariaSelected = String(chosen.has(value))
        entry.append(
          icon('check', 14, 'tick'),
          ...[mark?.()].filter((node): node is Node => Boolean(node)),
          el('span', 'grow truncate', text),
          ...(badge ? [el('span', `pick-badge tone-${badgeTone}`, badge)] : []),
          ...(hint ? [el('span', 'muted truncate', hint)] : [])
        )
        return entry
      }),
      ...(shown.length === 0 ? [el('p', 'pick-none', '没有匹配的项目')] : [])
    )
  }

  input.addEventListener('input', draw)
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      if (many && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        commit()
      } else {
        list.querySelector<HTMLElement>('button')?.click()
      }
    }
  })
  draw()
  const box = el('div', 'pick', el('div', 'pick-head', icon('search'), input), list)
  if (many) {
    box.append(
      el(
        'div',
        'pick-foot',
        countLabel,
        el('span', 'grow'),
        btn('取消', { className: 'ghost small', onclick: () => closePopover() }),
        btn('应用', { className: 'primary small', onclick: commit })
      )
    )
    box.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) {
        event.preventDefault()
        commit()
      }
    })
  }
  box.addEventListener('keydown', (event) => step(event, list))
  popover(anchor, box, { end })
}

// ---- Dialogs
type DialogOptions = { title: string; note?: string; body: Child[]; submit: string; danger?: boolean; onsubmit: () => Promise<string | null> }
/** `onsubmit` answers with what went wrong, or null to close. */
export function dialog({ title, note, body, submit, danger, onsubmit }: DialogOptions): void {
  closePopover()
  const before = document.activeElement as HTMLElement | null
  const failure = el('p', { className: 'error', role: 'alert', hidden: true })
  let busy = false
  const close = () => {
    if (busy) return
    back.remove()
    document.removeEventListener('keydown', key)
    before?.focus()
  }
  const send = async () => {
    if (busy) return
    busy = true
    ok.disabled = true
    failure.hidden = true
    const problem = await onsubmit().catch((cause: unknown) => (cause instanceof Error ? cause.message : '发生未知错误。'))
    busy = false
    ok.disabled = false
    if (problem === null) return close()
    failure.textContent = problem
    failure.hidden = false
  }
  const ok = btn(submit, { className: danger ? 'primary danger' : 'primary', onclick: () => void send() })
  const box = el(
    'div', { className: 'dialog', role: 'dialog', ariaModal: 'true', ariaLabel: title },
    el('header', {}, el('h2', {}, title), btn(null, { icon: 'x', className: 'ghost square', label: '关闭', onclick: close })),
    note ? el('p', 'muted', note) : null,
    el('div', 'dialog-body', ...body), failure,
    el('footer', {}, el('span', 'muted hint', `${modEnter()} 提交`), btn('取消', { className: 'outline', onclick: close }), ok)
  )
  const back = el('div', 'backdrop', box)
  back.addEventListener('click', (event) => {
    if (event.target === back) close()
  })
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !event.isComposing) close()
    else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void send()
    else if (event.key === 'Tab') {
      const stops = Array.from(box.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea'))
      const edge = event.shiftKey ? stops[0] : stops[stops.length - 1]
      if (document.activeElement !== edge) return
      event.preventDefault()
      ;(event.shiftKey ? stops[stops.length - 1] : stops[0]).focus()
    }
  }
  document.body.append(back)
  document.addEventListener('keydown', key)
  ;(box.querySelector<HTMLElement>('.dialog-body input,.dialog-body textarea,.dialog-body select') ?? ok).focus()
}

export const field = (label: string, control: HTMLElement) => el('label', 'field', el('span', {}, label), control)

export function toast(text: string, failed = false): void {
  document.querySelector('.toast')?.remove()
  const node = el('div', { className: `toast ${failed ? 'error' : ''}`, role: failed ? 'alert' : 'status' }, icon(failed ? 'triangle-alert' : 'circle-check'), el('span', {}, text))
  node.append(btn(null, { icon: 'x', className: 'ghost square', label: '关闭', onclick: () => node.remove() }))
  document.body.append(node)
  setTimeout(() => node.remove(), failed ? 12_000 : 4_000)
}
