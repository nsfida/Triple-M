// Triplem VIP public website: the glass engine as one small bundle (window.TVGlassKit).
// Loaded after the page is ready, and only where the device can draw it (see ../site.js).
import { mount } from './react'
import { GLASS_CSS, GlassLayer, lightGlass, stretchGlass, type GlassLayerProps } from './kit/glass-layer'
import { GlassLens, type GlassLensProps } from './kit/glass-lens'
import { clamp, getGlassEngine, lerp, rubberBand, stepSpring, SPRINGS } from './kit/engine'

const styles = () => {
  if (document.getElementById('tvGlassCss')) return
  const s = document.createElement('style')
  s.id = 'tvGlassCss'
  s.textContent = GLASS_CSS
  document.head.append(s)
}
;(window as any).TVGlassKit = {
  ready: () => !!getGlassEngine(),
  engine: getGlassEngine,
  layer: (host: HTMLElement, props: GlassLayerProps) => { styles(); host.setAttribute('data-glass-host', ''); return mount(GlassLayer, host, props) },
  lens: (host: HTMLElement, props: GlassLensProps) => { styles(); host.setAttribute('data-glass-host', ''); return mount(GlassLens, host, props) },
  light: lightGlass, stretch: stretchGlass, stepSpring, SPRINGS, rubberBand, clamp, lerp,
}
