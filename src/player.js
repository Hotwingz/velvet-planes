const trigger = document.querySelector('[data-play]')
const dialog = document.querySelector('dialog')
const video = dialog.querySelector('video')
if (dialog.showModal) {
  trigger.setAttribute('aria-haspopup', 'dialog')
  trigger.onclick = event => {
    event.preventDefault()
    dialog.showModal()
    video.src = trigger.href
    video.play().catch(() => { /* Native controls remain available. */ })
  }
  dialog.onclose = () => video.pause()
  dialog.onclick = event => {
    if (event.target === dialog) dialog.close()
  }
}
