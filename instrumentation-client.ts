import { report } from './lib/diagnostics';

window.addEventListener('error', ({ error }) => {
  if (error instanceof TypeError) report('js.type');
  else if (error instanceof ReferenceError) report('js.reference');
  else if (error?.name === 'ChunkLoadError') report('js.chunk');
  else report('js.error');
});
window.addEventListener('unhandledrejection', () => report('js.rejection'));
