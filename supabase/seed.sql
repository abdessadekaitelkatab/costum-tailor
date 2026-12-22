-- COSTUM TAILOR · reference configuration (not inventory). Safe to re-run.
insert into public.roles(code, name, is_staff, rank) values
 ('customer',         '{"fr":"Client","ar":"زبون","en":"Customer"}', false, 0),
 ('support',          '{"fr":"Service client","ar":"خدمة العملاء","en":"Customer support"}', true, 10),
 ('tailor',           '{"fr":"Tailleur","ar":"خياط","en":"Tailor"}', true, 20),
 ('workshop_manager', '{"fr":"Chef d''atelier","ar":"رئيس الورشة","en":"Workshop manager"}', true, 30),
 ('admin',            '{"fr":"Administrateur","ar":"مسؤول","en":"Admin"}', true, 40),
 ('super_admin',      '{"fr":"Super administrateur","ar":"المسؤول الأعلى","en":"Super admin"}', true, 50)
on conflict (code) do update set name = excluded.name, is_staff = excluded.is_staff, rank = excluded.rank;

insert into public.permissions(code, description) values
 ('catalog.manage','Products, collections, fabrics, options, suppliers, inventory'),
 ('orders.view_all','See every order'),
 ('orders.manage','Edit order details'),
 ('orders.assign','Assign orders to workshop staff'),
 ('payments.view','See payments and invoices'),
 ('payments.manage','Record payments, refunds, issue invoices'),
 ('customers.view','See customer records'),
 ('measurements.manage','Edit and verify customer measurements'),
 ('appointments.manage','Manage the appointment calendar'),
 ('employees.manage','Manage employees and roles'),
 ('analytics.view','See analytics'),
 ('settings.manage','Statuses, transitions, payment methods, business settings'),
 ('workshop.access','Workshop dashboard')
on conflict (code) do update set description = excluded.description;

-- Default permissions, only for a role that has none yet: what the owner changes in Administration > Rôles is kept
-- when this seed runs again. The super admin always holds every permission.
insert into public.role_permissions(role, permission)
select x.role, x.permission from (
  select 'admin' as role, code as permission from public.permissions
  union all select 'workshop_manager', p from unnest(array['orders.view_all','orders.assign','measurements.manage','workshop.access','appointments.manage','customers.view']) p
  union all select 'tailor', 'workshop.access'
  union all select 'support', p from unnest(array['orders.view_all','customers.view','appointments.manage','payments.view']) p
) x
where not exists (select 1 from public.role_permissions rp where rp.role = x.role)
on conflict do nothing;
insert into public.role_permissions(role, permission) select 'super_admin', code from public.permissions on conflict do nothing;

insert into public.order_statuses(code, name, description, sort, is_terminal, notify_customer, customer_visible) values
 ('received','{"fr":"Commande reçue","ar":"تم استلام الطلب","en":"Order received"}','{"fr":"Nous avons bien reçu votre commande.","ar":"توصلنا بطلبك.","en":"We have received your order."}',10,false,true,true),
 ('measurements_pending','{"fr":"Mesures en vérification","ar":"القياسات قيد التحقق","en":"Measurements pending verification"}','{"fr":"Nos tailleurs vérifient vos mesures.","ar":"خياطونا يتحققون من قياساتك.","en":"Our tailors are checking your measurements."}',20,false,true,true),
 ('measurements_approved','{"fr":"Mesures validées","ar":"تمت المصادقة على القياسات","en":"Measurements approved"}','{"fr":"Vos mesures sont validées.","ar":"تمت المصادقة على قياساتك.","en":"Your measurements are approved."}',30,false,true,true),
 ('fabric_preparation','{"fr":"Préparation du tissu","ar":"تحضير الثوب","en":"Fabric preparation"}','{"fr":"Votre tissu est préparé et coupé.","ar":"يتم تحضير وتفصيل الثوب.","en":"Your fabric is being prepared and cut."}',40,false,true,true),
 ('in_production','{"fr":"En confection","ar":"قيد الخياطة","en":"In production"}','{"fr":"Votre vêtement est en confection.","ar":"لباسك قيد الخياطة.","en":"Your garment is being made."}',50,false,true,true),
 ('quality_control','{"fr":"Contrôle qualité","ar":"مراقبة الجودة","en":"Quality control"}','{"fr":"Contrôle final de la finition.","ar":"مراقبة نهائية للجودة.","en":"Final finishing checks."}',60,false,false,true),
 ('fitting','{"fr":"Essayage","ar":"القياس التجريبي","en":"Fitting appointment"}','{"fr":"Votre vêtement est prêt pour l''essayage.","ar":"لباسك جاهز للقياس التجريبي.","en":"Your garment is ready for fitting."}',70,false,true,true),
 ('alterations_required','{"fr":"Retouches en cours","ar":"تعديلات جارية","en":"Alterations required"}','{"fr":"Nous ajustons votre vêtement après l''essayage.","ar":"نقوم بتعديل لباسك بعد القياس.","en":"We are adjusting your garment after the fitting."}',80,false,true,true),
 ('ready','{"fr":"Prêt","ar":"جاهز","en":"Ready for delivery"}','{"fr":"Votre vêtement est prêt.","ar":"لباسك جاهز.","en":"Your garment is ready."}',90,false,true,true),
 ('shipped','{"fr":"Expédié / à retirer","ar":"تم الشحن / جاهز للاستلام","en":"Shipped / ready for pickup"}','{"fr":"Votre commande est en route ou vous attend en boutique.","ar":"طلبك في الطريق أو ينتظرك في المحل.","en":"Your order is on its way or waiting in store."}',100,false,true,true),
 ('delivered','{"fr":"Livré","ar":"تم التسليم","en":"Delivered"}','{"fr":"Merci pour votre confiance.","ar":"شكرا على ثقتك.","en":"Thank you for your trust."}',110,true,true,true),
 ('cancelled','{"fr":"Annulée","ar":"ملغى","en":"Cancelled"}','{"fr":"Votre commande a été annulée.","ar":"تم إلغاء طلبك.","en":"Your order has been cancelled."}',120,true,true,true)
