-- Cliente nuevo en Contactos → también en Odoo Feisen (Angie, 23-dic-2026: solo clientes).
-- Va en la base y no en la pantalla porque se crean desde tres sitios: Contactos, OF nueva y Contabilidad.
-- Los clientes que ya existían no se mandan. Si Odoo falla, el contacto queda igual guardado en el ERP.

create table if not exists contacto_odoo_feisen (
  contacto_id uuid primary key references conta_terceros(id) on delete cascade,
  estado      text not null default 'pendiente' check (estado in ('pendiente', 'enviando', 'listo', 'error')),
  odoo_id     integer,
  ya_estaba   boolean,
  error       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table contacto_odoo_feisen enable row level security;
-- La ve quien ve el contacto (la subconsulta pasa por las reglas de conta_terceros). Nadie la escribe a mano.
drop policy if exists contacto_odoo_feisen_ver on contacto_odoo_feisen;
create policy contacto_odoo_feisen_ver on contacto_odoo_feisen for select to authenticated
  using (exists (select 1 from conta_terceros t where t.id = contacto_id));
revoke insert, update, delete on contacto_odoo_feisen from anon, authenticated;

create or replace function contacto_odoo_encolar() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare nueva int;
begin
  if not new.es_cliente or not new.activo or new.traido_odoo or contacto_doc(new.numero_documento) is null
     or current_setting('contactos.carga', true) = '1' then return null; end if;
  -- Ya era cliente con documento: no es nuevo
  if tg_op = 'UPDATE' and old.es_cliente and contacto_doc(old.numero_documento) is not null then return null; end if;
  insert into contacto_odoo_feisen (contacto_id) values (new.id) on conflict do nothing;
  get diagnostics nueva = row_count;
  if nueva = 0 then return null; end if;
  -- Sale cuando se confirma la transacción; no demora ni daña el guardado
  perform net.http_post(
    url := 'https://lgfacrhpaxzvvklztqxv.supabase.co/functions/v1/cliente-a-odoo',
    body := jsonb_build_object('contacto_id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-token', (select decrypted_secret from vault.decrypted_secrets where name = 'ventas_odoo_cron')),
    timeout_milliseconds := 90000);
  return null;
exception when others then
  raise warning 'cliente a Odoo: %', sqlerrm;
  return null;
end $$;
revoke all on function contacto_odoo_encolar() from public, anon, authenticated;

drop trigger if exists contacto_a_odoo on conta_terceros;
create trigger contacto_a_odoo after insert or update of es_cliente, numero_documento on conta_terceros
  for each row execute function contacto_odoo_encolar();
