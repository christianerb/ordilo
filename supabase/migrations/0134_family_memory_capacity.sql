-- Shared memory holds at most 200 notes and 200 structured details plus existing
-- grants and plan history. Keep a bounded ciphertext even with multibyte text.
-- Do not change the separate personal memory limit or the access policies.
alter table public.family_memory
  drop constraint if exists family_memory_sealed_check,
  add constraint family_memory_sealed_check check (length(sealed) between 1 and 524288);
