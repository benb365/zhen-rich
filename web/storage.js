import { parseBook } from '../src/validate.js'

const databaseName = 'raise-up:' + new URL('.', document.baseURI).pathname
const filename = 'ledger.json'
const referenceFilename = 'ledger-reference.jsonc'
const referenceURL = new URL('./' + referenceFilename, document.baseURI).href
let databasePromise
let current
let pending = Promise.resolve()

export function directoryPickerAvailable() {
  const userAgent = navigator.userAgent || ''
  const harmonyDesktop = /HarmonyOS|OpenHarmony/i.test(userAgent) && /\bPC\b/i.test(userAgent)
  // iPadOS can identify itself as Macintosh; touch points distinguish it from desktop macOS.
  const iPadOSDesktop = /Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1
  const isMobile = iPadOSDesktop || (!harmonyDesktop && /Android|iPhone|iPad|iPod|Mobile|Tablet|Phone|HarmonyOS|OpenHarmony/i.test(userAgent))
  return !isMobile && typeof window.showDirectoryPicker === 'function'
}

function database() {
  if (!databasePromise) databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('book')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }).catch(error => { databasePromise = undefined; throw error })
  return databasePromise
}

// IndexedDB can store a directory handle across reloads. Resolve only after commit.
async function state(value) {
  const db = await database()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('book', value === undefined ? 'readonly' : 'readwrite')
    const store = tx.objectStore('book')
    const request = value === undefined ? store.get('active') : store.put(value, 'active')
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error || new Error('浏览器未能完成本地保存。'))
  })
}

function cancel() {
  return new DOMException('已取消。', 'AbortError')
}

// The worker's call may arrive after transient activation has expired. A host
// button starts the picker directly in a new, trusted browser click handler.
function gesture(message, action) {
  if (navigator.userActivation?.isActive) return action()
  const dialog = document.getElementById('gesture')
  dialog.querySelector('p').textContent = message
  return new Promise((resolve, reject) => {
    const dismiss = () => { dialog.close(); reject(cancel()) }
    dialog.oncancel = event => { event.preventDefault(); dismiss() }
    dialog.querySelector('#cancel').onclick = dismiss
    dialog.querySelector('#continue').onclick = () => {
      dialog.close()
      try { resolve(action()) } catch (error) { reject(error) }
    }
    dialog.showModal()
  })
}

async function permission(directory, mode) {
  if (await directory.queryPermission({ mode }) === 'granted') return
  const answer = await gesture('继续后，浏览器将请求访问「' + directory.name + '」的权限。', () =>
    directory.requestPermission({ mode }))
  if (answer !== 'granted') throw new Error('目录访问权限未获批准，可以重新选择目录。')
}

const localInfo = { mode: 'local', label: '此浏览器' }
const directoryInfo = directory => ({ mode: 'directory', label: directory.name + '/' + filename })
const changed = () => new Error('账本已在其他窗口或应用中更改。请先导出当前内容，再刷新读取最新账本。')

async function load() {
  current = undefined
  const saved = await state()
  if (!saved?.directory) {
    current = { data: saved?.data }
    return { ...localInfo, data: current.data }
  }
  const directory = saved.directory
  await permission(directory, 'read')
  const file = await directory.getFileHandle(filename)
  const data = await (await file.getFile()).text()
  current = { directory, data }
  return { ...directoryInfo(directory), data }
}

async function writeFile(file, data) {
  const stream = await file.createWritable()
  try {
    await stream.write(data)
    await stream.close()
  } catch (error) {
    await stream.abort().catch(() => {})
    throw error
  }
}

async function save(data) {
  parseBook(data)
  if (!current) throw new Error('请先重新打开账本或选择存储目录，再保存修改。')
  if (current.data !== undefined) parseBook(current.data)
  const saved = await state()
  if (current.directory) {
    const directory = current.directory
    if (!saved?.directory || !(await directory.isSameEntry(saved.directory))) throw changed()
    await permission(directory, 'readwrite')
    const file = await directory.getFileHandle(filename)
    if (await (await file.getFile()).text() !== current.data) throw changed()
    await writeFile(file, data)
    current.data = data
    return directoryInfo(directory)
  }
  if (saved?.directory || saved?.data !== current.data) throw changed()
  await state({ data })
  current.data = data
  return localInfo
}

