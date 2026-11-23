-- Verano Sin Pausa: contactos que dejan su data en /verano para que les avisen al lanzar.
create table if not exists verano_leads (
    id uuid primary key default gen_random_uuid(),
    nombre text not null,
    email text,
    telefono text,
    interes text,
    created_at timestamptz not null default now()
);
create index if not exists idx_verano_leads_created on verano_leads(created_at desc);