on conflict (code) do update set name = excluded.name, description = excluded.description, sort = excluded.sort,
  is_terminal = excluded.is_terminal, notify_customer = excluded.notify_customer, customer_visible = excluded.customer_visible;

delete from public.order_status_transitions;
insert into public.order_status_transitions(from_status, to_status, allowed_roles) values
 ('received','measurements_pending', array['admin','workshop_manager','support']),
 ('measurements_pending','measurements_approved', array['admin','workshop_manager','tailor']),
 ('measurements_approved','fabric_preparation', array['admin','workshop_manager','tailor']),
 ('fabric_preparation','in_production', array['admin','workshop_manager','tailor']),
 ('in_production','quality_control', array['admin','workshop_manager','tailor']),
 ('quality_control','fitting', array['admin','workshop_manager','tailor']),
 ('quality_control','ready', array['admin','workshop_manager','tailor']),
 ('fitting','alterations_required', array['admin','workshop_manager','tailor']),
 ('fitting','ready', array['admin','workshop_manager','tailor']),
 ('alterations_required','in_production', array['admin','workshop_manager','tailor']),
 ('alterations_required','fitting', array['admin','workshop_manager','tailor']),
 ('ready','shipped', array['admin','workshop_manager','support']),
 ('shipped','delivered', array['admin','workshop_manager','support']),
 ('received','cancelled', array['admin']),
 ('measurements_pending','cancelled', array['admin']),
 ('measurements_approved','cancelled', array['admin']),
 ('fabric_preparation','cancelled', array['admin']);

