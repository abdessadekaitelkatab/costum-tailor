-- COSTUM TAILOR · the house models (owner's photos in apps/web/public/models).
-- Base prices are starting values for the owner to adjust in Admin > Produits.
-- The old demo garments are switched off (not deleted); demo fabrics stay until real fabrics are added.

insert into public.categories(slug, gender, name, sort) values
 ('men-two-piece-suits','men','{"fr":"Costumes deux pièces","ar":"بدلات قطعتين","en":"Two-piece suits"}',1),
 ('men-three-piece-suits','men','{"fr":"Costumes trois pièces","ar":"بدلات ثلاث قطع","en":"Three-piece suits"}',2),
 ('women-suits','women','{"fr":"Tailleurs","ar":"بدلات نسائية","en":"Suits"}',1)
on conflict (slug) do nothing;

with m(slug, cat, gender, parts, name, descr, price, days, sort, img) as (values
 ('two-button-suit','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Costume deux boutons","ar":"بدلة بزرّين","en":"Two-button suit"}','{"fr":"Le classique : veste droite deux boutons, revers cranté."}',4900,21,1,'men-two-button-black'),
 ('one-button-suit','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Costume un bouton","ar":"بدلة بزر واحد","en":"One-button suit"}','{"fr":"Veste un bouton à revers pointe, épaules structurées."}',4900,21,2,'men-one-button-charcoal'),
 ('three-button-suit','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Costume trois boutons","ar":"بدلة بثلاثة أزرار","en":"Three-button suit"}','{"fr":"Trois boutons, revers roulé 3/2, épaule naturelle."}',4900,21,3,'men-three-button-charcoal'),
 ('double-breasted-suit','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Costume croisé 4 boutons","ar":"بدلة مزدوجة 4 أزرار","en":"Double-breasted suit (4x2)"}','{"fr":"Croisé moderne 4 boutons, revers pointe."}',5200,21,4,'men-double-breasted-4x2'),
 ('double-breasted-6-suit','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Costume croisé 6 boutons","ar":"بدلة مزدوجة 6 أزرار","en":"Double-breasted suit (6x2)"}','{"fr":"Croisé six boutons, larges revers pointe."}',5200,21,5,'men-double-breasted-6x2-navy'),
 ('british-suit','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Costume coupe anglaise","ar":"بدلة بقصة إنجليزية","en":"British-cut suit"}','{"fr":"Épaules marquées, taille cintrée, double fente."}',5200,24,6,'men-british'),
 ('italian-suit','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Costume coupe italienne","ar":"بدلة بقصة إيطالية","en":"Italian-cut suit"}','{"fr":"Épaule souple napolitaine, poches plaquées."}',5200,24,7,'men-italian'),
 ('american-suit','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Costume coupe américaine","ar":"بدلة بقصة أمريكية","en":"American-cut suit"}','{"fr":"Silhouette droite, épaule naturelle, fente centrale."}',4900,21,8,'men-american'),
 ('mandarin-suit','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Costume col mao","ar":"بدلة بياقة ماو","en":"Mandarin-collar suit"}','{"fr":"Col officier, boutonnage caché, sans revers."}',4900,21,9,'men-mandarin'),
 ('safari-suit','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Costume saharienne","ar":"بدلة سفاري","en":"Safari suit"}','{"fr":"Veste ceinturée à quatre poches soufflet."}',5200,24,10,'men-safari'),
 ('three-piece-suit','men-three-piece-suits','men','{jacket,trousers,waistcoat}','{"fr":"Costume trois pièces","ar":"بدلة ثلاث قطع","en":"Three-piece suit"}','{"fr":"Veste, gilet assorti et pantalon."}',6400,28,11,'men-three-piece-black'),
 ('tuxedo','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Smoking col châle","ar":"سموكينغ بياقة شال","en":"Shawl-collar tuxedo"}','{"fr":"Revers châle en satin, un bouton, pantalon à galon."}',6200,28,12,'men-tuxedo-shawl'),
 ('dinner-jacket','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Smoking veste ivoire","ar":"سموكينغ بسترة عاجية","en":"Ivory dinner jacket"}','{"fr":"Veste ivoire, revers satin noir, pantalon smoking."}',6200,28,13,'men-dinner-jacket-ivory'),
 ('morning-coat','men-three-piece-suits','men','{jacket,trousers,waistcoat}','{"fr":"Jaquette de cérémonie","ar":"جاكيت الحفلات","en":"Morning coat"}','{"fr":"Jaquette à pans, gilet croisé, pantalon rayé."}',7900,35,14,'men-morning-coat'),
 ('white-tie','men-three-piece-suits','men','{jacket,trousers,waistcoat}','{"fr":"Habit (frac)","ar":"فراك","en":"White tie (tailcoat)"}','{"fr":"Habit à queue, gilet piqué blanc, pantalon à double galon."}',8900,35,15,'men-white-tie'),
 ('frock-coat','men-two-piece-suits','men','{jacket,trousers}','{"fr":"Redingote","ar":"ردنغوت","en":"Frock coat"}','{"fr":"Manteau-veste long jusqu’au genou, revers pointe."}',6900,30,16,'men-frock-coat'),
 ('womens-suit','women-suits','women','{jacket,trousers}','{"fr":"Tailleur pantalon","ar":"بدلة نسائية بسروال","en":"Women’s trouser suit"}','{"fr":"Veste un bouton cintrée, pantalon taille haute large."}',4600,21,17,'women-suit-black'),
 ('womens-three-piece','women-suits','women','{jacket,trousers,waistcoat}','{"fr":"Tailleur trois pièces","ar":"بدلة نسائية ثلاث قطع","en":"Women’s three-piece"}','{"fr":"Veste, gilet et pantalon droit taille haute."}',5900,28,18,'women-three-piece'),
 ('womens-tuxedo','women-suits','women','{jacket,trousers}','{"fr":"Smoking femme","ar":"سموكينغ نسائي","en":"Women’s tuxedo"}','{"fr":"Revers châle satin, pantalon large à galon."}',5800,28,19,'women-tuxedo'),
 ('womens-double-breasted','women-suits','women','{jacket,trousers}','{"fr":"Tailleur croisé","ar":"بدلة نسائية مزدوجة","en":"Double-breasted women’s suit"}','{"fr":"Croisé six boutons, épaules marquées."}',4900,21,20,'women-double-breasted'),
 ('womens-peplum','women-suits','women','{jacket,trousers}','{"fr":"Tailleur à basque","ar":"بدلة نسائية ببيبلوم","en":"Peplum suit"}','{"fr":"Veste ajustée évasée à la taille, pantalon cigarette."}',4900,24,21,'women-peplum'),
 ('womens-long-blazer','women-suits','women','{jacket,trousers}','{"fr":"Tailleur veste longue","ar":"بدلة نسائية بسترة طويلة","en":"Long-line blazer suit"}','{"fr":"Veste longue mi-cuisse, pantalon cigarette."}',4900,21,22,'women-long-blazer'),
 ('womens-mandarin','women-suits','women','{jacket,trousers}','{"fr":"Tailleur col mao","ar":"بدلة نسائية بياقة ماو","en":"Mandarin-collar women’s suit"}','{"fr":"Col officier, boutonnage caché."}',4600,21,23,'women-mandarin'),
 ('womens-oversized','women-suits','women','{jacket,trousers}','{"fr":"Tailleur oversize","ar":"بدلة نسائية واسعة","en":"Oversized suit"}','{"fr":"Veste croisée ample, pantalon très large à pinces."}',4900,21,24,'women-oversized'),
 ('womens-safari','women-suits','women','{jacket,trousers}','{"fr":"Tailleur saharienne","ar":"بدلة نسائية سفاري","en":"Women’s safari suit"}','{"fr":"Veste ceinturée à poches soufflet, pantalon large."}',4900,24,25,'women-safari')
), ins as (
  insert into public.products(slug, category_id, gender, parts, name, description, base_price, production_days, active, featured, is_demo, sort)
  select m.slug, c.id, m.gender, m.parts::text[], m.name::jsonb, m.descr::jsonb, m.price, m.days, true, m.sort <= 3 or m.slug = 'womens-suit', false, 100 + m.sort
  from m join public.categories c on c.slug = m.cat
  on conflict (slug) do nothing
  returning id, slug, name
)
insert into public.product_images(product_id, external_url, alt, sort)
select ins.id, '/models/' || m.img || '.webp', ins.name, 0 from ins join m on m.slug = ins.slug;

insert into public.product_customization_options(product_id, option_id, sort)
select pr.id, o.id, o.sort from public.products pr
join public.customization_options o on (o.part = any(pr.parts) or (o.code = 'monogram' and 'jacket' = any(pr.parts)))
where pr.sort > 100 and not pr.is_demo
on conflict do nothing;

update public.products set active = false where is_demo;
