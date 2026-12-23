'use client';

import { useEffect } from 'react';
import { report } from '@/lib/diagnostics';

export default function GlobalError({ reset }: { reset: () => void }) {
  useEffect(() => { report('react.render'); }, []);
  return (
    <html lang="en">
      <body>
        <p>The bookclub page couldn’t load.</p>
        <button onClick={reset}>Try again</button>
      </body>
    </html>
  );
}
