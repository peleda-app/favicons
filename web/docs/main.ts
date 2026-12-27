import { showStars } from './stars.ts'

for (const block of document.querySelectorAll<HTMLElement>('.code')) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'Copy'
  let timer: ReturnType<typeof setTimeout>
  button.addEventListener('click', async () => {
    const text = block.querySelector('code')?.textContent ?? ''
    const done = await navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    )
    button.textContent = done ? 'Copied' : 'Failed'
    clearTimeout(timer)
    timer = setTimeout(() => (button.textContent = 'Copy'), 1500)
  })
  block.append(button)
}

document
  .querySelector<HTMLElement>('aside.docs-side [aria-current]')
  ?.scrollIntoView({ block: 'nearest' })

const badge = document.querySelector<HTMLElement>('[data-slot="star-count"]')
if (badge) void showStars(badge, fetch)
