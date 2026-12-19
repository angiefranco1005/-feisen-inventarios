-- Contactos, paso 1 (aprobado el diseño el 19-dic-2026): una sola lista de contactos.
-- La lista es conta_terceros (Contabilidad ya la usa). Proveedores, empleados y clientes de OF
-- quedan enlazados con contacto_id; la información sensible de RRHH nunca pasa a Contactos.
-- Re-ejecutable.

alter table conta_terceros add column if not exists contacto text;
alter table conta_terceros drop constraint if exists conta_terceros_tipo_documento_check;
alter table conta_terceros add constraint conta_terceros_tipo_documento_check
  check (tipo_documento in ('NIT','CC','CE','PAS','TI','PPT','OTRO'));

alter table proveedores add column if not exists contacto_id uuid references conta_terceros(id) on delete set null;
alter table empleados   add column if not exists contacto_id uuid references conta_terceros(id) on delete set null;
alter table of_clientes add column if not exists contacto_id uuid references conta_terceros(id) on delete set null;
create index if not exists proveedores_contacto_idx on proveedores(contacto_id);
create index if not exists empleados_contacto_idx   on empleados(contacto_id);
create index if not exists of_clientes_contacto_idx on of_clientes(contacto_id);

-- Documento solo con números y sin DV: '900.111.222-3' → '900111222'
create or replace function contacto_doc(t text) returns text language sql immutable as $$
  select nullif(regexp_replace(split_part(coalesce(t, ''), '-', 1), '[^0-9]', '', 'g'), '')
$$;
create or replace function contacto_nombre(t text) returns text language sql immutable as $$
  select nullif(regexp_replace(upper(trim(coalesce(t, ''))), '[^A-Z0-9Ñ]', '', 'g'), '')
$$;
create index if not exists conta_terceros_doc_idx on conta_terceros(contacto_doc(numero_documento));
create index if not exists conta_terceros_nombre_idx on conta_terceros(contacto_nombre(nombre));