-- measurement definitions: genders, garment parts they apply to, hard limits and the "unusual" band (cm)
insert into public.measurement_definitions(code, genders, parts, name, instructions, illustration, min_cm, max_cm, typical_min_cm, typical_max_cm, sort) values
 ('chest', '{men}', '{jacket,waistcoat,shirt}', '{"fr":"Tour de poitrine","ar":"محيط الصدر","en":"Chest circumference"}',
  '{"fr":"Passez le mètre sous les bras, sur la partie la plus large de la poitrine, bien à l''horizontale. Respirez normalement.","ar":"مرر شريط القياس تحت الإبطين على أعرض جزء من الصدر بشكل أفقي. تنفس بشكل عادي.","en":"Pass the tape under the arms around the fullest part of the chest, level all round. Breathe normally."}','chest',60,180,80,140,10),
 ('bust', '{women}', '{jacket,waistcoat,shirt}', '{"fr":"Tour de poitrine","ar":"محيط الصدر","en":"Bust circumference"}',
  '{"fr":"Mesurez sur la partie la plus forte de la poitrine, le mètre bien horizontal dans le dos.","ar":"قيسي على أعرض جزء من الصدر مع إبقاء الشريط أفقيا في الظهر.","en":"Measure around the fullest part of the bust, keeping the tape level across the back."}','chest',60,170,75,130,11),
 ('underbust', '{women}', '{jacket,waistcoat}', '{"fr":"Tour sous poitrine","ar":"محيط تحت الصدر","en":"Underbust circumference"}',
  '{"fr":"Placez le mètre juste sous la poitrine, ajusté sans serrer.","ar":"ضعي الشريط مباشرة تحت الصدر بشكل مضبوط دون شد.","en":"Place the tape directly under the bust, snug but not tight."}','underbust',50,150,62,115,12),
 ('waist', '{men,women}', '{jacket,waistcoat,shirt}', '{"fr":"Tour de taille","ar":"محيط الخصر","en":"Waist circumference"}',
  '{"fr":"Mesurez au niveau du nombril (taille naturelle), sans rentrer le ventre.","ar":"قس عند مستوى السرة (الخصر الطبيعي) دون شد البطن.","en":"Measure at navel level (natural waist) without pulling the stomach in."}','waist',45,180,60,130,20),
 ('hip', '{men,women}', '{jacket,trousers}', '{"fr":"Tour de hanches","ar":"محيط الورك","en":"Hip circumference"}',
  '{"fr":"Pieds joints, mesurez autour de la partie la plus large des fesses.","ar":"بقدمين متلاصقتين، قس حول أعرض جزء من الأرداف.","en":"Feet together, measure around the widest part of the seat."}','hip',60,190,80,140,30),
 ('shoulder_width', '{men,women}', '{jacket,waistcoat,shirt}', '{"fr":"Largeur d''épaules","ar":"عرض الكتفين","en":"Shoulder width"}',
  '{"fr":"Dans le dos, d''un bout d''épaule à l''autre (os de l''épaule), en suivant la courbe.","ar":"من الخلف، من طرف الكتف إلى الطرف الآخر مع اتباع الانحناء.","en":"Across the back from one shoulder bone tip to the other, following the curve."}','shoulder',30,65,36,56,40),
 ('neck', '{men,women}', '{shirt}', '{"fr":"Tour de cou","ar":"محيط العنق","en":"Neck circumference"}',
  '{"fr":"Autour de la base du cou, en glissant un doigt sous le mètre.","ar":"حول قاعدة العنق مع إدخال إصبع تحت الشريط.","en":"Around the base of the neck with one finger slipped under the tape."}','neck',25,60,30,50,50),
 ('sleeve_length', '{men,women}', '{jacket,shirt}', '{"fr":"Longueur de manche","ar":"طول الكم","en":"Sleeve length"}',
  '{"fr":"Bras légèrement plié, du bout de l''épaule jusqu''à l''os du poignet.","ar":"مع ثني الذراع قليلا، من طرف الكتف إلى عظم المعصم.","en":"Arm slightly bent, from the shoulder tip down to the wrist bone."}','sleeve',40,80,52,72,60),
 ('jacket_length', '{men,women}', '{jacket,waistcoat}', '{"fr":"Longueur de veste","ar":"طول السترة","en":"Jacket length"}',
  '{"fr":"Dans le dos, de la base du col jusqu''à la longueur souhaitée (souvent mi-fesses).","ar":"من الخلف، من قاعدة الياقة إلى الطول المرغوب (غالبا منتصف الأرداف).","en":"At the back, from the base of the collar to the desired length (usually mid-seat)."}','jacket_length',45,100,60,85,70),
 ('back_width', '{men,women}', '{jacket,waistcoat,shirt}', '{"fr":"Carrure dos","ar":"عرض الظهر","en":"Back width"}',
  '{"fr":"Bras le long du corps, mesurez le dos d''un pli d''aisselle à l''autre.","ar":"والذراعان على جانبي الجسم، قس الظهر من ثنية الإبط إلى الأخرى.","en":"Arms relaxed, measure across the back from one armpit crease to the other."}','back',28,60,34,50,80),
 ('biceps', '{men}', '{jacket,shirt}', '{"fr":"Tour de biceps","ar":"محيط العضلة","en":"Biceps circumference"}',
  '{"fr":"Autour de la partie la plus large du haut du bras, bras détendu.","ar":"حول أعرض جزء من أعلى الذراع والذراع مرتخية.","en":"Around the widest part of the upper arm, arm relaxed."}','arm',20,60,26,45,90),
 ('upper_arm', '{women}', '{jacket,shirt}', '{"fr":"Tour de bras","ar":"محيط أعلى الذراع","en":"Upper arm circumference"}',
  '{"fr":"Autour de la partie la plus large du haut du bras, bras détendu.","ar":"حول أعرض جزء من أعلى الذراع والذراع مرتخية.","en":"Around the widest part of the upper arm, arm relaxed."}','arm',18,60,23,42,91),
 ('wrist', '{men,women}', '{jacket,shirt}', '{"fr":"Tour de poignet","ar":"محيط المعصم","en":"Wrist circumference"}',
  '{"fr":"Autour du poignet, juste au-dessus de l''os.","ar":"حول المعصم فوق العظم مباشرة.","en":"Around the wrist, just above the bone."}','wrist',12,30,14,22,100),
 ('waist_to_hip', '{women}', '{trousers}', '{"fr":"Hauteur taille-hanches","ar":"المسافة بين الخصر والورك","en":"Waist-to-hip length"}',
  '{"fr":"Sur le côté, de la taille naturelle jusqu''à la ligne la plus large des hanches.","ar":"على الجانب، من الخصر الطبيعي إلى أعرض خط في الورك.","en":"On the side, from the natural waist down to the widest hip line."}','waist_to_hip',12,35,16,26,105),
 ('trouser_waist', '{men,women}', '{trousers}', '{"fr":"Tour de taille pantalon","ar":"محيط خصر السروال","en":"Trouser waist"}',
  '{"fr":"Là où vous portez votre pantalon, généralement un peu sous le nombril.","ar":"حيث تلبس السروال عادة، قليلا تحت السرة.","en":"Where you wear your trousers, usually slightly below the navel."}','trouser_waist',45,180,60,130,110),
 ('seat', '{men}', '{trousers}', '{"fr":"Tour de bassin (pantalon)","ar":"محيط الحوض (سروال)","en":"Seat / hip (trousers)"}',
  '{"fr":"Pieds joints, autour de la partie la plus large des fesses, avec un pantalon fin.","ar":"بقدمين متلاصقتين، حول أعرض جزء من الأرداف بسروال خفيف.","en":"Feet together, around the fullest part of the seat, wearing light trousers."}','hip',60,190,80,140,115),
 ('thigh', '{men,women}', '{trousers}', '{"fr":"Tour de cuisse","ar":"محيط الفخذ","en":"Thigh circumference"}',
  '{"fr":"Autour du haut de la cuisse, à 2 cm sous l''entrejambe.","ar":"حول أعلى الفخذ، 2 سم تحت منطقة ما بين الساقين.","en":"Around the top of the thigh, 2 cm below the crotch."}','thigh',30,100,45,75,120),
 ('knee', '{men,women}', '{trousers}', '{"fr":"Tour de genou","ar":"محيط الركبة","en":"Knee circumference"}',
  '{"fr":"Autour du genou, jambe droite.","ar":"حول الركبة والساق مستقيمة.","en":"Around the knee with the leg straight."}','knee',25,70,32,50,130),
 ('ankle', '{men}', '{trousers}', '{"fr":"Tour de cheville","ar":"محيط الكاحل","en":"Ankle circumference"}',
  '{"fr":"Autour de la cheville, juste au-dessus de l''os.","ar":"حول الكاحل فوق العظم مباشرة.","en":"Around the ankle, just above the bone."}','ankle',15,45,19,30,140),
 ('trouser_length', '{men,women}', '{trousers}', '{"fr":"Longueur de pantalon","ar":"طول السروال","en":"Trouser length"}',
  '{"fr":"Sur le côté, de la taille jusqu''au sol, sans chaussures (nous ajusterons la cassure).","ar":"على الجانب، من الخصر إلى الأرض بدون حذاء.","en":"On the side, from the waist to the floor without shoes (we adjust the break)."}','trouser_length',70,130,90,118,150),
 ('inseam', '{men,women}', '{trousers}', '{"fr":"Entrejambe","ar":"طول ما بين الساقين","en":"Inseam"}',
  '{"fr":"À l''intérieur de la jambe, de l''entrejambe jusqu''au sol, sans chaussures.","ar":"من داخل الساق، من منطقة ما بين الساقين إلى الأرض بدون حذاء.","en":"Inside the leg, from the crotch to the floor without shoes."}','inseam',50,100,65,92,160)
