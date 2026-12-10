-- The shop enters the numbers it measures: no "impossible value" ranges any more (person's request 2026-12-10).
-- Only clearly broken input is refused (zero/negative, or 1000 cm and more). No "unusual value" warnings either.
update public.measurement_definitions
   set min_cm = 0.1, max_cm = 999.9, typical_min_cm = null, typical_max_cm = null;
