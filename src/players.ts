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
    const attempt = new Promise<void>((resolve, reject) => {
      const tag = document.createElement('script')
      window.onYouTubeIframeAPIReady = () => resolve()
      tag.onerror = () => {
        // An interrupted request may fail after a retry has already started.
        if (api === attempt) api = undefined
        reject(new Error('Player script unavailable'))
      }
      tag.src = 'https://www.youtube.com/iframe_api'
      document.head.append(tag)
    })
    api = attempt
  }
  return api
}
/** The script can arrive without the player it loads. Ask again next time. */
export function forgetPlayers() {
  if (window.YT?.Player) return
  api = undefined
  window.YT = undefined as never
}
const connections = new WeakMap<HTMLIFrameElement, Promise<YT.Player>>()
const reached = new WeakMap<HTMLIFrameElement, YT.Player>()
/** The player in a frame, if some control has reached it already. */
export const connected = (frame: HTMLIFrameElement) => reached.get(frame)
const refused = new WeakMap<HTMLIFrameElement, string>()
/** YouTube wouldn't play this video in the frame, so it will not end either. */
export const unplayable = (frame: HTMLIFrameElement, video: string) =>
  !!refused.get(frame)?.includes(video)
/** The player in a frame, shared by every control. One that doesn't answer can be asked again. */
export function connect(frame: HTMLIFrameElement) {
  const known = connections.get(frame)
  if (known) return known
  const player = new Promise<YT.Player>((resolve, reject) => {
    const timer = setTimeout(() => {
      forgetPlayers()
      reject(new Error('No answer from the player'))
    }, 10000)
    loadPlayers()
      .then(() => {
        // The answer can come after the visitor has moved on.
        if (!frame.isConnected) return clearTimeout(timer)
        new YT.Player(frame, {
          events: {
            onReady: ({ target }) => {
              clearTimeout(timer)
              reached.set(frame, target)
              resolve(target)
            },
            onError: ({ target }) => void refused.set(frame, target.getVideoUrl()),
          },
        })
      })
      .catch(reject)
  })
  player.catch(() => connections.delete(frame))
  connections.set(frame, player)
  return player
}
/** Pauses a playing video, or plays it on. */
export const pause = (frame: HTMLIFrameElement) =>
  connect(frame)
    .then((p) => (p.getPlayerState() === YT.PlayerState.PLAYING ? p.pauseVideo() : p.playVideo()))
    .catch(() => {})
/** What a player needs in its address to be controlled from this page. */
export const controlled = () => '&enablejsapi=1&origin=' + encodeURIComponent(location.origin)
