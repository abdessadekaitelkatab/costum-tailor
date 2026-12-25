import { makeT, type Locale } from '@ct/shared';
import { updateClient } from '@/lib/actions/admin';
import { ActionForm } from './forms';
import { H } from './admin-bits';

/** Name / phone of any client (e-mail too for a shop client without an account: an account's e-mail is its login). */
export function ClientEditForm({ locale, customer, orderId, notes, idPrefix = 'ce' }: {
  locale: Locale; customer: { id: string; full_name: string | null; email: string | null; phone: string | null; is_walk_in?: boolean | null };
  orderId?: string; notes?: string | null; idPrefix?: string;
}) {
  const t = makeT(locale);
  const id = (k: string) => `${idPrefix}-${k}`;
  const walkIn = customer.is_walk_in !== false;
  return (
    <ActionForm action={updateClient} submit={t('common.save')} pendingLabel={t('common.saving')} className="mt-4 space-y-4" draft={{ id: `client-edit:${customer.id}`, label: t('edit.client'), detail: customer.full_name ?? undefined }}>
      <H locale={locale} /><input type="hidden" name="customer_id" value={customer.id} />
      {orderId && <input type="hidden" name="order_id" value={orderId} />}
      <div><label className="label" htmlFor={id('name')}>{t('shop.fullName')}</label><input id={id('name')} name="full_name" required maxLength={120} defaultValue={customer.full_name ?? ''} className="field" /></div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div><label className="label" htmlFor={id('phone')}>{t('common.phone')}</label><input id={id('phone')} name="phone" type="tel" maxLength={40} defaultValue={customer.phone ?? ''} className="field" dir="ltr" /></div>
        <div><label className="label" htmlFor={id('email')}>{t('common.email')}</label>
          {walkIn
            ? <input id={id('email')} name="email" type="email" maxLength={160} defaultValue={customer.email ?? ''} className="field" dir="ltr" />
            : <><input id={id('email')} type="email" value={customer.email ?? ''} readOnly disabled className="field opacity-70" dir="ltr" aria-describedby={id('email-h')} /><input type="hidden" name="email" value={customer.email ?? ''} />
              <p id={id('email-h')} className="text-xs text-stone mt-1">{t('edit.emailLocked')}</p></>}
        </div>
      </div>
      {notes !== undefined && <div><label className="label" htmlFor={id('notes')}>{t('shop.notes')}</label><textarea id={id('notes')} name="notes" maxLength={2000} defaultValue={notes ?? ''} className="field min-h-20" /></div>}
      <p className="text-xs text-stone">{t('edit.clientLead')}</p>
    </ActionForm>
  );
}
