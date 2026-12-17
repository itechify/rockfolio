import { channel, channels } from './channels'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import './app.css'

import('./main').catch(() => {
  document.title = channel.name + ' · Rockfolio'
  const panel = document.createElement('div')
  panel.className = 'startup'
  panel.setAttribute('role', 'alert')
  panel.innerHTML = `
    <img src="./icon.svg" width="64" alt="" />
    <strong>Rockfolio</strong>
    <p>We couldn’t load climbs from ${channel.name}. Check your connection and try again.</p>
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
})
