-- 0040_about_page.sql
--
-- The "O nama" page (`/o-nama`), edited by an admin like the terms and the
-- privacy policy.
--
-- ## Why a third row in `legal_documents` rather than a table of its own
--
-- The page needs exactly what those two documents already have: a title, a
-- Markdown body, public read, admin-only write, and an editor at
-- `/admin/settings/legal` that previews with the renderer the public page
-- uses. A new table would repeat all of it — schema, policies, grants, route,
-- hook, editor — to store the same three columns. The table's name is now
-- narrower than its contents; renaming it would touch every caller for no
-- behavioural gain, so it stays, and the code calls these "site pages".
--
-- 0030 left a third document as "a one-line migration": the check constraint
-- is the only thing that stops one appearing.
--
-- Grants: none needed. The table exists already, and 0039 gave it the
-- explicit grants every table needs since Supabase stopped adding them.

alter table public.legal_documents
  drop constraint legal_documents_slug_check;

alter table public.legal_documents
  add constraint legal_documents_slug_check check (slug in ('terms', 'privacy', 'about'));

insert into public.legal_documents (slug, title) values ('about', 'O nama')
on conflict (slug) do nothing;

-- The starting text, from the agency's own public description
-- (razepce.com/opci-podaci). As in 0034, only an empty document is filled, so
-- re-running this never replaces an admin's edits. After this the admin screen
-- owns it.
update public.legal_documents
set content = btrim($about$
**{{site.name}}** je platforma za online obuke koju je pokrenula **Razvojna agencija Žepče (RAŽ)**. Na njoj možeš proći obuke vlastitim tempom, predati zadatke na pregled predavaču i po završetku dobiti certifikat.

Platforma je razvijena u okviru projekta „BizGrow – Inkluzivni i održivi rast poduzetništva”, koji se realizira kroz program „Lokalni ekonomski razvoj u Bosni i Hercegovini (LER u BiH)”. Program financira Vlada Švicarske, a provodi ga konzorcij Caritasa Švicarske i NIRAS-a.

## Ko smo

Razvojna agencija Žepče („RAŽ” d.o.o.) jedinica je za lokalni ekonomski razvoj Općine Žepče. Agencija prepoznaje razvojne prilike, učestvuje u izradi lokalnih strategija i podržava razvoj malih i srednjih poduzeća i poduzetništva — kroz obuke, poslovno savjetovanje i pripremu projekata.

## Naša misija

- **Konkurentna privreda**
- **Obrazovan stručni kadar**
- **Visok društveni standard**
- **Izgradnja i promocija žepačkog identiteta**

## Čime se bavimo

- izrada strateških dokumenata i vođenje baze projekata,
- upravljanje projektima i učešće u programima pomoći Evropske unije,
- privlačenje domaćih i stranih investicija,
- razvoj poslovnih zona, inkubatora te poslovnih, inovacijskih i tehnoloških parkova,
- podrška malim i srednjim poduzećima i razvoj ljudskih resursa za privatni sektor,
- ruralni razvoj u oblasti poljoprivrede i turizma, uključujući poljoprivredno-savjetodavnu službu i EnoLAB.

Agencija provodi politike javno-privatnog dijaloga Općine Žepče i obavlja poslove tehničkog sekretarijata Lokalnog ekonomskog foruma (LEF) i Odbora za obrazovanje i zapošljavanje.

### Centar za investitore Žepče

Investitor ovdje dobiva sve na jednom mjestu: bazu investicijskih lokacija, bazu dobavljača i bazu radne snage, kao i podršku nakon što investicija započne. Više na [invest.razepce.com](https://invest.razepce.com).

### Centar poslovnih kompetencija Žepče

Odjel Agencije, osnovan 2018. godine. Više na [centrikom.org/bih](https://centrikom.org/bih).

## Historija

- **22. decembar 2009.** — Općinsko vijeće Žepče na 12. sjednici donosi odluku o osnivanju Razvojne agencije Žepče.
- **5. januar 2010.** — izdana je odluka o osnivanju (broj 01-02-6/2010).
- **9. mart 2010.** — „RAŽ” d.o.o. upisan je u sudski registar Općinskog suda u Zenici i time stječe pravni subjektivitet.
- **1. april 2010.** — Agencija službeno počinje s radom.
- **8. mart 2016.** — osnovan je Centar za investitore.
- **11. oktobar 2018.** — osnovan je Centar poslovnih kompetencija Žepče.

## Priznanja

- **2019.** — međunarodno priznanje „Stvaratelji za stoljeća” Međunarodnog ekonomskog foruma, za doprinos razvoju poduzetništva u srednjoj i jugoistočnoj Evropi.
- **2020.** — pohvalnica Općine Žepče povodom Dana općine, za doprinos lokalnom razvoju i privlačenju donatorskih sredstava.

## Tim

- **Branka Janko**, dipl. nov. — direktor
- **Marijana Zovko**, mag. ing. agr. — menadžer za poljoprivredu i ruralni razvoj
- **Jugoslav Sarajlić**, MA SOC — menadžer za upravljanje projektima
- **Tea Samardžić Memčić**, MA POLJ — menadžer za upravljanje projektima
- **Emina Kahriman**, dipl. iur. — menadžer za razvoj poduzetništva i promociju investicija
- **Gabrijela Nedić**, mag. ing. agr. — stručni saradnik za pripremu i provedbu projekata
- **Marijana Tomić**, BA OEC — stručni saradnik za MSP i dijasporu
- **Nikolina Kosić**, mag. ing. agr. — stručni saradnik za razvoj i poljoprivredu
- **Igor Banović**, BA polit. — stručni saradnik za investitore (Centar za investitore)

## Kontakt

**Razvojna agencija Žepče**\
Ulica Prva bb, 72230 Žepče, Bosna i Hercegovina\
Telefon/faks: +387 32 880 273\
Web: [razepce.com](https://razepce.com)

Za pitanja o obukama na ovoj platformi piši nam na [{{contact.email}}](mailto:{{contact.email}}) ili kroz [kontakt stranicu](/kontakt).
$about$)
where slug = 'about'
  and content = '';