on conflict (code) do update set genders = excluded.genders, parts = excluded.parts, name = excluded.name, instructions = excluded.instructions,
  illustration = excluded.illustration, min_cm = excluded.min_cm, max_cm = excluded.max_cm,
  typical_min_cm = excluded.typical_min_cm, typical_max_cm = excluded.typical_max_cm, sort = excluded.sort;

-- The workshop's own measurement sheet (the 14 measures of the paper form, plus Tour de bras). Ranges are wide on purpose:
-- the tailor's own way of measuring decides the values. Older definitions stay in the table but are inactive.
insert into public.measurement_definitions(code, genders, parts, name, instructions, illustration, min_cm, max_cm, typical_min_cm, typical_max_cm, sort) values
 ('v_epaule', '{men,women}', '{jacket,waistcoat}', '{"fr":"Épaule","ar":"الكتف","en":"Shoulder"}',
  '{"fr":"D’une pointe d’épaule à l’autre, en passant par le haut du dos.","ar":"من طرف الكتف إلى الطرف الآخر مروراً بأعلى الظهر.","en":"From one shoulder point to the other across the upper back."}','shoulder_width',10,80,null,null,1),
 ('v_manche', '{men,women}', '{jacket}', '{"fr":"Manche","ar":"الكم","en":"Sleeve"}',
  '{"fr":"De la pointe de l’épaule jusqu’au poignet, bras légèrement plié.","ar":"من طرف الكتف إلى المعصم، والذراع منحنية قليلاً.","en":"From the shoulder point to the wrist, arm slightly bent."}','sleeve_length',30,95,null,null,2),
 ('v_poitrine', '{men,women}', '{jacket,waistcoat}', '{"fr":"Poitrine","ar":"الصدر","en":"Chest"}',
  '{"fr":"Autour de la partie la plus large de la poitrine, sous les bras.","ar":"حول أعرض جزء من الصدر تحت الإبطين.","en":"Around the fullest part of the chest, under the arms."}','chest',30,180,null,null,3),
 ('v_ventre', '{men,women}', '{jacket,waistcoat}', '{"fr":"Ventre","ar":"البطن","en":"Stomach"}',
  '{"fr":"Autour du ventre, à sa partie la plus forte.","ar":"حول البطن في أعرض جزء منه.","en":"Around the stomach at its fullest point."}','waist',30,190,null,null,4),
 ('v_longueur', '{men,women}', '{jacket}', '{"fr":"Longueur","ar":"الطول","en":"Jacket length"}',
  '{"fr":"Du haut de l’épaule, près du col, jusqu’à la longueur de veste voulue.","ar":"من أعلى الكتف قرب الياقة إلى طول السترة المطلوب.","en":"From the top of the shoulder by the collar to the desired jacket length."}','jacket_length',40,120,null,null,5),
 ('v_carrure', '{men,women}', '{jacket,waistcoat}', '{"fr":"Carrure","ar":"عرض الظهر","en":"Back width"}',
  '{"fr":"Largeur du dos, d’une emmanchure à l’autre.","ar":"عرض الظهر من فتحة الإبط إلى الأخرى.","en":"Width of the back from one armhole to the other."}','back_width',15,80,null,null,6),
 ('v_taille', '{men,women}', '{jacket,waistcoat}', '{"fr":"Taille","ar":"الخصر","en":"Waist"}',
  '{"fr":"Autour de la taille, au niveau le plus fin.","ar":"حول الخصر في أنحف جزء منه.","en":"Around the waist at its narrowest point."}','waist_to_hip',30,190,null,null,7),
 ('v_tour_bras', '{men,women}', '{jacket}', '{"fr":"Tour de bras","ar":"محيط الذراع","en":"Upper arm"}',
  '{"fr":"Autour de la partie la plus large du haut du bras, bras détendu.","ar":"حول أعرض جزء من أعلى الذراع والذراع مرتخية.","en":"Around the widest part of the upper arm, arm relaxed."}','arm',0.1,999.9,null,null,8),
 ('p_ceinture', '{men,women}', '{trousers}', '{"fr":"Ceinture","ar":"الحزام","en":"Waistband"}',
  '{"fr":"Autour de la taille, là où se porte le pantalon.","ar":"حول الخصر حيث يُلبس السروال.","en":"Around the waist where the trousers are worn."}','trouser_waist',25,190,null,null,9),
 ('p_bassin', '{men,women}', '{trousers}', '{"fr":"Bassin","ar":"الحوض","en":"Seat"}',
  '{"fr":"Autour des hanches, à leur partie la plus forte.","ar":"حول الوركين في أعرض جزء منهما.","en":"Around the hips at their fullest point."}','seat',30,200,null,null,10),
 ('p_longueur_genou', '{men,women}', '{trousers}', '{"fr":"Longueur genou","ar":"الطول إلى الركبة","en":"Waist to knee"}',
  '{"fr":"De la ceinture jusqu’au genou.","ar":"من الحزام إلى الركبة.","en":"From the waistband to the knee."}','knee',20,90,null,null,11),
 ('p_longueur', '{men,women}', '{trousers}', '{"fr":"Longueur","ar":"الطول","en":"Trouser length"}',
  '{"fr":"De la ceinture jusqu’au bas du pantalon voulu.","ar":"من الحزام إلى أسفل السروال المطلوب.","en":"From the waistband to the desired hem."}','trouser_length',50,140,null,null,12),
 ('p_braguette', '{men,women}', '{trousers}', '{"fr":"Braguette","ar":"الفتحة","en":"Rise"}',
  '{"fr":"De la ceinture devant jusqu’à l’entrejambe.","ar":"من الحزام من الأمام إلى ما بين الساقين.","en":"From the front waistband down to the crotch."}','inseam',10,50,null,null,13),
 ('p_largeur_genou', '{men,women}', '{trousers}', '{"fr":"Largeur genou","ar":"عرض الركبة","en":"Knee width"}',
  '{"fr":"Largeur voulue du pantalon au genou.","ar":"العرض المطلوب للسروال عند الركبة.","en":"Desired trouser width at the knee."}','thigh',10,80,null,null,14),
 ('p_bas', '{men,women}', '{trousers}', '{"fr":"Bas","ar":"أسفل السروال","en":"Hem width"}',
  '{"fr":"Largeur voulue du bas du pantalon.","ar":"العرض المطلوب لأسفل السروال.","en":"Desired width at the trouser hem."}','ankle',10,70,null,null,15)
