// Just enough of React's hooks to run the unchanged GlassLayer and GlassLens on plain elements.
// (Triplem VIP has no React; the kit's two components only need a canvas, refs and effects.)
type Node = { type: unknown; props: Record<string, any> }
type Cell = { v?: any; deps?: unknown[]; off?: void | (() => void); run?: () => void | (() => void) }
export type ReactNode = unknown
export type CSSProperties = Record<string, string | number>

let cells: Cell[] = []
let at = 0
let queue: Cell[] = []
let again: (() => void) | null = null
const cell = (): Cell => (cells[at++] ??= {})
const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]))

export const useRef = <T,>(v: T) => { const c = cell(); return (c.v ??= { current: v }) as { current: T } }
export const useEffect = (run: Cell['run'], deps?: unknown[]) => { const c = cell(); if (!same(c.deps, deps)) { c.deps = deps; c.run = run; queue.push(c) } }
export const useLayoutEffect = useEffect
export const useMemo = <T,>(make: () => T, deps?: unknown[]) => { const c = cell(); if (!same(c.deps, deps)) { c.deps = deps; c.v = make() } return c.v as T }
export const useState = <T,>(v: T) => { const c = cell(); const redraw = again; if (!('v' in c)) c.v = v; return [c.v as T, (next: T) => { if (!Object.is(next, c.v)) { c.v = next; redraw?.() } }] as const }
export const useSyncExternalStore = <T,>(_: unknown, get: () => T) => get()
export const createContext = <T,>(v: T) => ({ v, Provider: null as any })
export const useContext = <T,>(c: { v: T }) => c.v
export const isValidElement = (x: unknown) => !!x && typeof x === 'object' && 'props' in (x as object)
export const Fragment = 'fragment'
export const h = (type: unknown, props: Record<string, any> | null, ...children: unknown[]): Node => ({ type, props: { ...props, children } })

/** Runs a component whose only element is one <canvas>, as the first child of `host`. */
export function mount<P extends object>(component: (props: P) => unknown, host: HTMLElement, first: P) {
  const own: Cell[] = []
  let props = first
  let canvas: HTMLCanvasElement | null = null
  const draw = () => {
    cells = own; at = 0; queue = []; again = draw
    const tree = component(props) as Node
    const due = queue
    if (!canvas) {
      const find = (n: any): Node | null => (!n ? null : Array.isArray(n) ? n.map(find).find(Boolean) ?? null : n.type === 'canvas' ? n : find(n.props?.children))
      const node = find(tree)
      if (!node) return
      canvas = document.createElement('canvas')
      canvas.setAttribute('aria-hidden', 'true')
      for (const [k, v] of Object.entries(node.props.style ?? {})) (canvas.style as any)[k] = typeof v === 'number' && k !== 'zIndex' ? `${v}px` : String(v)
      if (typeof node.props.ref === 'object') node.props.ref.current = canvas
      const layer = host.querySelector(':scope > canvas')
      if (layer) layer.after(canvas)
      else host.prepend(canvas)
    }
    for (const c of due) { c.off?.(); c.off = c.run?.() }
  }
  draw()
  return {
    host,
    get canvas() { return canvas },
    set(next: Partial<P>) { props = { ...props, ...next }; draw() },
    remove() { for (const c of own) c.off?.(); canvas?.remove(); canvas = null },
  }
}
