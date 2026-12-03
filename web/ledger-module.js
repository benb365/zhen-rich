// This module runs inside the Lynx background worker. Files and pickers live on the host.
export default function ledgerFiles(_nativeModules, callHost) {
  function call(name, data, callback) {
    callHost(name, data).then(callback, () => callback(JSON.stringify({
      ok: false, error: '浏览器文件服务未响应，请刷新页面重试。'
    })))
  }
  return {
    load: cb => call('load', null, cb),
    save: (json, cb) => call('save', json, cb),
    open: cb => call('open', null, cb),
    exportFile: (json, cb) => call('exportFile', json, cb),
    chooseDir: (json, cb) => call('chooseDir', json, cb),
    copyPrompt: (prompt, cb) => call('copyPrompt', prompt, cb),
    downloadReference: cb => call('downloadReference', null, cb),
  }
}
