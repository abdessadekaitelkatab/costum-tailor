-- Person asked to remove the "démo" markers from the platform (2026-12-11). Items stay flagged with is_demo.
update public.fabrics set name = jsonb_build_object(
    'fr', trim(regexp_replace(coalesce(name->>'fr',''), '\s*\((démo|demo)\)', '', 'gi')),
    'en', trim(regexp_replace(coalesce(name->>'en',''), '\s*\((démo|demo)\)', '', 'gi')),
    'ar', trim(regexp_replace(coalesce(name->>'ar',''), '\s*\((تجريبي|démo|demo)\)', '', 'gi')))
 where is_demo;
update public.products set name = jsonb_build_object(
    'fr', trim(regexp_replace(coalesce(name->>'fr',''), '\s*\((démo|demo)\)', '', 'gi')),
    'en', trim(regexp_replace(coalesce(name->>'en',''), '\s*\((démo|demo)\)', '', 'gi')),
    'ar', trim(regexp_replace(coalesce(name->>'ar',''), '\s*\((تجريبي|démo|demo)\)', '', 'gi')))
 where is_demo;
update public.suppliers set name = 'Fournisseur' where name ilike 'demo supplier';
-- Same label cleanup inside existing order snapshots that used those fabrics/models.
update public.order_items set fabric_snapshot = jsonb_set(fabric_snapshot, '{name}', jsonb_build_object(
    'fr', trim(regexp_replace(coalesce(fabric_snapshot#>>'{name,fr}',''), '\s*\((démo|demo)\)', '', 'gi')),
    'en', trim(regexp_replace(coalesce(fabric_snapshot#>>'{name,en}',''), '\s*\((démo|demo)\)', '', 'gi')),
    'ar', trim(regexp_replace(coalesce(fabric_snapshot#>>'{name,ar}',''), '\s*\((تجريبي|démo|demo)\)', '', 'gi'))))
 where fabric_snapshot ? 'name' and fabric_snapshot::text ~* '\((démo|demo|تجريبي)\)';
