-- Sub-area naam ("Majura Taluka") aur khaali city ko ek hi city "Surat" banao,
-- taaki bid / Need It / deals sab shops ko match hon.
update public.shops         set city='Surat' where lower(trim(city)) in ('majura taluka','majura','surat district','surat city') or city is null or trim(city)='';
update public.bids          set city='Surat' where lower(trim(city)) in ('majura taluka','majura','surat district','surat city') or city is null or trim(city)='';
update public.need_requests set city='Surat' where lower(trim(city)) in ('majura taluka','majura','surat district','surat city') or city is null or trim(city)='';
-- Purani open bids dobara 1 ghante ke liye zinda karne ki zarurat nahi; sirf city theek ki.
