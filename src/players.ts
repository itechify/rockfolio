/// <reference types="youtube" />
declare global {
  interface Window {
    onYouTubeIframeAPIReady?: () => void
  }
}

let api: Promise<void> | undefined
/** YouTube's script for controlling a player. Asked for only when a control needs it. */
export function loadPlayers() {
  if (window.YT?.Player) return Promise.resolve()
  if (!api) {
    api = new Promise<void>((resolve, reject) => {
      const tag = document.createElement('script')
      window.onYouTubeIframeAPIReady = () => resolve()
      tag.onerror = () => {
        api = undefined
        reject(new Error('Player script unavailable'))
      }
      tag.src = 'https://www.youtube.com/iframe_api'
      document.head.append(tag)
    })
  }
  return api
}
/** The script can arrive without the player it loads. Ask again next time. */
export function forgetPlayers() {
  if (window.YT?.Player) return
  api = undefined
  window.YT = undefined as never
}
/** What a player needs in its address to be controlled from this page. */
export const controlled = () => '&enablejsapi=1&origin=' + encodeURIComponent(location.origin)
