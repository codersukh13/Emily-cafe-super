import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Emily Cafe POS',
    short_name: 'Emily POS',
    description: 'Fast restaurant POS, Captain Mode, Kitchen KDS, and multi-branch ERP',
    start_url: '/login',
    display: 'standalone',
    background_color: '#FAF7F2',
    theme_color: '#2B1D14',
    icons: [
      {
        src: '/icons.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
      {
        src: '/favicon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
