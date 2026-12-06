-- Workshop order details: fitting and due date/time on each order, the advance taken at the counter,
-- a private link so the client can open the receipt without an account, and the full tailoring
-- option set (jacket, trousers, waistcoat) used by the in-shop configurator.

-- ---------- schedule + receipt link ----------
alter table public.orders add column if not exists fitting_at timestamptz;
alter table public.orders add column if not exists due_at timestamptz;
alter table public.orders add column if not exists receipt_token text;
update public.orders set receipt_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') where receipt_token is null;
alter table public.orders alter column receipt_token set default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
alter table public.orders alter column receipt_token set not null;
create unique index if not exists orders_receipt_token_uidx on public.orders(receipt_token);

-- ---------- options ----------
insert into public.customization_options(code, part, name, input_type, required, sort) values
 ('jacket_fit','jacket','{"fr":"Coupe de la veste","ar":"قصة السترة","en":"Jacket fit"}','single',true,5),
 ('shoulder','jacket','{"fr":"Épaule","ar":"الكتف","en":"Shoulder"}','single',true,8),
 ('jacket_closure','jacket','{"fr":"Boutonnage","ar":"نوع الإغلاق","en":"Closure"}','single',true,10),
 ('jacket_buttons','jacket','{"fr":"Boutons","ar":"عدد الأزرار","en":"Buttons"}','single',true,20),
 ('lapel','jacket','{"fr":"Revers","ar":"الياقة","en":"Lapel"}','single',true,30),
 ('lapel_width','jacket','{"fr":"Largeur du revers","ar":"عرض الياقة","en":"Lapel width"}','single',true,32),
 ('lapel_buttonhole','jacket','{"fr":"Boutonnière du revers","ar":"عروة الياقة","en":"Lapel buttonhole"}','single',true,34),
 ('pockets','jacket','{"fr":"Poches","ar":"الجيوب","en":"Pockets"}','single',true,40),
 ('ticket_pocket','jacket','{"fr":"Poche ticket","ar":"جيب التذكرة","en":"Ticket pocket"}','single',true,42),
 ('chest_pocket','jacket','{"fr":"Poche poitrine","ar":"جيب الصدر","en":"Chest pocket"}','single',true,44),
 ('vent','jacket','{"fr":"Fentes","ar":"الفتحة الخلفية","en":"Vents"}','single',true,50),
 ('button_style','jacket','{"fr":"Matière des boutons","ar":"نوع الأزرار","en":"Button material"}','single',true,60),
 ('sleeve_detail','jacket','{"fr":"Boutons de manche","ar":"أزرار الكم","en":"Sleeve buttons"}','single',true,70),
 ('lining_type','jacket','{"fr":"Doublure (construction)","ar":"نوع البطانة","en":"Lining type"}','single',true,78),
 ('lining','jacket','{"fr":"Couleur de doublure","ar":"لون البطانة","en":"Lining colour"}','single',true,80),
 ('pick_stitch','jacket','{"fr":"Surpiqûre main","ar":"خياطة يدوية ظاهرة","en":"Pick stitching"}','single',true,85),
 ('trouser_fit','trousers','{"fr":"Coupe du pantalon","ar":"قصة السروال","en":"Trouser fit"}','single',true,110),
 ('trouser_front','trousers','{"fr":"Plis","ar":"الثنيات","en":"Pleats"}','single',true,120),
 ('trouser_front_pocket','trousers','{"fr":"Poche devant","ar":"الجيب الأمامي","en":"Front pockets"}','single',true,122),
 ('trouser_back_pocket','trousers','{"fr":"Poche derrière","ar":"الجيب الخلفي","en":"Back pockets"}','single',true,125),
 ('trouser_hem','trousers','{"fr":"Bas","ar":"الحاشية","en":"Hem"}','single',true,130),
 ('trouser_lining','trousers','{"fr":"Doublure","ar":"البطانة","en":"Lining"}','single',true,135),
 ('trouser_waistband','trousers','{"fr":"Ceinture","ar":"الحزام","en":"Waistband"}','single',true,140),
 ('trouser_closure','trousers','{"fr":"Braguette","ar":"السحاب","en":"Fly"}','single',true,145),
 ('waistcoat_style','waistcoat','{"fr":"Boutonnage du gilet","ar":"أزرار الصدرية","en":"Waistcoat buttons"}','single',true,150),
 ('waistcoat_lapel','waistcoat','{"fr":"Revers du gilet","ar":"ياقة الصدرية","en":"Waistcoat lapel"}','single',true,152),
 ('waistcoat_pockets','waistcoat','{"fr":"Poches du gilet","ar":"جيوب الصدرية","en":"Waistcoat pockets"}','single',true,154),
 ('waistcoat_back','waistcoat','{"fr":"Dos du gilet","ar":"ظهر الصدرية","en":"Waistcoat back"}','single',true,156)