on conflict (code) do update set genders = excluded.genders, parts = excluded.parts, name = excluded.name, instructions = excluded.instructions,
  illustration = excluded.illustration, min_cm = excluded.min_cm, max_cm = excluded.max_cm,
  typical_min_cm = excluded.typical_min_cm, typical_max_cm = excluded.typical_max_cm, sort = excluded.sort;
update public.measurement_definitions set active = (code = any(array['v_epaule','v_manche','v_poitrine','v_ventre','v_longueur','v_carrure','v_taille','v_tour_bras','p_ceinture','p_bassin','p_longueur_genou','p_longueur','p_braguette','p_largeur_genou','p_bas']));
update public.measurement_definitions set required = (code <> 'v_tour_bras');  -- optional: clients measured before it was added can still order

-- customization options (prices start at 0; set supplements in the admin)
insert into public.customization_options(code, part, name, input_type, required, max_length, sort) values
 ('jacket_closure','jacket','{"fr":"Boutonnage","ar":"نوع الإغلاق","en":"Closure"}','single',true,null,10),
 ('jacket_buttons','jacket','{"fr":"Nombre de boutons","ar":"عدد الأزرار","en":"Buttons"}','single',true,null,20),
 ('lapel','jacket','{"fr":"Revers","ar":"الياقة","en":"Lapel"}','single',true,null,30),
 ('pockets','jacket','{"fr":"Poches","ar":"الجيوب","en":"Pockets"}','single',true,null,40),
 ('vent','jacket','{"fr":"Fente","ar":"الفتحة الخلفية","en":"Vent"}','single',true,null,50),
 ('button_style','jacket','{"fr":"Boutons","ar":"نوع الأزرار","en":"Button style"}','single',true,null,60),
 ('sleeve_detail','jacket','{"fr":"Détail de manche","ar":"تفاصيل الكم","en":"Sleeve detail"}','single',true,null,70),
 ('lining','jacket','{"fr":"Doublure","ar":"البطانة","en":"Lining"}','single',true,null,80),
 ('monogram','extras','{"fr":"Monogramme","ar":"الأحرف الأولى","en":"Monogram"}','text',false,4,90),
 ('trouser_fit','trousers','{"fr":"Coupe du pantalon","ar":"قصة السروال","en":"Trouser fit"}','single',true,null,110),
 ('trouser_front','trousers','{"fr":"Devant","ar":"الأمام","en":"Front"}','single',true,null,120),
 ('trouser_hem','trousers','{"fr":"Bas","ar":"الحاشية","en":"Hem"}','single',true,null,130),
 ('trouser_waistband','trousers','{"fr":"Ceinture","ar":"الحزام","en":"Waistband"}','single',true,null,140),
 ('waistcoat_style','waistcoat','{"fr":"Gilet","ar":"الصدرية","en":"Waistcoat style"}','single',true,null,150),
 ('collar','shirt','{"fr":"Col","ar":"الياقة","en":"Collar"}','single',true,null,160),
 ('cuff','shirt','{"fr":"Poignets","ar":"الأكمام","en":"Cuffs"}','single',true,null,170),
 ('shirt_fit','shirt','{"fr":"Coupe de chemise","ar":"قصة القميص","en":"Shirt fit"}','single',true,null,180)
