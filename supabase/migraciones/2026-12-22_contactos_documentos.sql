-- Contactos: RUT y certificación bancaria de cada cliente y proveedor (pedido de Angie, 22-dic-2026).
-- Archivos privados en el bucket 'contactos', ruta <contacto>/<rut|banco>/<archivo>. Nadie los abre con un enlace público.
-- Quién los ve: los mismos que ven ese contacto como cliente o proveedor (contacto_areas(), paso 3):
--   gerencia y Contabilidad todos, Ventas los de clientes, Logística los de proveedores. RRHH no los ve.
-- Quién los sube o reemplaza: de esos, quien puede editar Contactos. No toca datos existentes. Re-ejecutable.

create table if not exists contacto_documentos (
  contacto_id uuid not null references conta_terceros(id) on delete cascade,
  tipo        text not null check (tipo in ('rut', 'banco')),
  path        text not null unique,
  nombre      text not null,
  subido_por  uuid default auth.uid() references profiles(id),
  subido_at   timestamptz not null default now(),
  primary key (contacto_id, tipo)   -- uno vigente de cada tipo
);
alter table contacto_documentos enable row level security;
revoke all on contacto_documentos from anon, authenticated;
grant select on contacto_documentos to authenticated;   -- se escribe solo con contacto_documento_guardar()

-- Una sola regla para la tabla y para los archivos. Recibe texto porque en Storage sale de la ruta del archivo.
create or replace function contacto_documento_permiso(p_contacto text, p_tipo text, p_editar boolean default false) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select (a.todo or (t.es_cliente and a.ventas) or (t.es_proveedor and a.compras))
           and (not p_editar or contacto_puede_editar())
    from conta_terceros t cross join contacto_areas() a
    where t.id = case when p_contacto ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then p_contacto::uuid end
      and (t.es_cliente or t.es_proveedor) and p_tipo in ('rut', 'banco')
  ), false)
$$;
revoke all on function contacto_documento_permiso(text, text, boolean) from public, anon;
grant execute on function contacto_documento_permiso(text, text, boolean) to authenticated;

drop policy if exists contacto_documentos_ver on contacto_documentos;
create policy contacto_documentos_ver on contacto_documentos for select to authenticated
  using (contacto_documento_permiso(contacto_id::text, tipo));

-- Deja el archivo recién subido como el vigente y devuelve la ruta del anterior, para borrarlo
create or replace function contacto_documento_guardar(p_contacto uuid, p_tipo text, p_path text, p_nombre text) returns text
language plpgsql security definer set search_path = public as $$
declare anterior text;
begin
  if not contacto_documento_permiso(p_contacto::text, p_tipo, true) then raise exception 'No tienes permiso para subir documentos de este contacto.'; end if;
  if p_path not like p_contacto::text || '/' || p_tipo || '/%'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'contactos' and o.name = p_path) then
    raise exception 'El archivo no quedó guardado. Súbelo otra vez.';
  end if;
  perform 1 from conta_terceros where id = p_contacto for update;   -- dos personas a la vez: una después de la otra
  select d.path into anterior from contacto_documentos d where d.contacto_id = p_contacto and d.tipo = p_tipo;
  insert into contacto_documentos (contacto_id, tipo, path, nombre) values (p_contacto, p_tipo, p_path, left(p_nombre, 200))
  on conflict (contacto_id, tipo) do update
    set path = excluded.path, nombre = excluded.nombre, subido_por = auth.uid(), subido_at = now();
  return nullif(anterior, p_path);
end $$;
revoke all on function contacto_documento_guardar(uuid, text, text, text) from public, anon;
grant execute on function contacto_documento_guardar(uuid, text, text, text) to authenticated;

-- Archivos: PDF o foto, hasta 10 MB, privados
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contactos', 'contactos', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

drop policy if exists contactos_archivos_ver on storage.objects;
create policy contactos_archivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'contactos' and public.contacto_documento_permiso((storage.foldername(name))[1], (storage.foldername(name))[2]));
drop policy if exists contactos_archivos_subir on storage.objects;
create policy contactos_archivos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'contactos' and public.contacto_documento_permiso((storage.foldername(name))[1], (storage.foldername(name))[2], true));
-- Solo se borra el que ya fue reemplazado: el vigente no se puede borrar ni sobrescribir
drop policy if exists contactos_archivos_borrar on storage.objects;
create policy contactos_archivos_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'contactos' and public.contacto_documento_permiso((storage.foldername(name))[1], (storage.foldername(name))[2], true)
         and not exists (select 1 from public.contacto_documentos d where d.path = objects.name));