async function chooseDir(initial) {
  if (!directoryPickerAvailable()) throw new Error('此浏览器不支持直接保存到目录。请使用浏览器草稿和导入、导出，或在电脑 Chrome / Edge 的 HTTPS 页面中打开。')
  parseBook(initial)
  const directory = await gesture('继续选择保存 ledger.json 的文件夹。', () =>
    window.showDirectoryPicker({ id: 'raise-up-ledger', mode: 'readwrite' }))
  let file
  try {
    file = await directory.getFileHandle(filename)
  } catch (error) {
    if (error.name !== 'NotFoundError') throw error
  }
  let data
  if (file) {
    data = await (await file.getFile()).text()
    parseBook(data)
  } else {
    file = await directory.getFileHandle(filename, { create: true })
    // Another application could have created it between the two lookups.
    const existing = await file.getFile()
    if (existing.size) {
      data = await existing.text()
      parseBook(data)
    } else {
      await writeFile(file, initial)
      data = initial
    }
  }
  await state({ directory })
  current = { directory, data }
  return { ...directoryInfo(directory), data }
}

async function open() {
  const file = await gesture('继续选择要导入的账本 JSON 文件。', () => new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json,application/json'
    input.onchange = () => input.files[0] ? resolve(input.files[0]) : reject(cancel())
    input.oncancel = () => reject(cancel())
    if (input.showPicker) input.showPicker()
    else input.click()
  }))
  return { data: await file.text(), label: file.name }
}

async function exportFile(data) {
  // The recovery action may export an unreadable ledger verbatim.
  await gesture('继续将当前账本下载为 ledger.json。', () => {
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  })
  return { label: filename }
}

function manualCopy(prompt) {
  const dialog = document.getElementById('gesture')
  const message = dialog.querySelector('p')
  const button = dialog.querySelector('#continue')
  const area = document.createElement('textarea')
  area.value = prompt
  area.readOnly = true
  area.setAttribute('aria-label', '待复制的提示词')
  message.textContent = '请选择“复制”，或选中文本后用键盘复制。'
  button.textContent = '复制'
  message.after(area)
  return new Promise((resolve, reject) => {
    let buttonCopy = false
    let settled = false
    const finish = error => {
      if (settled) return
      settled = true
      dialog.close()
      area.remove()
      button.textContent = '继续'
      area.removeEventListener('copy', copied)
      if (error) reject(error)
      else resolve()
    }
    // Let the browser finish its default keyboard copy before removing the selection.
    const copied = () => { if (!buttonCopy) setTimeout(() => finish(), 0) }
    const dismiss = () => finish(cancel())
    dialog.oncancel = event => { event.preventDefault(); dismiss() }
    dialog.querySelector('#cancel').onclick = dismiss
    button.onclick = () => {
      area.focus()
      area.select()
      buttonCopy = true
      let copied = false
      try { copied = document.execCommand('copy') } catch { /* Keep manual keyboard copying available. */ }
      buttonCopy = false
      if (copied) finish()
      else message.textContent = '自动复制失败，请用键盘复制选中的文字。'
    }
    area.addEventListener('copy', copied)
    dialog.showModal()
    area.focus()
    area.select()
  })
}

async function copyPrompt(prompt) {
  if (typeof prompt !== 'string' || !prompt) throw new Error('没有可复制的提示词。')
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable')
    await gesture('继续复制建账提示词。', () => navigator.clipboard.writeText(prompt))
  } catch (error) {
    if (error.name === 'AbortError') throw error
    await manualCopy(prompt)
  }
  return {}
}

async function downloadReference() {
  await gesture('继续下载建账参考文件。', () => {
    const link = document.createElement('a')
    link.href = referenceURL
    link.download = referenceFilename
    link.click()
  })
  return { label: referenceFilename }
}

const operations = { load, save, chooseDir, open, exportFile, copyPrompt, downloadReference }
export function ledgerFiles(name, data) {
  const perform = async () => {
    try {
      const run = () => operations[name](data)
      // Serialize readers and writers from this app's other open tabs.
      const result = ['load', 'save', 'chooseDir'].includes(name) && navigator.locks
        ? await navigator.locks.request(databaseName, run)
        : await run()
      return JSON.stringify({ ok: true, ...result })
    } catch (error) {
      if (error.name === 'AbortError') return JSON.stringify({ ok: false, cancelled: true })
      const errors = {
        NotAllowedError: '浏览器没有授予访问权限，请重新选择目录或检查站点权限。',
        SecurityError: '浏览器阻止了文件访问，请通过 HTTPS 或 localhost 打开网页。',
        NotFoundError: '已绑定的文件或目录不存在，请重新选择目录。',
        QuotaExceededError: '本地存储空间不足，请导出备份并检查可用空间。',
      }
      return JSON.stringify({ ok: false, error: errors[error.name] || error.message || '本地文件操作失败。' })
    }
  }
  pending = pending.then(perform, perform)
  return pending
}
