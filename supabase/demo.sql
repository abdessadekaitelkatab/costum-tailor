-- COSTUM TAILOR · DEMO DATA ONLY. Every row is flagged is_demo = true and labelled "Démo/Demo" in the apps.
-- Do not load in production. Remove with: delete from products where is_demo; delete from fabrics where is_demo;
insert into public.suppliers(id, name, country, notes) values
 ('00000000-0000-4000-8000-0000000000a1', 'Demo supplier', 'IT', 'Demo data') on conflict do nothing;

insert into public.fabrics(sku, name, composition, weight_gsm, color_name, color_hex, texture, pattern, season, supplier_id, price_supplement, is_demo, sort) values
 ('DEMO-W120-NV', '{"fr":"Laine Super 120s marine (démo)","ar":"صوف سوبر 120 كحلي (تجريبي)","en":"Navy Super 120s wool (demo)"}', '100% laine vierge', 260, '{"fr":"Marine","ar":"كحلي","en":"Navy"}', '#1C2A44', 'Sergé', 'Uni', '4 saisons', '00000000-0000-4000-8000-0000000000a1', 0, true, 1),
 ('DEMO-W120-CH', '{"fr":"Laine Super 120s anthracite (démo)","ar":"صوف سوبر 120 رمادي داكن (تجريبي)","en":"Charcoal Super 120s wool (demo)"}', '100% laine vierge', 260, '{"fr":"Anthracite","ar":"رمادي داكن","en":"Charcoal"}', '#33363B', 'Sergé', 'Uni', '4 saisons', '00000000-0000-4000-8000-0000000000a1', 0, true, 2),
 ('DEMO-W130-BK', '{"fr":"Laine Super 130s noir (démo)","ar":"صوف سوبر 130 أسود (تجريبي)","en":"Black Super 130s wool (demo)"}', '100% laine vierge', 240, '{"fr":"Noir","ar":"أسود","en":"Black"}', '#121212', 'Toile', 'Uni', '4 saisons', '00000000-0000-4000-8000-0000000000a1', 600, true, 3),
 ('DEMO-PS-GR', '{"fr":"Prince de Galles gris (démo)","ar":"أمير ويلز رمادي (تجريبي)","en":"Grey Prince of Wales check (demo)"}', '98% laine, 2% élasthanne', 280, '{"fr":"Gris","ar":"رمادي","en":"Grey"}', '#7D7F82', 'Flanelle', 'Carreaux', 'Automne-hiver', '00000000-0000-4000-8000-0000000000a1', 900, true, 4),
 ('DEMO-LN-SD', '{"fr":"Lin sable (démo)","ar":"كتان رملي (تجريبي)","en":"Sand linen (demo)"}', '100% lin', 230, '{"fr":"Sable","ar":"رملي","en":"Sand"}', '#C9B48F', 'Lin', 'Uni', 'Printemps-été', '00000000-0000-4000-8000-0000000000a1', 400, true, 5),
 ('DEMO-CT-WH', '{"fr":"Popeline de coton blanche (démo)","ar":"قطن بوبلين أبيض (تجريبي)","en":"White cotton poplin (demo)"}', '100% coton', 110, '{"fr":"Blanc","ar":"أبيض","en":"White"}', '#F4F3EF', 'Popeline', 'Uni', '4 saisons', '00000000-0000-4000-8000-0000000000a1', 0, true, 6),
 ('DEMO-VL-BG', '{"fr":"Velours bordeaux (démo)","ar":"مخمل عنابي (تجريبي)","en":"Burgundy velvet (demo)"}', '100% coton', 320, '{"fr":"Bordeaux","ar":"عنابي","en":"Burgundy"}', '#5A1A24', 'Velours', 'Uni', 'Soirée', '00000000-0000-4000-8000-0000000000a1', 1200, true, 7)
on conflict (sku) do nothing;

insert into public.fabric_inventory(fabric_id, meters_in_stock, reorder_level)
select id, 40, 10 from public.fabrics where is_demo on conflict do nothing;

