'use client';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { makeT, type Locale } from '@ct/shared';
import { removeOrderPiece } from '@/lib/actions/order-pieces';
import { toast, useConfirm } from './lux-ui';

/** "Retirer cette pièce": asks first, then the server removes the line and recalculates the order. */
export function RemovePieceButton({ locale, orderId, itemId, name }: { locale: Locale; orderId: string; itemId: string; name: string }) {
  const t = makeT(locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [ask, dialog] = useConfirm({ confirm: t('piece.remove'), cancel: t('common.cancel') });
  async function go() {
    if (!(await ask({ title: name, body: t('piece.removeConfirm'), danger: true }))) return;
    start(async () => {
      const fd = new FormData();
      fd.set('locale', locale); fd.set('order_id', orderId); fd.set('item_id', itemId);
      const r = await removeOrderPiece(undefined, fd);
      if (r?.error) toast(r.error, 'error');
      else { toast(r?.ok ?? t('piece.removed')); router.refresh(); }
    });
  }
  return (
    <>
      {dialog}
      <button type="button" onClick={go} disabled={pending} className="text-xs text-danger underline underline-offset-4 hover:no-underline disabled:opacity-50">{pending ? t('common.saving') : t('piece.remove')}</button>
    </>
  );
}
