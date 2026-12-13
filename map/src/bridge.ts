// Mesajele hărții (contract, secțiunea 6): send() alege singur canalul.
import type { FromMapMessage, ToMapMessage } from '../../shared/types'

type RNWindow = Window & { ReactNativeWebView?: { postMessage(s: string): void } }

export function send(msg: Omit<FromMapMessage, 'source'>) {
  const full = { source: 'zerocoada', ...msg }
  const rn = (window as RNWindow).ReactNativeWebView
  if (rn) rn.postMessage(JSON.stringify(full))
  else if (window.parent !== window) window.parent.postMessage(full, '*')
  else console.log('[map ->]', full)
}

export function onMessage(handler: (msg: ToMapMessage) => void) {
  const listen = (e: Event) => {
    let data = (e as MessageEvent).data
    if (typeof data === 'string') { try { data = JSON.parse(data) } catch { return } }
    if (data?.source === 'zerocoada') handler(data as ToMapMessage)
  }
  window.addEventListener('message', listen)
  document.addEventListener('message', listen) // WebView-ul de Android trimite pe document
}
