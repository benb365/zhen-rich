import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from '@lynx-js/react'
import './dropdown.css'

type Item = readonly [string, string]
type Request = { id: string; value?: string; items: readonly Item[]; choose: (key: string) => void }
type Rect = { left: number; top: number; width: number; height: number }
type Controller = { open: (request: Request) => void; close: (id: string) => void; activeId?: string }

const MenuContext = createContext<Controller | null>(null)
const ROOT = '#dropdown-root'
let nextAnchor = 0
const ROW = 40
const GAP = 4
const INSET = 8
const FRAME = 2
const MAX_HEIGHT = ROW * 6 + FRAME
const px = (value: number) => value + 'px'

function locate(anchor: Rect, root: Rect, count: number): Rect | undefined {
  const x = anchor.left - root.left
  const y = anchor.top - root.top
  const bottom = y + anchor.height
  if (anchor.width <= 0 || anchor.height <= 0 || x >= root.width || x + anchor.width <= 0 || y >= root.height || bottom <= 0) return
  const above = Math.floor(y - GAP - INSET)
  const below = Math.floor(root.height - bottom - GAP - INSET)
  const wanted = Math.min(MAX_HEIGHT, ROW * count + FRAME)
  const up = below < wanted && above > below
  const height = Math.min(wanted, up ? above : below)
  const width = Math.min(Math.max(150, Math.ceil(anchor.width)), Math.floor(root.width - 2 * INSET))
  if (height <= FRAME || width <= FRAME) return
  return {
    left: Math.round(Math.max(INSET, Math.min(x, root.width - INSET - width))),
    top: up ? Math.floor(y - GAP - height) : Math.ceil(bottom + GAP),
    width,
    height,
  }
}

function measure(id: string, done: (anchor?: Rect, root?: Rect) => void) {
  const rects = new Map<string, Rect>()
  let remaining = 2
  for (const selector of ['#' + id, ROOT]) {
    lynx.createSelectorQuery().select(selector).invoke({
      method: 'boundingClientRect',
      params: {},
      success: (rect: Rect) => {
        if ([rect?.left, rect?.top, rect?.width, rect?.height].every(Number.isFinite)) rects.set(selector, rect)
        if (--remaining === 0) done(rects.get('#' + id), rects.get(ROOT))
      },
      fail: () => { if (--remaining === 0) done() },
    }).exec()
  }
}

export function DropdownProvider({children, dismissRef, onActiveChange}: {
  children: ReactNode
  dismissRef: RefObject<(() => boolean) | null>
  onActiveChange: (active: boolean) => void
}) {
  const [request, setRequest] = useState<Request>()
  const active = useRef<Request | undefined>(undefined)
  const [menu, setMenu] = useState<{request: Request; placement: Rect}>()
  const update = useCallback((next?: Request) => {
    active.current = next
    setRequest(next)
    onActiveChange(Boolean(next))
  }, [onActiveChange])
  const open = useCallback((next: Request) => update(active.current?.id === next.id ? undefined : next), [update])
  const close = useCallback((id: string) => { if (active.current?.id === id) update() }, [update])
  const controller = useMemo(() => ({open, close, activeId: request?.id}), [open, close, request?.id])
  useEffect(() => {
    dismissRef.current = () => {
      if (!active.current) return false
      update()
      return true
    }
    return () => { dismissRef.current = null }
  }, [dismissRef, update])

  useEffect(() => {
    if (!request) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    function refresh() {
      measure(request.id, (anchor, root) => {
        if (cancelled) return
        const placement = anchor && root && locate(anchor, root, request.items.length)
        if (!placement) {
          close(request.id)
          return
        }
        setMenu(previous => {
          const old = previous?.placement
          return previous?.request === request && old?.left === placement.left && old.top === placement.top
            && old.width === placement.width && old.height === placement.height ? previous : {request, placement}
        })
        // A scroll view can still be decelerating, and rotation can move or resize the root.
        // Only check geometry while a dropdown is open.
        timer = setTimeout(refresh, 120)
      })
    }
    refresh()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [request, close])

  return <MenuContext.Provider value={controller}>
    {children}
    {request && menu?.request === request && <view className="dropdown-layer">
      <view className="dropdown-dismiss" bindtap={() => close(request.id)} />
      <view className="dropdown-panel" style={{left: px(menu.placement.left), top: px(menu.placement.top),
        width: px(menu.placement.width), height: px(menu.placement.height)}}>
        <scroll-view scroll-orientation="vertical" bounces={false}
          style={{height: px(menu.placement.height - FRAME)}}>
          <view>{request.items.map(([key, name]) => {
            const selected = key === request.value
            return <view key={key} className={'lf-option dropdown-option' + (selected ? ' lf-option-on' : '')}
              accessibility-element accessibility-traits="button" accessibility-label={name}
              bindtap={() => { close(request.id); request.choose(key) }}>
              <text className="lf-value dropdown-text" text-maxline="1">{name}</text>
              {selected && <text className="lf-tick">✓</text>}
            </view>
          })}</view>
        </scroll-view>
      </view>
    </view>}
  </MenuContext.Provider>
}

export function Dropdown({label, value, items, onChange, variant = 'filter', locked = false, placeholder}: {
  label?: string
  value?: string
  items: readonly Item[]
  onChange: (key: string) => void
  variant?: 'filter' | 'field'
  locked?: boolean
  placeholder?: string
}) {
  const {open, close, activeId} = useContext(MenuContext)
  const [id] = useState(() => 'dropdown-anchor-' + ++nextAnchor)
  const change = useRef(onChange)
  change.current = onChange
  const available = !locked && items.length > 0
  const selected = items.find(([key]) => key === value)
  const name = selected?.[1] ?? (items.length > 0
    ? (placeholder ?? (variant === 'filter' ? label : undefined) ?? '请选择')
    : '暂无可选项目')
  const toggle = available ? () => open({id, items, value, choose: key => change.current(key)}) : undefined
  useEffect(() => () => close(id), [close, id])
  useEffect(() => { if (!available) close(id) }, [available, close, id])

  if (variant === 'filter') {
    return <view id={id} flatten={false} className={'btn btn-small dropdown-filter' + (!available ? ' disabled' : '')}
      bindtap={toggle} accessibility-element accessibility-traits="button"
      accessibility-label={label && name !== label ? label + '，' + name : name}>
      <text className="btn-label dropdown-text" text-maxline="1">{name + (available ? ' ▾' : '')}</text>
    </view>
  }

  return <view className="lf-field">
    {label && <text className="lf-label">{label}</text>}
    <view id={id} flatten={false} className={'lf-select' + (locked ? ' lf-locked' : '')}
      bindtap={toggle} accessibility-element accessibility-traits="button"
      accessibility-label={label ? label + '，' + name : name}>
      <text className={'lf-value dropdown-text' + (!selected ? ' lf-hint' : '')} text-maxline="1">{name}</text>
      {available && <text className="lf-arrow">{activeId === id ? '▴' : '▾'}</text>}
    </view>
  </view>
}
