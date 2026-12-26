import { render } from 'preact'

import { SitePage } from './page.tsx'

const root = document.getElementById('app')
if (root) render(<SitePage />, root)
