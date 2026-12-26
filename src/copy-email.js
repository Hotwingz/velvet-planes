const box = document.querySelector('.contact-copy')
const button = box.querySelector('button')
const field = box.querySelector('input')
const statusText = box.querySelector('[role="status"]')
let timer

button.addEventListener('click', async () => {
  clearTimeout(timer)
  try {
    await navigator.clipboard.writeText(field.value)
    statusText.textContent = 'Email address copied.'
    timer = setTimeout(() => { statusText.textContent = '' }, 2200)
  } catch {
    field.hidden = false
    statusText.textContent = 'Copy manually with Ctrl+C, ⌘C or touch and hold the address.'
    field.focus()
    field.select()
    field.setSelectionRange(0, field.value.length)
  }
})
field.hidden = true
button.hidden = false
