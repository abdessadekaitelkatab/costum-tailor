import type { MetadataRoute } from 'next';

/** Lets the platform be installed as an app (iPad / iPhone: Safari > Share > Add to Home Screen; Android / desktop Chrome: Install). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'COSTUM TAILOR',
    short_name: 'Costum Tailor',
    description: 'Gestion de l’atelier : clients, mesures, commandes, caisse.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#111111',
    theme_color: '#111111',
    icons: [
      { src: '/brand/app-192.png?v=2', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/app-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/brand/app-maskable-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
