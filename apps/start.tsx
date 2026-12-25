import {createRoot} from 'react-dom/client';
import type {ReactNode} from 'react';
import '@da-editor/kit/styles.css';

import './preview.css';

export function openEditor(render: () => Promise<ReactNode>) {
  const view = document.getElementById('app')!;
  render().then(node => createRoot(view).render(node)).catch(() => {
    view.textContent = 'This example could not open its local copy. Check browser storage or try a fresh browser profile. Your saved copy has been left in place.';
  });
}
