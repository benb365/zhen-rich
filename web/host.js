import { directoryPickerAvailable, ledgerFiles } from './storage.js'
import { installBackNavigation } from './navigation.js'

const view = document.querySelector('lynx-view')
const navigation = installBackNavigation(view)
customElements.whenDefined('lynx-view').then(() => {
  const mouse = matchMedia('(hover: hover) and (pointer: fine)')
  view.globalProps = {
    ...view.globalProps,
    chartWheelHint: mouse.matches,
    directoryPickerAvailable: directoryPickerAvailable(),
    ledgerReference: new URL('./ledger-reference.jsonc', document.baseURI).href,
  }
  mouse.addEventListener('change', event => view.updateGlobalProps({ chartWheelHint: event.matches }))
  view.nativeModulesMap = {
    LedgerFiles: new URL('./ledger-module.js', document.baseURI).href,
    LedgerNavigation: new URL('./navigation-module.js', document.baseURI).href,
  }
  view.onNativeModulesCall = (name, data, moduleName) => {
    if (moduleName === 'LedgerFiles') return ledgerFiles(name, data)
    if (moduleName === 'LedgerNavigation') return navigation(name, data)
  }
  view.setAttribute('url', new URL('./main.web.bundle', document.baseURI).href)
})

function findPlot(event) {
  return event.composedPath().find(node => node.id === 'trend-plot')
}

view.addEventListener('wheel', event => {
  if (!event.ctrlKey && !event.metaKey) return
  const plot = findPlot(event)
  if (!plot) return
  event.preventDefault()
  const bounds = plot.getBoundingClientRect()
  if (!bounds.width) return
  const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1
  const ratio = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width))
  view.sendGlobalEvent('ledger-chart-wheel', [{ delta: multiplier * event.deltaY, ratio }])
}, { passive: false })

let drag
view.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'mouse' || event.button !== 0) return
  const plot = findPlot(event)
  if (!plot) return
  const width = plot.getBoundingClientRect().width
  if (!width) return
  drag = { id: event.pointerId, x: event.clientX, width, plot, active: false }
})
window.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return
  if (!drag.active) {
    if (Math.abs(event.clientX - drag.x) < 5) return
    drag.plot.setPointerCapture(event.pointerId)
    drag.active = true
  }
  const ratio = (event.clientX - drag.x) / drag.width
  drag.x = event.clientX
  if (ratio) view.sendGlobalEvent('ledger-chart-pan', [{ ratio }])
})
for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  window.addEventListener(end, () => { drag = undefined })
}
