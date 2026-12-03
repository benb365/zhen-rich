export function installBackNavigation(view) {
  const hasGuard = () => history.state?.raiseupBack === true
  const fileDialog = document.getElementById('gesture')
  let mode = 0
  let removingGuard = false
  let token = 0
  let pending = 0
  let timeout

  function addGuard() {
    if (hasGuard()) return
    try {
      history.pushState({ ...history.state, raiseupBack: true }, '')
    } catch {
      // Browser history can be unavailable or rate-limited. In-app controls still work.
    }
  }

  // Keep at most one extra entry. The Lynx state decides which layer a back action closes.
  function reconcile() {
    if (pending || removingGuard) return
    if (mode > 0) addGuard()
    else if (hasGuard()) {
      removingGuard = true
      history.back()
    }
  }

  function back(overlayOnly) {
    if (pending) return
    pending = ++token
    timeout = window.setTimeout(() => {
      pending = 0
      mode = 0
      reconcile()
    }, 1000)
    view.sendGlobalEvent('ledger-back', [pending, overlayOnly])
  }

  window.addEventListener('popstate', () => {
    if (removingGuard) {
      removingGuard = false
      reconcile()
    } else if (!hasGuard() && mode > 0) {
      addGuard()
      if (fileDialog?.open) fileDialog.querySelector('#cancel').click()
      else back(false)
    } else {
      reconcile()
    }
  })
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || fileDialog?.open || mode !== 2) return
    event.preventDefault()
    if (!event.repeat) back(true)
  })

  return (name, data) => {
    if (name === 'complete') {
      if (data.token !== pending) return
      window.clearTimeout(timeout)
      pending = 0
    }
    mode = data.mode
    reconcile()
  }
}