with p(slug, cat, gender, parts, name, descr, price, days, featured, sort) as (values
 ('casablanca-two-piece','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Le Casablanca","ar":"الدار البيضاء","en":"The Casablanca"}','{"fr":"Costume deux pièces à la coupe nette, entièrement construit sur vos mesures.","ar":"بدلة من قطعتين بقصة أنيقة، مفصلة بالكامل على قياساتك.","en":"A clean-cut two-piece suit, built entirely to your measurements."}',4900,21,true,1),
 ('fes-three-piece','men-three-piece-suits','men','{jacket,trousers,waistcoat}','{"fr":"Le Fès","ar":"فاس","en":"The Fès"}','{"fr":"Trois pièces avec gilet assorti, pour les grandes occasions.","ar":"بدلة من ثلاث قطع مع صدرية متناسقة للمناسبات الكبرى.","en":"Three pieces with a matching waistcoat, for great occasions."}',6400,28,true,2),
 ('rabat-blazer','men-blazers','men','{jacket}','{"fr":"La veste Rabat","ar":"سترة الرباط","en":"The Rabat blazer"}','{"fr":"Veste seule, à porter avec un pantalon contrasté.","ar":"سترة منفردة تلبس مع سروال بلون مختلف.","en":"A stand-alone jacket to wear with contrasting trousers."}',3200,18,false,3),
 ('men-tailored-trousers','men-trousers','men','{trousers}','{"fr":"Pantalon sur mesure","ar":"سروال مفصل","en":"Tailored trousers"}','{"fr":"Pantalon taillé à vos mesures, de la ceinture à l''ourlet.","ar":"سروال مفصل على قياساتك.","en":"Trousers cut to your measurements, waistband to hem."}',1400,14,false,4),
 ('men-waistcoat','men-waistcoats','men','{waistcoat}','{"fr":"Gilet sur mesure","ar":"صدرية مفصلة","en":"Tailored waistcoat"}','{"fr":"Gilet structuré, droit ou croisé.","ar":"صدرية مهيكلة بصف أو صفين.","en":"A structured waistcoat, single or double-breasted."}',1200,14,false,5),
 ('men-shirt','men-shirts','men','{shirt}','{"fr":"Chemise sur mesure","ar":"قميص مفصل","en":"Bespoke shirt"}','{"fr":"Chemise au col et aux poignets de votre choix.","ar":"قميص بالياقة والأكمام التي تختارها.","en":"A shirt with the collar and cuffs of your choice."}',900,10,false,6),
 ('marrakech-womens-suit','women-suits','women','{jacket,trousers}','{"fr":"Le tailleur Marrakech","ar":"بدلة مراكش","en":"The Marrakech suit"}','{"fr":"Tailleur pantalon structuré, taillé pour votre silhouette.","ar":"بدلة نسائية مهيكلة مفصلة على قوامك.","en":"A structured trouser suit, cut for your silhouette."}',4600,21,true,1),
 ('women-tailored-blazer','women-blazers','women','{jacket}','{"fr":"Veste tailleur","ar":"سترة مفصلة","en":"Tailored blazer"}','{"fr":"Veste cintrée aux épaules nettes.","ar":"سترة مضبوطة بأكتاف محددة.","en":"A fitted blazer with sharp shoulders."}',3000,18,false,2),
 ('women-tailored-trousers','women-trousers','women','{trousers}','{"fr":"Pantalon tailleur","ar":"سروال مفصل","en":"Tailored trousers"}','{"fr":"Pantalon taille haute, droit ou large.","ar":"سروال بخصر عال، مستقيم أو واسع.","en":"High-waisted trousers, straight or wide."}',1300,14,false,3),
 ('women-waistcoat','women-waistcoats','women','{waistcoat}','{"fr":"Gilet femme","ar":"صدرية نسائية","en":"Women''s waistcoat"}','{"fr":"Gilet ajusté à porter seul ou en ensemble.","ar":"صدرية مضبوطة تلبس وحدها أو مع طقم.","en":"A fitted waistcoat, worn alone or as a set."}',1100,14,false,4),
 ('women-tailored-set','women-sets','women','{waistcoat,trousers}','{"fr":"Ensemble gilet & pantalon","ar":"طقم صدرية وسروال","en":"Waistcoat & trouser set"}','{"fr":"Ensemble deux pièces gilet et pantalon.","ar":"طقم من قطعتين صدرية وسروال.","en":"A two-piece waistcoat and trouser set."}',2300,18,false,5)
)
insert into public.products(slug, category_id, gender, parts, name, description, base_price, production_days, active, featured, is_demo, sort)
select p.slug, c.id, p.gender, p.parts::text[], p.name::jsonb, p.descr::jsonb, p.price, p.days, true, p.featured, true, p.sort
from p join public.categories c on c.slug = p.cat
on conflict (slug) do nothing;

-- link options to products by garment part (+ monogram on jackets)
insert into public.product_customization_options(product_id, option_id, sort)
select pr.id, o.id, o.sort from public.products pr
join public.customization_options o on (o.part = any(pr.parts) or (o.code = 'monogram' and ('jacket' = any(pr.parts) or 'shirt' = any(pr.parts))))
where pr.is_demo
on conflict do nothing;

-- shirts only in shirting, suits only in suiting
insert into public.product_fabrics(product_id, fabric_id)
select pr.id, f.id from public.products pr join public.fabrics f on f.is_demo
where pr.is_demo and (('shirt' = any(pr.parts)) = (f.sku = 'DEMO-CT-WH'))
on conflict do nothing;

-- demo supplements
update public.customization_values v set price_supplement = s.amount
from (values ('jacket_closure','double_breasted',300),('sleeve_detail','four_working',250),('button_style','metal',200),
             ('button_style','corozo',150),('lining','paisley',250),('lining','contrast_gold',150),
             ('trouser_waistband','side_adjusters',150),('cuff','french',100),('trouser_hem','cuffed',80)) s(opt, code, amount)
join public.customization_options o on o.code = s.opt
where v.option_id = o.id and v.code = s.code;
update public.customization_options set price_supplement = 150 where code = 'monogram';
