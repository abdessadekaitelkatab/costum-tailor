'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { PHOTO_KINDS, formatDate, makeT, type Locale, type PhotoKind } from '@ct/shared';
import { supabaseBrowser } from '@/lib/supabase/client';
import { addPhoto, deletePhoto } from '@/lib/actions/stock';
import type { PhotoView } from '@/lib/photos';
import { toast, useConfirm } from './lux-ui';

/** Internal photos (client, fabric, fitting, finished garment...): taken with the phone or picked from the gallery. */
export function PhotoPanel({ locale, customerId, orderId, area, photos, defaultKind = 'other', viewerId, canDeleteAll }: {
  locale: Locale; customerId: string; orderId?: string; area?: 'admin' | 'workshop'; photos: PhotoView[]; defaultKind?: PhotoKind; viewerId: string; canDeleteAll: boolean;
}) {
  const t = makeT(locale);
  const router = useRouter();
  const [kind, setKind] = useState<PhotoKind>(defaultKind);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<PhotoView | null>(null);
  const [ask, dialog] = useConfirm({ confirm: t('photo.delete'), cancel: t('common.cancel') });
  async function upload(file: File | undefined) {
    if (!file) return;
    const sb = supabaseBrowser();
    const { data: { user } } = sb ? await sb.auth.getUser() : { data: { user: null } };
    if (!sb || !user) { toast(t('photo.error'), 'error'); return; }
    setBusy(true);
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
    const path = `${user.id}/photos/${customerId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage.from('private').upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (error) { setBusy(false); toast(t('photo.error'), 'error'); return; }
    const r = await addPhoto({ locale, customerId, orderId: orderId ?? null, path, kind, caption, area });
    setBusy(false);
    if (r.error) { toast(r.error, 'error'); await sb.storage.from('private').remove([path]); return; }
    setCaption('');
    router.refresh();
  }
  async function remove(p: PhotoView) {
    if (!(await ask({ title: t('photo.deleteConfirm'), danger: true }))) return;
    start(async () => {
      const r = await deletePhoto({ locale, id: p.id });
      if (r.error) toast(r.error, 'error'); else { setOpen(null); router.refresh(); }
    });
  }
  return (
    <section className="card p-5 text-sm">
      {dialog}
      <h2 className="label">{t('photo.title')}</h2>
      <p className="text-xs text-stone -mt-1 mb-3">{t('photo.lead')}</p>
      {photos.length ? (
        <ul className="grid grid-cols-3 gap-2">{photos.map((p) => (
          <li key={p.id}><button type="button" onClick={() => setOpen(p)} className="block w-full aspect-square overflow-hidden rounded-lg bg-[#EFEBE3] relative">
            {p.url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.url} alt={p.caption ?? t(`photo.kind_${p.kind as PhotoKind}`)} loading="lazy" className="w-full h-full object-cover" />}
            <span className="absolute bottom-1 start-1 rounded-full bg-ink/70 text-ivory text-[10px] px-2 py-0.5">{t(`photo.kind_${p.kind as PhotoKind}`)}</span>
          </button></li>
        ))}</ul>
      ) : <p className="text-stone">{t('photo.none')}</p>}
      <div className="border-t hairline mt-4 pt-3 grid grid-cols-2 gap-2">
        <select className="field !min-h-10" value={kind} onChange={(e) => setKind(e.target.value as PhotoKind)} aria-label={t('photo.kind')}>{PHOTO_KINDS.map((k) => <option key={k} value={k}>{t(`photo.kind_${k}`)}</option>)}</select>
        <input className="field !min-h-10" maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder={t('photo.caption')} aria-label={t('photo.caption')} />
        <label className={`col-span-2 btn btn-ghost btn-sm cursor-pointer ${busy ? 'opacity-60 pointer-events-none' : ''}`}>
          {busy ? t('photo.uploading') : `+ ${t('photo.add')}`}
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      {open && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-ink/85 flex items-center justify-center p-4" onClick={() => setOpen(null)}>
          <figure className="max-w-3xl w-full" onClick={(e) => e.stopPropagation()}>
            {open.url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={open.url} alt={open.caption ?? ''} className="max-h-[75vh] w-auto mx-auto rounded-lg" />}
            <figcaption className="text-ivory text-sm mt-3 flex flex-wrap items-center justify-between gap-3">
              <span>{t(`photo.kind_${open.kind as PhotoKind}`)}{open.caption ? ` · ${open.caption}` : ''} · {formatDate(open.created_at, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              <span className="flex gap-2">
                {(canDeleteAll || open.created_by === viewerId) && <button type="button" disabled={pending} onClick={() => void remove(open)} className="btn btn-sm bg-danger border-danger text-ivory">{t('photo.delete')}</button>}
                <button type="button" onClick={() => setOpen(null)} className="btn btn-sm border border-ivory/40 text-ivory">{t('nav.close')}</button>
              </span>
            </figcaption>
          </figure>
        </div>
      )}
    </section>
  );
}
