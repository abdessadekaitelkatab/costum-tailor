'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatMoney, makeT, type Locale } from '@ct/shared';
import { removeOrderPiece, setItemPrice } from '@/lib/actions/order-pieces';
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

/** Price of one piece on the order page: shows when it was agreed with the client and lets staff change it. */
export function PiecePrice({ locale, orderId, itemId, unitPrice, quantity, catalogue, manual, editable }: { locale: Locale; orderId: string; itemId: string; unitPrice: number; quantity: number; catalogue: number | null; manual: boolean; editable: boolean }) {
  const t = makeT(locale);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(unitPrice));
  function save() {
    start(async () => {
      const r = await setItemPrice({ locale, orderId, itemId, price: value });
      if (r.error) toast(r.error, 'error');
      else { toast(r.ok ?? t('price.saved')); setOpen(false); router.refresh(); }
    });
  }
  return (
    <div className="text-xs text-end">
      {manual && catalogue !== null && <p className="text-gold-dark">{t('price.manual')} · <span className="text-stone">{t('price.catalogue', { price: formatMoney(catalogue * quantity, locale) })}</span></p>}
      {editable && !open && <button type="button" onClick={() => { setValue(String(unitPrice)); setOpen(true); }} className="mt-1 underline underline-offset-4 hover:no-underline">{t('price.edit')}</button>}
      {editable && open && (
        <div className="mt-2 flex flex-wrap items-end justify-end gap-2">
          <label className="text-start"><span className="label !mb-1">{quantity > 1 ? t('price.each') : t('price.agreed')}</span>
            <input inputMode="decimal" autoFocus className="field !min-h-10 w-36" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setOpen(false); }} />
          </label>
          <button type="button" className="btn btn-primary btn-sm" disabled={pending || !value.trim()} onClick={save}>{pending ? t('common.saving') : t('price.save')}</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => setOpen(false)}>{t('common.cancel')}</button>
        </div>
      )}
    </div>
  );
}
