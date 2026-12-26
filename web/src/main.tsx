import { createRoot } from 'react-dom/client'

import { Studio } from './app.tsx'
import { CatalogsOffer } from './blocks/catalogs-offer.tsx'

const root = document.getElementById('app')
if (root)
  createRoot(root).render(<Studio origin={location.origin} catalogsOffer={<CatalogsOffer />} />)
