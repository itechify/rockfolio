import { channel, channels } from './channels'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import './app.css'

// A connection that stalls never fails. Offer the same ways on while the climbs may still come.
const late = setTimeout(
  () =>
    offer('status', `Climbs from ${channel.name} are taking a while. They open here once they arrive.`),
  12000,
)
import('./main').then(
  () => clearTimeout(late),
  () => {
    clearTimeout(late)
    offer('alert', `We couldn’t load climbs from ${channel.name}. Check your connection and try again.`)
  },
)
function offer(role: 'status' | 'alert', text: string) {
  document.title = channel.name + ' · Rockfolio'
  const panel = document.createElement('div')
  panel.className = 'startup'
  panel.setAttribute('role', role)
  panel.innerHTML = `
    <img src="./icon.svg" width="64" alt="" />
    <strong>Rockfolio</strong>
    <p>${text}</p>
    <button>Try again</button>
    <p>Or explore another channel</p>
  `
  panel.querySelector('button')!.onclick = () => location.reload()
  for (const profile of channels) {
    if (profile === channel) continue
    const link = document.createElement('a')
    link.href = '?channel=' + profile.key
    link.textContent = profile.name
    panel.append(link)
  }
  document.getElementById('root')!.replaceChildren(panel)
}