-- Busca el contacto: primero por documento; si no hay documento, por nombre exacto si es único
create or replace function contacto_buscar(doc text, nom text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare r uuid;
begin
  if contacto_doc(doc) is not null then
    select id into r from conta_terceros where contacto_doc(numero_documento) = contacto_doc(doc) order by created_at limit 1;
    return r;
  end if;
  if (select count(*) from conta_terceros where contacto_nombre(nombre) = contacto_nombre(nom)) = 1 then
    select id into r from conta_terceros where contacto_nombre(nombre) = contacto_nombre(nom);
  end if;
  return r;
end $$;

-- ── Proveedor → contacto
create or replace function contacto_enlazar_proveedor(pid uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare p proveedores; cid uuid; d text;
begin
  select * into p from proveedores where id = pid;
  if not found then return null; end if;
  d := contacto_doc(p.nit);
  cid := coalesce(p.contacto_id, (select id from conta_terceros where proveedor_id = pid limit 1), contacto_buscar(p.nit, p.nombre));
  if cid is null then
    insert into conta_terceros (tipo_documento, numero_documento, dv, nombre, es_proveedor, proveedor_id,
                                direccion, ciudad, telefono, email, contacto, activo)
    values (case when p.nit like '%-%' or (length(d) = 9 and left(d, 1) in ('8', '9')) or d is null then 'NIT' else 'CC' end,
            d, nullif(trim(split_part(coalesce(p.nit, ''), '-', 2)), ''), trim(p.nombre), true, pid,
            p.direccion, p.ciudad, p.telefono, p.email, p.contacto, true)
    returning id into cid;
  else
    update conta_terceros set es_proveedor = true, proveedor_id = coalesce(proveedor_id, pid),
      numero_documento = coalesce(numero_documento, d),
      dv        = coalesce(dv, nullif(trim(split_part(coalesce(p.nit, ''), '-', 2)), '')),
      direccion = coalesce(nullif(p.direccion, ''), direccion), ciudad = coalesce(nullif(p.ciudad, ''), ciudad),
      telefono  = coalesce(nullif(p.telefono, ''), telefono),   email  = coalesce(nullif(p.email, ''), email),
      contacto  = coalesce(nullif(p.contacto, ''), contacto),   updated_at = now()
    where id = cid;
  end if;
  update proveedores set contacto_id = cid where id = pid and contacto_id is distinct from cid;
  return cid;
end $$;

-- ── Empleado → contacto (solo nombre, documento, dirección, ciudad, teléfono y correo)
create or replace function contacto_enlazar_empleado(eid uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare e empleados; cid uuid; nom text;
begin
  select * into e from empleados where id = eid;
  if not found then return null; end if;
  nom := trim(concat_ws(' ', e.nombres, e.apellidos));
  cid := coalesce(e.contacto_id, (select id from conta_terceros where empleado_id = eid limit 1), contacto_buscar(e.numero_documento, nom));
  if cid is null then
    insert into conta_terceros (tipo_documento, numero_documento, nombre, es_empleado, empleado_id,
                                direccion, ciudad, telefono, email, activo)
    values (case when e.tipo_documento in ('CC','CE','PAS','TI','PPT') then e.tipo_documento else 'CC' end,
            contacto_doc(e.numero_documento), nom, true, eid,
            e.direccion, e.ciudad, coalesce(nullif(e.celular, ''), e.telefono), e.email_personal, true)
    returning id into cid;
  else
    update conta_terceros set es_empleado = true, empleado_id = coalesce(empleado_id, eid),
      direccion = coalesce(nullif(e.direccion, ''), direccion), ciudad = coalesce(nullif(e.ciudad, ''), ciudad),
      telefono  = coalesce(nullif(e.celular, ''), nullif(e.telefono, ''), telefono),
      email     = coalesce(nullif(e.email_personal, ''), email), updated_at = now()
    where id = cid;
  end if;
  update empleados set contacto_id = cid where id = eid and contacto_id is distinct from cid;
  return cid;
end $$;

-- ── Cliente de OF → contacto (OF solo guarda el nombre)
create or replace function contacto_enlazar_of_cliente(oid_ uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare o of_clientes; cid uuid;
begin
  select * into o from of_clientes where id = oid_;
  if not found then return null; end if;
  cid := coalesce(o.contacto_id, (select id from conta_terceros where of_cliente_id = oid_ limit 1), contacto_buscar(null, o.nombre));
  if cid is null then
    insert into conta_terceros (tipo_documento, nombre, es_cliente, of_cliente_id, activo)
    values ('NIT', trim(o.nombre), true, oid_, true) returning id into cid;
  else
    update conta_terceros set es_cliente = true, of_cliente_id = coalesce(of_cliente_id, oid_), updated_at = now() where id = cid;
  end if;
  update of_clientes set contacto_id = cid where id = oid_ and contacto_id is distinct from cid;
  return cid;
end $$;

-- ── Automático: al crear o cambiar en Compras, RRHH u OF se crea o actualiza el contacto
create or replace function contacto_trg_origen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 then return null; end if;
  if    tg_table_name = 'proveedores' then perform contacto_enlazar_proveedor(new.id);
  elsif tg_table_name = 'empleados'   then perform contacto_enlazar_empleado(new.id);
  elsif tg_table_name = 'of_clientes' then perform contacto_enlazar_of_cliente(new.id);
  end if;
  return null;
end $$;

drop trigger if exists contacto_sync on proveedores;
create trigger contacto_sync after insert or update of nombre, nit, direccion, ciudad, telefono, email, contacto
  on proveedores for each row execute function contacto_trg_origen();
drop trigger if exists contacto_sync on empleados;
create trigger contacto_sync after insert or update of nombres, apellidos, numero_documento, direccion, ciudad, telefono, celular, email_personal
  on empleados for each row execute function contacto_trg_origen();
drop trigger if exists contacto_sync on of_clientes;
create trigger contacto_sync after insert or update of nombre
  on of_clientes for each row execute function contacto_trg_origen();

-- ── Y al revés: si se corrige en Contactos, se corrige en Compras y RRHH
create or replace function contacto_trg_hacia_origen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 or current_setting('contactos.carga', true) = '1' then return null; end if;
  update proveedores set nombre = new.nombre,
    nit = case when new.numero_documento is null then nit else new.numero_documento || coalesce('-' || new.dv, '') end,
    direccion = new.direccion, ciudad = new.ciudad, telefono = new.telefono, email = new.email, contacto = new.contacto
  where contacto_id = new.id;
  update empleados set direccion = new.direccion, ciudad = new.ciudad, celular = new.telefono, email_personal = new.email
  where contacto_id = new.id;
  update of_clientes set nombre = new.nombre where contacto_id = new.id and nombre is distinct from new.nombre;
  return null;
end $$;

drop trigger if exists contacto_hacia_origen on conta_terceros;
create trigger contacto_hacia_origen after update of nombre, numero_documento, dv, direccion, ciudad, telefono, email, contacto
  on conta_terceros for each row execute function contacto_trg_hacia_origen();

-- ── Quién ve Contactos: Ventas, Compras (Logística) y RRHH.
--    Un empleado que no es cliente ni proveedor solo lo ven RRHH y gerencia.
drop policy if exists contactos_ver on conta_terceros;
create policy contactos_ver on conta_terceros for select to authenticated using (
  (select get_my_rol()) in ('ADMIN', 'RRHH')
  or ((es_cliente or es_proveedor) and ((select get_my_rol()) = 'LOGISTICA' or (select ventas_nivel_minimo('ve'))))
);

-- ── Carga inicial: enlazar todo lo que ya existe
do $$
declare r record;
begin
  perform set_config('contactos.carga', '1', true);  -- la carga inicial no reescribe proveedores ni empleados
  update proveedores p set contacto_id = t.id from conta_terceros t where t.proveedor_id  = p.id and p.contacto_id is null;
  update empleados   e set contacto_id = t.id from conta_terceros t where t.empleado_id   = e.id and e.contacto_id is null;
  update of_clientes o set contacto_id = t.id from conta_terceros t where t.of_cliente_id = o.id and o.contacto_id is null;
  for r in select id from proveedores order by (contacto_doc(nit) is null), nombre loop perform contacto_enlazar_proveedor(r.id); end loop;
  for r in select id from empleados order by fecha_ingreso nulls last loop perform contacto_enlazar_empleado(r.id); end loop;
  for r in select id from of_clientes order by nombre loop perform contacto_enlazar_of_cliente(r.id); end loop;
end $$;
