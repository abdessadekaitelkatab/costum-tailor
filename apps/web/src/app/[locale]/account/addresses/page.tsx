import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { deleteAddress } from '@/lib/actions/account';
import { AddressForm } from '@/components/address-form';

export default async function Addresses({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const { data } = await sb.from('addresses').select('*').order('created_at');
  return (
    <div>
      <h1 className="h-display text-4xl sm:text-5xl mb-8">{t('account.addresses')}</h1>
      <ul className="grid sm:grid-cols-2 gap-4">{data?.map((a) => (
        <li key={a.id} className="card p-5 text-sm">
          <p className="font-medium">{a.label || a.recipient} {a.is_default && <span className="badge ms-2">{t('account.defaultAddress')}</span>}</p>
          <p className="text-stone mt-1">{a.recipient}<br />{a.line1}{a.line2 && <>, {a.line2}</>}<br />{a.postal_code} {a.city}, {a.country}<br /><span dir="ltr">{a.phone}</span></p>
          <form action={deleteAddress} className="mt-3"><input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={a.id} /><button className="text-danger underline">{t('common.delete')}</button></form>
        </li>
      ))}</ul>
      <AddressForm locale={locale} />
    </div>
  );
}
