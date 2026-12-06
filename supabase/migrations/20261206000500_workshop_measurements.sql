-- COSTUM TAILOR · switch to the workshop's paper measurement sheet (also kept in seed.sql)
-- The workshop's own measurement sheet (14 measures, exactly as on the paper form). Ranges are wide on purpose:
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
 ('p_ceinture', '{men,women}', '{trousers}', '{"fr":"Ceinture","ar":"الحزام","en":"Waistband"}',
  '{"fr":"Autour de la taille, là où se porte le pantalon.","ar":"حول الخصر حيث يُلبس السروال.","en":"Around the waist where the trousers are worn."}','trouser_waist',25,190,null,null,8),
 ('p_bassin', '{men,women}', '{trousers}', '{"fr":"Bassin","ar":"الحوض","en":"Seat"}',
  '{"fr":"Autour des hanches, à leur partie la plus forte.","ar":"حول الوركين في أعرض جزء منهما.","en":"Around the hips at their fullest point."}','seat',30,200,null,null,9),
 ('p_longueur_genou', '{men,women}', '{trousers}', '{"fr":"Longueur genou","ar":"الطول إلى الركبة","en":"Waist to knee"}',
  '{"fr":"De la ceinture jusqu’au genou.","ar":"من الحزام إلى الركبة.","en":"From the waistband to the knee."}','knee',20,90,null,null,10),
 ('p_longueur', '{men,women}', '{trousers}', '{"fr":"Longueur","ar":"الطول","en":"Trouser length"}',
  '{"fr":"De la ceinture jusqu’au bas du pantalon voulu.","ar":"من الحزام إلى أسفل السروال المطلوب.","en":"From the waistband to the desired hem."}','trouser_length',50,140,null,null,11),
 ('p_braguette', '{men,women}', '{trousers}', '{"fr":"Braguette","ar":"الفتحة","en":"Rise"}',
  '{"fr":"De la ceinture devant jusqu’à l’entrejambe.","ar":"من الحزام من الأمام إلى ما بين الساقين.","en":"From the front waistband down to the crotch."}','inseam',10,50,null,null,12),
 ('p_largeur_genou', '{men,women}', '{trousers}', '{"fr":"Largeur genou","ar":"عرض الركبة","en":"Knee width"}',
  '{"fr":"Largeur voulue du pantalon au genou.","ar":"العرض المطلوب للسروال عند الركبة.","en":"Desired trouser width at the knee."}','thigh',10,80,null,null,13),
 ('p_bas', '{men,women}', '{trousers}', '{"fr":"Bas","ar":"أسفل السروال","en":"Hem width"}',
  '{"fr":"Largeur voulue du bas du pantalon.","ar":"العرض المطلوب لأسفل السروال.","en":"Desired width at the trouser hem."}','ankle',10,70,null,null,14)
on conflict (code) do update set genders = excluded.genders, parts = excluded.parts, name = excluded.name, instructions = excluded.instructions,
  illustration = excluded.illustration, min_cm = excluded.min_cm, max_cm = excluded.max_cm,
  typical_min_cm = excluded.typical_min_cm, typical_max_cm = excluded.typical_max_cm, sort = excluded.sort;
update public.measurement_definitions set active = (code = any(array['v_epaule','v_manche','v_poitrine','v_ventre','v_longueur','v_carrure','v_taille','p_ceinture','p_bassin','p_longueur_genou','p_longueur','p_braguette','p_largeur_genou','p_bas']));
