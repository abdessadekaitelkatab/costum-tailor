'use client';
/** On the sign-in page (where sign-out lands): the clients' data kept for offline mode is erased from the device.
 *  Orders typed offline and not sent yet stay, so they are not lost; they are sent after the next sign-in. */
import { useEffect } from 'react';
import { clearSnapshot } from '@/lib/offline/db';

export function OfflineWipe() {
  useEffect(() => { void clearSnapshot(); }, []);
  return null;
}
