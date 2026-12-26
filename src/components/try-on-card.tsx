'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { makeT, type Locale } from '@ct/shared';
import { supabaseBrowser } from '@/lib/supabase/client';
import { deleteTryOn, listTryOns, pollTryOn, startTryOn, type TryOnView } from '@/lib/actions/tryon';

/** Shrinks a camera photo to at most 1600 px (JPEG) before it is uploaded. */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/jpeg', 0.88));
}

/** Staff: client photo + consent -> image of the client wearing the ordered suit. */
export function TryOnCard({ locale, orderId, customerId, canCreate }: { locale: Locale; orderId: string; customerId: string; canCreate: boolean }) {
  const t = makeT(locale);
  const [items, setItems] = useState<TryOnView[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => setItems(await listTryOns(orderId)), [orderId]);
  useEffect(() => { load(); }, [load]);
  // poll pending renders every 5 s
  useEffect(() => {
    const pending = items.filter((i) => i.status === 'pending');
    if (!pending.length) return;
    timer.current = setTimeout(async () => { await Promise.all(pending.map((p) => pollTryOn(p.id))); load(); }, 5000);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [items, load]);

  async function go() {
    const sb = supabaseBrowser(); if (!sb || !file) return;
    setBusy(true); setErr(null);
    try {
      const blob = await shrink(file);
      const path = `${customerId}/tryon/photo-${crypto.randomUUID()}.jpg`;
      const up = await sb.storage.from('private').upload(path, blob, { contentType: 'image/jpeg' });
      if (up.error) { setErr(`${t('common.error')} (${up.error.message})`); return; }
      const r = await startTryOn(locale, orderId, path, consent);
      if (r.error) setErr(r.error);
      setFile(null); setPreview(null); setConsent(false);
      await load();
    } finally { setBusy(false); }
  }

  return (
    <section className="card p-5 text-sm">
      <h2 className="label">{t('tryon.title')}</h2>
      <p className="text-stone mb-3">{t('tryon.lead')}</p>
      {canCreate && (
        <div className="space-y-3 border-b hairline pb-4 mb-4">
          <label className="btn btn-ghost btn-sm cursor-pointer">
            {file ? t('tryon.changePhoto') : t('tryon.takePhoto')}
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); setPreview(f ? URL.createObjectURL(f) : null); }} />
          </label>
          {preview && <img src={preview} alt="" className="w-32 aspect-[3/4] object-cover" />}
          <label className="flex gap-2 items-start text-xs"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-[#111]" />{t('tryon.consent')}</label>
          {err && <p className="text-danger text-xs" role="alert">{err}</p>}
          <button type="button" className="btn btn-primary btn-sm w-full" disabled={!file || !consent || busy} onClick={go}>{busy ? t('tryon.sending') : t('tryon.generate')}</button>
        </div>
      )}
      {items.length === 0 ? <p className="text-stone">{t('tryon.none')}</p> : (
        <ul className="grid grid-cols-2 gap-3">
          {items.map((i) => (
            <li key={i.id} className="space-y-1">
              <div className="aspect-[3/4] bg-[#EFEBE3] grid place-items-center overflow-hidden">
                {i.status === 'done' && i.resultUrl ? <a href={i.resultUrl} target="_blank" rel="noopener noreferrer"><img src={i.resultUrl} alt={t('tryon.result')} className="w-full h-full object-cover" /></a>
                  : i.status === 'pending' ? <span className="text-xs text-stone animate-pulse">{t('tryon.pending')}</span>
                  : <span className="text-xs text-danger p-2 text-center">{t('tryon.failed')} {i.error}</span>}
              </div>
              {canCreate && <button type="button" className="text-xs text-stone link-u" onClick={async () => { await deleteTryOn(i.id); load(); }}>{t('common.delete')}</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Client: finished renders of their own order. */
export function TryOnGallery({ locale, orderId }: { locale: Locale; orderId: string }) {
  const t = makeT(locale);
  const [items, setItems] = useState<TryOnView[]>([]);
  useEffect(() => { listTryOns(orderId).then((x) => setItems(x.filter((i) => i.status === 'done' && i.resultUrl))); }, [orderId]);
  if (!items.length) return null;
  return (
    <section className="mt-10">
      <h2 className="label">{t('tryon.yours')}</h2>
      <ul className="grid grid-cols-2 sm:grid-cols-3 gap-4">{items.map((i) => <li key={i.id}><a href={i.resultUrl!} target="_blank" rel="noopener noreferrer"><img src={i.resultUrl!} alt={t('tryon.result')} className="w-full aspect-[3/4] object-cover" /></a></li>)}</ul>
    </section>
  );
}