on conflict (code) do nothing;  -- labels and the full option set are maintained by migration 20261206000700

with v(opt, code, name, is_default, sort) as (values
 ('jacket_closure','single_breasted','{"fr":"Droit","ar":"صف واحد","en":"Single-breasted"}',true,1),
 ('jacket_closure','double_breasted','{"fr":"Croisé","ar":"صفان","en":"Double-breasted"}',false,2),
 ('jacket_buttons','one','{"fr":"Un bouton","ar":"زر واحد","en":"One button"}',false,1),
 ('jacket_buttons','two','{"fr":"Deux boutons","ar":"زران","en":"Two buttons"}',true,2),
 ('jacket_buttons','three','{"fr":"Trois boutons","ar":"ثلاثة أزرار","en":"Three buttons"}',false,3),
 ('lapel','notch','{"fr":"Cran sur col","ar":"ياقة مسننة","en":"Notch lapel"}',true,1),
 ('lapel','peak','{"fr":"Cran aigu","ar":"ياقة مدببة","en":"Peak lapel"}',false,2),
 ('lapel','shawl','{"fr":"Col châle","ar":"ياقة شال","en":"Shawl lapel"}',false,3),
 ('pockets','straight','{"fr":"Droites à rabat","ar":"جيوب مستقيمة","en":"Straight pockets"}',true,1),
 ('pockets','slanted','{"fr":"En biais","ar":"جيوب مائلة","en":"Slanted pockets"}',false,2),
 ('pockets','patch','{"fr":"Plaquées","ar":"جيوب خارجية","en":"Patch pockets"}',false,3),
 ('vent','single','{"fr":"Fente unique","ar":"فتحة واحدة","en":"Single vent"}',false,1),
 ('vent','double','{"fr":"Double fente","ar":"فتحتان","en":"Double vent"}',true,2),
 ('vent','none','{"fr":"Sans fente","ar":"بدون فتحة","en":"No vent"}',false,3),
 ('button_style','horn','{"fr":"Corne","ar":"قرن","en":"Horn"}',true,1),
 ('button_style','corozo','{"fr":"Corozo","ar":"كوروزو","en":"Corozo"}',false,2),
 ('button_style','metal','{"fr":"Métal doré","ar":"معدن ذهبي","en":"Gold metal"}',false,3),
 ('button_style','covered','{"fr":"Recouverts de tissu","ar":"مغطاة بالثوب","en":"Fabric covered"}',false,4),
 ('sleeve_detail','four_kissing','{"fr":"4 boutons chevauchés","ar":"4 أزرار متداخلة","en":"4 kissing buttons"}',true,1),
 ('sleeve_detail','four_working','{"fr":"4 boutonnières fonctionnelles","ar":"4 عراوي حقيقية","en":"4 working buttonholes"}',false,2),
 ('sleeve_detail','three','{"fr":"3 boutons","ar":"3 أزرار","en":"3 buttons"}',false,3),
 ('lining','matching','{"fr":"Assortie","ar":"متناسقة","en":"Matching"}',true,1),
 ('lining','contrast_gold','{"fr":"Contraste champagne","ar":"شامبانيا متباينة","en":"Champagne contrast"}',false,2),
 ('lining','paisley','{"fr":"Paisley","ar":"بيزلي","en":"Paisley"}',false,3),
 ('lining','half','{"fr":"Demi-doublure","ar":"نصف بطانة","en":"Half lining"}',false,4),
 ('trouser_fit','slim','{"fr":"Ajustée","ar":"ضيقة","en":"Slim fit"}',false,1),
 ('trouser_fit','regular','{"fr":"Classique","ar":"عادية","en":"Regular fit"}',true,2),
 ('trouser_fit','relaxed','{"fr":"Ample","ar":"واسعة","en":"Relaxed fit"}',false,3),
 ('trouser_fit','wide','{"fr":"Jambe large","ar":"ساق واسعة","en":"Wide leg"}',false,4),
 ('trouser_front','flat','{"fr":"Devant plat","ar":"أمام مسطح","en":"Flat front"}',true,1),
 ('trouser_front','single_pleat','{"fr":"Un pli","ar":"ثنية واحدة","en":"Single pleat"}',false,2),
 ('trouser_front','double_pleat','{"fr":"Deux plis","ar":"ثنيتان","en":"Double pleat"}',false,3),
 ('trouser_hem','plain','{"fr":"Bas simple","ar":"حاشية بسيطة","en":"Plain hem"}',true,1),
 ('trouser_hem','cuffed','{"fr":"Revers","ar":"حاشية مطوية","en":"Cuffed hem"}',false,2),
 ('trouser_waistband','belt_loops','{"fr":"Passants de ceinture","ar":"حلقات الحزام","en":"Belt loops"}',true,1),
 ('trouser_waistband','side_adjusters','{"fr":"Pattes de serrage","ar":"مشابك جانبية","en":"Side adjusters"}',false,2),
 ('waistcoat_style','single_5','{"fr":"Droit, 5 boutons","ar":"صف واحد، 5 أزرار","en":"Single-breasted, 5 buttons"}',true,1),
 ('waistcoat_style','double_6','{"fr":"Croisé, 6 boutons","ar":"صفان، 6 أزرار","en":"Double-breasted, 6 buttons"}',false,2),
 ('collar','classic','{"fr":"Classique","ar":"كلاسيكية","en":"Classic"}',true,1),
 ('collar','cutaway','{"fr":"Italien","ar":"إيطالية","en":"Cutaway"}',false,2),
 ('collar','button_down','{"fr":"Boutonné","ar":"بأزرار","en":"Button-down"}',false,3),
 ('collar','mandarin','{"fr":"Mao","ar":"ماندرين","en":"Mandarin"}',false,4),
 ('cuff','barrel','{"fr":"Simple","ar":"عادية","en":"Barrel"}',true,1),
 ('cuff','french','{"fr":"Mousquetaire","ar":"فرنسية","en":"French cuff"}',false,2),
 ('shirt_fit','slim','{"fr":"Ajustée","ar":"ضيقة","en":"Slim"}',false,1),
 ('shirt_fit','regular','{"fr":"Classique","ar":"عادية","en":"Regular"}',true,2)
)
insert into public.customization_values(option_id, code, name, is_default, sort)
select o.id, v.code, v.name::jsonb, v.is_default, v.sort from v join public.customization_options o on o.code = v.opt
on conflict (option_id, code) do nothing;

