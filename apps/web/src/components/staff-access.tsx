'use client';
import { useState, useTransition } from 'react';
import { makeT, type Locale } from '@ct/shared';
import { forgetTempPassword, sendStaffReset } from '@/lib/actions/staff-account';
import { Icon } from './lux-icons';
import { toast, useConfirm } from './lux-ui';

/** Access block of a team member: login link, e-mail, first password (hidden until asked), reset e-mail. */
export function StaffAccess({ locale, userId, loginUrl, email, password, canForget }: { locale: Locale; userId: string; loginUrl: string; email: string; password: string | null; canForget: boolean }) {
  const t = makeT(locale);
  const [show, setShow] = useState(false);
  const [pending, start] = useTransition();
  const [ask, dialog] = useConfirm({ confirm: t('common.confirm'), cancel: t('common.cancel') });
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); toast(t('staff.copied')); } catch { toast(t('common.error'), 'error'); } };
  const all = [`${t('admin.staffLogin')}: ${loginUrl}`, `${t('common.email')}: ${email}`, ...(password ? [`${t('admin.staffTempPassword')}: ${password}`] : [])].join('\n');
  const row = 'flex flex-wrap items-center justify-between gap-3 py-3 border-b border-line last:border-0';
  return (
    <section className="card p-6">
      {dialog}
      <h2 className="font-serif text-[1.6rem] flex items-center gap-3"><Icon name="team" size={20} className="text-gold-dark" />{t('staff.access')}</h2>
      <div className="mt-3 text-sm">
        <div className={row}><span className="text-stone">{t('admin.staffLogin')}</span><span className="flex items-center gap-2 min-w-0"><a href={loginUrl} target="_blank" rel="noopener" className="link-u truncate" dir="ltr">{loginUrl}</a><CopyBtn onClick={() => copy(loginUrl)} label={t('staff.copy')} /></span></div>
        <div className={row}><span className="text-stone">{t('staff.loginEmail')}</span><span className="flex items-center gap-2 min-w-0"><span className="font-medium truncate" dir="ltr">{email}</span><CopyBtn onClick={() => copy(email)} label={t('staff.copy')} /></span></div>
        <div className={row}><span className="text-stone">{t('admin.staffTempPassword')}</span>
          {password ? (
            <span className="flex items-center gap-2"><span className="font-mono tracking-wider" dir="ltr">{show ? password : '••••••••••'}</span>
              <button type="button" onClick={() => setShow((x) => !x)} className="chip !h-7">{show ? t('staff.hide') : t('staff.show')}</button><CopyBtn onClick={() => copy(password)} label={t('staff.copy')} /></span>
          ) : <span className="text-stone text-xs max-w-xs text-end">{t('staff.noPassword')}</span>}
        </div>
      </div>
      {password && <p className="text-xs text-stone mt-2">{t('staff.passwordNote')}</p>}
      <div className="flex flex-wrap gap-2 mt-5">
        <button type="button" onClick={() => copy(all)} className="btn btn-primary btn-sm"><Icon name="check" size={15} />{t('staff.copyAll')}</button>
        <button type="button" disabled={pending} className="btn btn-ghost btn-sm" onClick={async () => {
          if (!(await ask({ title: t('staff.resetTitle'), body: t('staff.resetBody', { email }) }))) return;
          start(async () => { const r = await sendStaffReset(locale, userId); toast(r.ok ?? r.error ?? '', r.error ? 'error' : 'ok'); });
        }}>{t('staff.sendReset')}</button>
        {password && canForget && <button type="button" disabled={pending} className="btn btn-ghost btn-sm !text-danger" onClick={async () => {
          if (!(await ask({ title: t('staff.forgetTitle'), body: t('staff.forgetBody'), danger: true }))) return;
          start(async () => { const r = await forgetTempPassword(locale, userId); toast(r.ok ?? r.error ?? '', r.error ? 'error' : 'ok'); });
        }}>{t('staff.forget')}</button>}
      </div>
    </section>
  );
}
function CopyBtn({ onClick, label }: { onClick: () => void; label: string }) {
  return <button type="button" onClick={onClick} className="icon-btn !w-8 !h-8 text-stone hover:text-ink" aria-label={label} title={label}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8" /></svg></button>;
}