on conflict (code) do update set part = excluded.part, name = excluded.name, input_type = excluded.input_type,
  required = excluded.required, sort = excluded.sort, active = true;

with v(opt, code, name, is_default, sort) as (values
 ('jacket_fit','slim','{"fr":"Ajustée","ar":"ضيقة","en":"Slim"}',false,1),
 ('jacket_fit','regular','{"fr":"Classique","ar":"عادية","en":"Regular"}',true,2),
 ('jacket_fit','comfort','{"fr":"Confort","ar":"مريحة","en":"Comfort"}',false,3),
 ('shoulder','natural','{"fr":"Naturelle (sans épaulette)","ar":"طبيعي","en":"Natural"}',false,1),
 ('shoulder','structured','{"fr":"Structurée","ar":"مُهيكل","en":"Structured"}',true,2),
 ('shoulder','roped','{"fr":"Montée (cigarette)","ar":"مرتفع","en":"Roped"}',false,3),
 ('jacket_closure','single_breasted','{"fr":"Droit","ar":"صف واحد","en":"Single-breasted"}',true,1),
 ('jacket_closure','double_breasted','{"fr":"Croisé","ar":"صفان","en":"Double-breasted"}',false,2),
 ('jacket_buttons','one','{"fr":"1 bouton","ar":"زر واحد","en":"1 button"}',false,1),
 ('jacket_buttons','two','{"fr":"2 boutons","ar":"زران","en":"2 buttons"}',true,2),
 ('jacket_buttons','three_roll_two','{"fr":"3 boutons roulé 2","ar":"3 أزرار (يُغلق 2)","en":"3-roll-2"}',false,3),
 ('jacket_buttons','three','{"fr":"3 boutons","ar":"ثلاثة أزرار","en":"3 buttons"}',false,4),
 ('jacket_buttons','four','{"fr":"4 boutons","ar":"4 أزرار","en":"4 buttons"}',false,5),
 ('jacket_buttons','db_four_one','{"fr":"Croisé 4 boutons, 1 fermé","ar":"صفان 4 أزرار (زر واحد يُغلق)","en":"DB 4 buttons, 1 to close"}',false,10),
 ('jacket_buttons','db_four_two','{"fr":"Croisé 4 boutons, 2 fermés","ar":"صفان 4 أزرار (زران يُغلقان)","en":"DB 4 buttons, 2 to close"}',false,11),
 ('jacket_buttons','db_six_one','{"fr":"Croisé 6 boutons, 1 fermé","ar":"صفان 6 أزرار (زر واحد يُغلق)","en":"DB 6 buttons, 1 to close"}',false,12),
 ('jacket_buttons','db_six_two','{"fr":"Croisé 6 boutons, 2 fermés","ar":"صفان 6 أزرار (زران يُغلقان)","en":"DB 6 buttons, 2 to close"}',false,13),
 ('lapel','notch','{"fr":"Cran droit","ar":"ياقة مسننة","en":"Notch"}',true,1),
 ('lapel','peak','{"fr":"Cran aigu","ar":"ياقة مدببة","en":"Peak"}',false,2),
 ('lapel','shawl','{"fr":"Col châle","ar":"ياقة شال","en":"Shawl"}',false,3),
 ('lapel','low_notch','{"fr":"Cran bas","ar":"ياقة مسننة منخفضة","en":"Low notch"}',false,4),
 ('lapel','mandarin','{"fr":"Col Mao","ar":"ياقة ماندرين","en":"Mandarin collar"}',false,5),
 ('lapel_width','narrow','{"fr":"Étroit (6 cm)","ar":"ضيقة (6 سم)","en":"Narrow (6 cm)"}',false,1),
 ('lapel_width','standard','{"fr":"Standard (8 cm)","ar":"عادية (8 سم)","en":"Standard (8 cm)"}',true,2),
 ('lapel_width','wide','{"fr":"Large (10 cm)","ar":"عريضة (10 سم)","en":"Wide (10 cm)"}',false,3),
 ('lapel_buttonhole','standard','{"fr":"Classique","ar":"عادية","en":"Standard"}',true,1),
 ('lapel_buttonhole','milanese','{"fr":"Milanaise (à la main)","ar":"ميلانية يدوية","en":"Milanese (hand-sewn)"}',false,2),
 ('lapel_buttonhole','contrast','{"fr":"Fil contrasté","ar":"خيط متباين","en":"Contrast thread"}',false,3),
 ('lapel_buttonhole','none','{"fr":"Sans","ar":"بدون","en":"None"}',false,4),
 ('pockets','straight','{"fr":"Droites à rabat","ar":"مستقيمة بغطاء","en":"Straight with flap"}',true,1),
 ('pockets','jetted','{"fr":"Passepoilées (sans rabat)","ar":"مخفية بدون غطاء","en":"Jetted"}',false,2),
 ('pockets','slanted','{"fr":"En biais à rabat","ar":"مائلة بغطاء","en":"Slanted with flap"}',false,3),
 ('pockets','patch','{"fr":"Plaquées","ar":"خارجية","en":"Patch"}',false,4),
 ('ticket_pocket','none','{"fr":"Sans","ar":"بدون","en":"None"}',true,1),
 ('ticket_pocket','ticket','{"fr":"Avec poche ticket","ar":"مع جيب التذكرة","en":"With ticket pocket"}',false,2),
 ('chest_pocket','welt','{"fr":"Classique","ar":"عادي","en":"Welt"}',true,1),
 ('chest_pocket','boat','{"fr":"Barchetta (arrondie)","ar":"بارشيتا","en":"Barchetta"}',false,2),
 ('chest_pocket','patch','{"fr":"Plaquée","ar":"خارجي","en":"Patch"}',false,3),
 ('chest_pocket','none','{"fr":"Sans","ar":"بدون","en":"None"}',false,4),
 ('vent','none','{"fr":"Sans fente","ar":"بدون فتحة","en":"No vent"}',false,1),
 ('vent','single','{"fr":"1 fente","ar":"فتحة واحدة","en":"1 vent"}',false,2),
 ('vent','double','{"fr":"2 fentes","ar":"فتحتان","en":"2 vents"}',true,3),
 ('button_style','horn','{"fr":"Corne","ar":"قرن","en":"Horn"}',true,1),
 ('button_style','corozo','{"fr":"Corozo","ar":"كوروزو","en":"Corozo"}',false,2),
 ('button_style','metal','{"fr":"Métal doré","ar":"معدن ذهبي","en":"Gold metal"}',false,3),
 ('button_style','covered','{"fr":"Recouverts de tissu","ar":"مغطاة بالثوب","en":"Fabric covered"}',false,4),
 ('sleeve_detail','four_kissing','{"fr":"4 boutons chevauchés","ar":"4 أزرار متداخلة","en":"4 kissing buttons"}',true,1),
 ('sleeve_detail','four_working','{"fr":"4 boutonnières fonctionnelles","ar":"4 عراوي حقيقية","en":"4 working buttonholes"}',false,2),
 ('sleeve_detail','three','{"fr":"3 boutons","ar":"3 أزرار","en":"3 buttons"}',false,3),
 ('sleeve_detail','two','{"fr":"2 boutons","ar":"زران","en":"2 buttons"}',false,4),
 ('lining_type','full','{"fr":"Doublure complète","ar":"بطانة كاملة","en":"Full lining"}',true,1),
 ('lining_type','half','{"fr":"Demi-doublure","ar":"نصف بطانة","en":"Half lining"}',false,2),
 ('lining_type','unlined','{"fr":"Sans doublure","ar":"بدون بطانة","en":"Unlined"}',false,3),
 ('lining','matching','{"fr":"Assortie au tissu","ar":"متناسقة","en":"Matching"}',true,1),
 ('lining','contrast_gold','{"fr":"Champagne","ar":"شامبانيا","en":"Champagne"}',false,2),
 ('lining','paisley','{"fr":"Paisley bordeaux","ar":"بيزلي","en":"Burgundy paisley"}',false,3),
 ('lining','black','{"fr":"Noir","ar":"أسود","en":"Black"}',false,4),
 ('lining','navy','{"fr":"Marine","ar":"كحلي","en":"Navy"}',false,5),
 ('pick_stitch','none','{"fr":"Sans","ar":"بدون","en":"None"}',true,1),
 ('pick_stitch','hand','{"fr":"Surpiqûre main sur revers et poches","ar":"خياطة يدوية على الياقة والجيوب","en":"Hand pick stitching"}',false,2),
 ('trouser_fit','slim','{"fr":"Ajustée","ar":"ضيقة","en":"Slim fit"}',false,1),
 ('trouser_fit','regular','{"fr":"Classique","ar":"عادية","en":"Regular fit"}',true,2),
 ('trouser_fit','relaxed','{"fr":"Ample","ar":"واسعة","en":"Relaxed fit"}',false,3),
 ('trouser_fit','wide','{"fr":"Jambe large","ar":"ساق واسعة","en":"Wide leg"}',false,4),
 ('trouser_front','flat','{"fr":"Sans pli","ar":"بدون ثنية","en":"Flat front"}',true,1),
 ('trouser_front','single_pleat','{"fr":"Un pli","ar":"ثنية واحدة","en":"Single pleat"}',false,2),
 ('trouser_front','double_pleat','{"fr":"Deux plis","ar":"ثنيتان","en":"Double pleat"}',false,3),
 ('trouser_front_pocket','slanted','{"fr":"Italienne (en biais)","ar":"مائلة","en":"Slanted"}',true,1),
 ('trouser_front_pocket','american','{"fr":"Américaine","ar":"أمريكية","en":"American"}',false,2),
 ('trouser_front_pocket','straight','{"fr":"Droite (dans la couture)","ar":"مستقيمة في الخياطة","en":"Side seam"}',false,3),
 ('trouser_back_pocket','none','{"fr":"Sans poche","ar":"بدون جيب","en":"None"}',false,1),
 ('trouser_back_pocket','one','{"fr":"1 poche passepoilée à bouton","ar":"جيب واحد بزر","en":"1 jetted with button"}',false,2),
 ('trouser_back_pocket','two','{"fr":"2 poches passepoilées à bouton","ar":"جيبان بزر","en":"2 jetted with button"}',true,3),
 ('trouser_back_pocket','two_flap','{"fr":"2 poches à rabat","ar":"جيبان بغطاء","en":"2 with flap"}',false,4),
 ('trouser_hem','plain','{"fr":"Sans revers","ar":"بدون ثنية","en":"Plain hem"}',true,1),
 ('trouser_hem','cuffed','{"fr":"Avec revers (4 cm)","ar":"بثنية (4 سم)","en":"Turn-up (4 cm)"}',false,2),
 ('trouser_lining','none','{"fr":"Sans doublure","ar":"بدون بطانة","en":"Unlined"}',false,1),
 ('trouser_lining','knee','{"fr":"Doublure jusqu''au genou","ar":"بطانة حتى الركبة","en":"Lined to the knee"}',true,2),
 ('trouser_lining','full','{"fr":"Avec doublure complète","ar":"بطانة كاملة","en":"Fully lined"}',false,3),
 ('trouser_waistband','belt_loops','{"fr":"Passants de ceinture","ar":"حلقات الحزام","en":"Belt loops"}',true,1),
 ('trouser_waistband','side_adjusters','{"fr":"Pattes de serrage","ar":"مشابك جانبية","en":"Side adjusters"}',false,2),
 ('trouser_waistband','extended_tab','{"fr":"Patte prolongée","ar":"لسان ممتد","en":"Extended tab"}',false,3),
 ('trouser_waistband','braces','{"fr":"Boutons de bretelles","ar":"أزرار الحمالات","en":"Braces buttons"}',false,4),
 ('trouser_closure','zip','{"fr":"Fermeture éclair","ar":"سحاب","en":"Zip"}',true,1),
 ('trouser_closure','buttons','{"fr":"Boutons","ar":"أزرار","en":"Buttons"}',false,2),
 ('waistcoat_style','single_4','{"fr":"Droit, 4 boutons","ar":"صف واحد، 4 أزرار","en":"Single-breasted, 4 buttons"}',false,1),
 ('waistcoat_style','single_5','{"fr":"Droit, 5 boutons","ar":"صف واحد، 5 أزرار","en":"Single-breasted, 5 buttons"}',true,2),
 ('waistcoat_style','single_6','{"fr":"Droit, 6 boutons","ar":"صف واحد، 6 أزرار","en":"Single-breasted, 6 buttons"}',false,3),
 ('waistcoat_style','double_6','{"fr":"Croisé, 6 boutons","ar":"صفان، 6 أزرار","en":"Double-breasted, 6 buttons"}',false,4),
 ('waistcoat_style','double_8','{"fr":"Croisé, 8 boutons","ar":"صفان، 8 أزرار","en":"Double-breasted, 8 buttons"}',false,5),
 ('waistcoat_lapel','none','{"fr":"Sans revers","ar":"بدون ياقة","en":"No lapel"}',true,1),
 ('waistcoat_lapel','notch','{"fr":"Revers cranté","ar":"ياقة مسننة","en":"Notch lapel"}',false,2),
 ('waistcoat_lapel','shawl','{"fr":"Col châle","ar":"ياقة شال","en":"Shawl lapel"}',false,3),
 ('waistcoat_pockets','two','{"fr":"2 poches","ar":"جيبان","en":"2 pockets"}',true,1),
 ('waistcoat_pockets','three','{"fr":"3 poches (avec poitrine)","ar":"3 جيوب","en":"3 pockets"}',false,2),
 ('waistcoat_pockets','four','{"fr":"4 poches","ar":"4 جيوب","en":"4 pockets"}',false,3),
 ('waistcoat_back','lining','{"fr":"Dos en doublure","ar":"ظهر من البطانة","en":"Lining back"}',true,1),
 ('waistcoat_back','lining_strap','{"fr":"Dos doublure avec martingale","ar":"ظهر بطانة مع حزام","en":"Lining back with strap"}',false,2),
 ('waistcoat_back','fabric','{"fr":"Dos en tissu","ar":"ظهر من القماش","en":"Fabric back"}',false,3)
)
insert into public.customization_values(option_id, code, name, is_default, sort)
select o.id, v.code, v.name::jsonb, v.is_default, v.sort from v join public.customization_options o on o.code = v.opt
on conflict (option_id, code) do update set name = excluded.name, is_default = excluded.is_default, sort = excluded.sort, active = true;

