import { makeT, type Locale } from '@ct/shared';
import { saveAddress } from '@/lib/actions/account';
import { ActionForm } from './forms';

export function AddressForm({ locale }: { locale: Locale }) {
  const tt = makeT(locale);
  return (
    <section className="mt-10 max-w-2xl">
      <h2 className="font-serif text-2xl">{tt('checkout.addAddress')}</h2>
      <ActionForm action={saveAddress} submit={tt('common.save')} pendingLabel={tt('common.saving')} className="mt-4 grid sm:grid-cols-2 gap-4" resetOnOk>
        <input type="hidden" name="locale" value={locale} />
        <div><label className="label">{tt('common.name')}</label><input name="recipient" required className="field" /></div>
        <div><label className="label">{tt('common.phone')}</label><input name="phone" type="tel" className="field" dir="ltr" /></div>
        <div className="sm:col-span-2"><label className="label">{tt('checkout.address')}</label><input name="line1" required className="field" /></div>
        <div className="sm:col-span-2"><input name="line2" className="field" aria-label="line 2" /></div>
        <div><label className="label">Ville / City</label><input name="city" required className="field" /></div>
        <div><label className="label">Code postal</label><input name="postal_code" className="field" dir="ltr" /></div>
        <input type="hidden" name="country" value="MA" />
        <label className="flex gap-2 items-center text-sm sm:col-span-2"><input type="checkbox" name="is_default" className="accent-[#111]" />{tt('account.defaultAddress')}</label>
      </ActionForm>
    </section>
  );
}