insert into public.categories(slug, gender, name, sort) values
 ('men-two-piece-suits','men','{"fr":"Costumes deux pièces","ar":"بدلات من قطعتين","en":"Two-piece suits"}',1),
 ('men-three-piece-suits','men','{"fr":"Costumes trois pièces","ar":"بدلات من ثلاث قطع","en":"Three-piece suits"}',2),
 ('men-blazers','men','{"fr":"Vestes","ar":"سترات","en":"Blazers"}',3),
 ('men-trousers','men','{"fr":"Pantalons","ar":"سراويل","en":"Trousers"}',4),
 ('men-waistcoats','men','{"fr":"Gilets","ar":"صدريات","en":"Waistcoats"}',5),
 ('men-shirts','men','{"fr":"Chemises","ar":"قمصان","en":"Shirts"}',6),
 ('women-suits','women','{"fr":"Tailleurs","ar":"بدلات نسائية","en":"Women''s suits"}',1),
 ('women-blazers','women','{"fr":"Vestes tailleur","ar":"سترات مفصلة","en":"Tailored blazers"}',2),
 ('women-trousers','women','{"fr":"Pantalons tailleur","ar":"سراويل مفصلة","en":"Tailored trousers"}',3),
 ('women-waistcoats','women','{"fr":"Gilets","ar":"صدريات","en":"Waistcoats"}',4),
 ('women-sets','women','{"fr":"Ensembles tailleur","ar":"أطقم مفصلة","en":"Tailored sets"}',5)