-- half lining moved to lining_type
update public.customization_values cv set active = false, is_default = false
  from public.customization_options o where o.id = cv.option_id and o.code = 'lining' and cv.code = 'half';

-- link every option to the house models that have that garment part
insert into public.product_customization_options(product_id, option_id, sort)
select pr.id, o.id, o.sort from public.products pr
join public.customization_options o on o.part = any(pr.parts) and o.active
where pr.sort > 100 and not pr.is_demo
on conflict (product_id, option_id) do update set sort = excluded.sort;

-- the button count must match the closure (single vs double-breasted): checked on the server
create or replace function public.check_button_closure(p_values uuid[]) returns void
language plpgsql stable security definer set search_path = public as $$
declare v_closure text; v_buttons text;
begin
  select cv.code into v_closure from public.customization_values cv join public.customization_options o on o.id = cv.option_id
   where o.code = 'jacket_closure' and cv.id = any(p_values);
  select cv.code into v_buttons from public.customization_values cv join public.customization_options o on o.id = cv.option_id
   where o.code = 'jacket_buttons' and cv.id = any(p_values);
  if v_closure is null or v_buttons is null then return; end if;
  if (v_closure = 'double_breasted') <> (v_buttons like 'db\_%') then
    raise exception 'invalid_buttons' using errcode = '22023';
  end if;
