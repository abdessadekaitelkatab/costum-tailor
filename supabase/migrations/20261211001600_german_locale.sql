-- German (de) becomes the fourth language of the platform: clients and staff can keep it as their preferred language.
alter table public.profiles drop constraint if exists profiles_locale_check;
alter table public.profiles add constraint profiles_locale_check check (locale in ('fr','ar','en','de'));
