export default function ledgerNavigation(_nativeModules, callHost) {
  return {
    update: mode => callHost('update', { mode }).catch(() => {}),
    complete: (token, mode) => callHost('complete', { token, mode }).catch(() => {}),
  }
}