end $$;
revoke execute on function public.check_button_closure(uuid[]) from public, anon, authenticated;

-- ---------- staff order: + fitting / due date-time and the advance taken at the counter ----------
drop function if exists public.staff_place_order(uuid, jsonb, text, text, text, text, text, text);
create or replace function public.staff_place_order(
  p_customer uuid,
  p_items jsonb,
  p_payment_method text default 'in_store',
  p_notes text default null,
  p_locale text default 'fr',
  p_delivery_method text default 'pickup',
  p_delivery_address text default null,
  p_delivery_city text default null,
  p_fitting_at timestamptz default null,
  p_due_at timestamptz default null,
  p_advance numeric default 0
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; v_order uuid; v_fee numeric; v_total numeric; v_pct numeric; it jsonb;
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = p_customer and role = 'customer') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_delivery_method not in ('pickup','delivery') then raise exception 'invalid_delivery' using errcode = '22023'; end if;
  if p_delivery_method = 'delivery' and (nullif(btrim(coalesce(p_delivery_address, '')), '') is null or nullif(btrim(coalesce(p_delivery_city, '')), '') is null) then
    raise exception 'invalid_address' using errcode = '22023';
  end if;
  if p_fitting_at is not null and p_due_at is not null and p_due_at < p_fitting_at then
    raise exception 'invalid_schedule' using errcode = '22023';
  end if;
  if coalesce(p_advance, 0) < 0 then raise exception 'invalid_amount' using errcode = '22023'; end if;
  if coalesce(p_advance, 0) > 0 and not public.has_permission('payments.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    perform public.check_button_closure(array(select x::uuid from jsonb_array_elements_text(coalesce(it->'selections'->'values', '[]'::jsonb)) x));
  end loop;

  r := public.place_order_for(p_customer, p_items, 'pickup', null, p_payment_method, p_notes, p_locale);
  v_order := (r->>'order_id')::uuid;
  update public.production_status_history set changed_by = auth.uid() where order_id = v_order and from_status is null;
  if p_delivery_method = 'delivery' then
    v_fee := coalesce((public.setting('delivery_fee')->>'amount')::numeric, 0);
    v_pct := coalesce((public.setting('deposit')->>'percent')::numeric, 50);
    update public.orders set
      delivery_method = 'delivery',
      delivery_address = jsonb_build_object('recipient', (select full_name from public.profiles where id = p_customer),
                                            'phone', (select phone from public.profiles where id = p_customer),
                                            'line1', left(btrim(p_delivery_address), 300), 'city', left(btrim(p_delivery_city), 80), 'country', 'MA'),
      delivery_fee = v_fee, total = subtotal + v_fee, deposit_required = round((subtotal + v_fee) * v_pct / 100, 2)
    where id = v_order returning total into v_total;
    r := r || jsonb_build_object('total', v_total, 'deposit_required', round(v_total * v_pct / 100, 2));
  end if;

  update public.orders set fitting_at = p_fitting_at, due_at = p_due_at,
    estimated_completion = coalesce((p_due_at at time zone 'Africa/Casablanca')::date, estimated_completion)
  where id = v_order returning total into v_total;
  if p_fitting_at is not null then
    insert into public.appointments(customer_id, order_id, kind, starts_at, ends_at, status, staff_id)
    values (p_customer, v_order, 'fitting', p_fitting_at, p_fitting_at + interval '30 minutes', 'confirmed', auth.uid())
    on conflict do nothing;   -- the slot may already be taken by another client: the date stays on the order
  end if;
  if coalesce(p_advance, 0) > 0 then
    if p_advance > v_total then raise exception 'amount_exceeds_balance' using errcode = '22023'; end if;
    perform public.record_payment(v_order, case when p_advance >= v_total then 'full' else 'deposit' end,
                                  p_payment_method, p_advance, null, 'Avance à la commande');
  end if;
  return r || jsonb_build_object('receipt_token', (select receipt_token from public.orders where id = v_order));
end $$;

-- staff change the fitting / due date-time later
create or replace function public.set_order_schedule(p_order uuid, p_fitting_at timestamptz, p_due_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_fitting_at is not null and p_due_at is not null and p_due_at < p_fitting_at then
    raise exception 'invalid_schedule' using errcode = '22023';
  end if;
  update public.orders set fitting_at = p_fitting_at, due_at = p_due_at,
    estimated_completion = coalesce((p_due_at at time zone 'Africa/Casablanca')::date, estimated_completion)
  where id = p_order;
  if p_fitting_at is distinct from o.fitting_at then
    update public.appointments set status = 'cancelled'
     where order_id = p_order and kind = 'fitting' and status in ('booked','confirmed') and starts_at = o.fitting_at;
    if p_fitting_at is not null then
      insert into public.appointments(customer_id, order_id, kind, starts_at, ends_at, status, staff_id)
      values (o.customer_id, p_order, 'fitting', p_fitting_at, p_fitting_at + interval '30 minutes', 'confirmed', auth.uid())
      on conflict do nothing;
    end if;
  end if;
end $$;

-- receipt data by its private link (the client opens it from WhatsApp, no account needed)
create or replace function public.order_receipt(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order', jsonb_build_object('id', o.id, 'order_number', o.order_number, 'created_at', o.created_at, 'fitting_at', o.fitting_at,
      'due_at', o.due_at, 'estimated_completion', o.estimated_completion, 'subtotal', o.subtotal, 'discount', o.discount,
      'delivery_fee', o.delivery_fee, 'total', o.total, 'paid', o.amount_paid - o.amount_refunded,
      'payment_method', o.payment_method, 'delivery_method', o.delivery_method, 'delivery_address', o.delivery_address,
      'customer_notes', o.customer_notes, 'status', o.status),
    'customer', jsonb_build_object('full_name', p.full_name, 'phone', p.phone, 'email', p.email,
      'claim_code', case when p.is_walk_in then p.claim_code end),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'product', i.product_snapshot->'name', 'parts', i.product_snapshot->'parts', 'fabric', i.fabric_snapshot->'name',
        'sku', i.fabric_snapshot->>'sku', 'quantity', i.quantity, 'line_total', i.line_total,
        'profile', (select s.profile_name from public.order_measurement_snapshots s where s.order_item_id = i.id limit 1),
        'details', coalesce((select jsonb_agg(jsonb_build_object('part', coalesce(co.part, 'extras'), 'option', c.option_name,
              'value', c.value_name, 'text', c.text_value) order by coalesce(co.sort, 999))
            from public.order_customizations c left join public.customization_options co on co.code = c.option_code
           where c.order_item_id = i.id), '[]'::jsonb)) order by i.created_at)
      from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'company', coalesce(public.setting('company'), '{}'::jsonb),
    'contact', coalesce(public.setting('contact'), '{}'::jsonb))
  from public.orders o join public.profiles p on p.id = o.customer_id
  where o.receipt_token = p_token and length(p_token) >= 32;
$$;

revoke execute on function public.staff_place_order(uuid, jsonb, text, text, text, text, text, text, timestamptz, timestamptz, numeric) from public, anon;
grant execute on function public.staff_place_order(uuid, jsonb, text, text, text, text, text, text, timestamptz, timestamptz, numeric) to authenticated;
revoke execute on function public.set_order_schedule(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.set_order_schedule(uuid, timestamptz, timestamptz) to authenticated;
revoke execute on function public.order_receipt(text) from public;
grant execute on function public.order_receipt(text) to anon, authenticated;