on conflict (slug) do update set name = excluded.name, sort = excluded.sort, gender = excluded.gender;

insert into public.settings(key, value, is_public) values
 ('payment_methods', '[
   {"code":"in_store","enabled":true,"online":false,"label":{"fr":"Paiement en boutique (acompte à la prise de mesures)","ar":"الأداء في المحل (عربون عند أخذ القياسات)","en":"Pay in store (deposit at your appointment)"}},
   {"code":"bank_transfer","enabled":true,"online":false,"label":{"fr":"Virement bancaire","ar":"تحويل بنكي","en":"Bank transfer"}},
   {"code":"cash_on_delivery","enabled":false,"online":false,"label":{"fr":"Solde à la livraison","ar":"الباقي عند التسليم","en":"Balance on delivery"}},
   {"code":"cmi","enabled":false,"online":true,"requires_configuration":true,"label":{"fr":"Carte bancaire (CMI)","ar":"بطاقة بنكية (CMI)","en":"Card (CMI)"}},
   {"code":"stripe","enabled":false,"online":true,"requires_configuration":true,"label":{"fr":"Carte internationale (Stripe)","ar":"بطاقة دولية (Stripe)","en":"International card (Stripe)"}}
 ]', true),
 ('deposit', '{"percent":50}', true),
 ('delivery_fee', '{"amount":0}', true),
 ('lead_time_buffer_days', '{"days":7}', true),
 ('timezone', '{"name":"Africa/Casablanca"}', true),
 ('currency', '{"code":"MAD","symbol":"DH"}', true),
 ('contact', '{"email":"","phone":"","whatsapp":"","address":""}', true),
 ('bank_details', '{"iban":"","bank":"","holder":""}', true)
on conflict (key) do nothing;

insert into public.business_hours(weekday, opens, closes, slot_minutes) values
 (0, null, null, 60), (1,'10:00','19:00',60), (2,'10:00','19:00',60), (3,'10:00','19:00',60),
 (4,'10:00','19:00',60), (5,'10:00','19:00',60), (6,'10:00','17:00',60)
on conflict (weekday) do nothing;

-- house models (added by migration 20261206000400): link the options of their garment parts
insert into public.product_customization_options(product_id, option_id, sort)
select pr.id, o.id, o.sort from public.products pr
join public.customization_options o on (o.part = any(pr.parts) or (o.code = 'monogram' and 'jacket' = any(pr.parts)))
where pr.sort > 100 and not pr.is_demo
  -- six-button models have no 1-to-4 count, mandarin models have their own collar (migration 20261222000300)
  and not (o.code = 'jacket_buttons' and pr.slug in ('double-breasted-6-suit', 'womens-double-breasted'))
  and not (o.code = 'jacket_collar' and pr.slug ~ 'mandarin')
on conflict do nothing;
