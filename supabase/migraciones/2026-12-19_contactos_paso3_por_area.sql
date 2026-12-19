-- Contactos, paso 3 (19-dic-2026): Contactos reemplaza Terceros (Contabilidad), Clientes (Ventas/OF) y Proveedores (Logística).
-- Quién ve qué:
--   · Gerencia (ADMIN) y Contabilidad: todos.
--   · Ventas (COMERCIAL, JEFE_VENTAS o quien tenga Cotizaciones): solo los marcados como cliente.
--   · Logística (Órdenes de compra en Todo): solo los marcados como proveedor.
--   · RRHH (Recursos Humanos en Todo): solo los empleados.
--   Quien es cliente y proveedor lo ven Ventas y Logística.
-- Cada área solo pone o quita su propia marca. Re-ejecutable.

-- ¿Qué áreas tiene la persona?
create or replace function contacto_areas() returns table (todo boolean, ventas boolean, compras boolean, rrhh boolean)
language sql stable security definer set search_path = public as $$
  select get_my_rol() = 'ADMIN' or conta_nivel_minimo('ve'),
         get_my_rol() in ('COMERCIAL', 'JEFE_VENTAS') or ventas_nivel_minimo('ve'),
         mi_nivel('ordenes_compra') = 'todo',
         mi_nivel('rrhh') = 'todo'
$$;

create or replace function contacto_puede_ver(cli boolean, prov boolean, emp boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select a.todo or (cli and a.ventas) or (prov and a.compras) or (emp and a.rrhh) from contacto_areas() a
$$;

-- ¿Puede editar? Hace falta Registra en Contactos (o en Contabilidad) y que el contacto sea de su área
create or replace function contacto_puede_editar() returns boolean
language sql stable security definer set search_path = public as $$
  select get_my_rol() = 'ADMIN' or conta_nivel_minimo('registra') or mi_nivel('contactos') in ('registra', 'todo')
$$;

-- Ver
drop policy if exists contactos_ver on conta_terceros;
create policy contactos_ver on conta_terceros for select to authenticated
  using ((select contacto_puede_ver(es_cliente, es_proveedor, es_empleado)));

-- Crear y cambiar (las marcas las vigila el trigger de abajo)
drop policy if exists contactos_crear on conta_terceros;
create policy contactos_crear on conta_terceros for insert to authenticated
  with check ((select contacto_puede_editar()) and contacto_puede_ver(es_cliente, es_proveedor, es_empleado));
drop policy if exists contactos_cambiar on conta_terceros;
create policy contactos_cambiar on conta_terceros for update to authenticated
  using ((select contacto_puede_editar()) and contacto_puede_ver(es_cliente, es_proveedor, es_empleado))
  with check ((select contacto_puede_editar()));

-- Cada área solo pone o quita su marca (Contabilidad y gerencia, todas)
create or replace function contacto_trg_marcas() returns trigger
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  if pg_trigger_depth() > 1 or auth.uid() is null then return new; end if;  -- triggers internos y SQL directo
  select * into a from contacto_areas();
  if a.todo then return new; end if;
  if new.es_cliente   is distinct from old.es_cliente   and not a.ventas  then raise exception 'Solo Ventas o Contabilidad cambian la marca de cliente.'; end if;
  if new.es_proveedor is distinct from old.es_proveedor and not a.compras then raise exception 'Solo Logística o Contabilidad cambian la marca de proveedor.'; end if;
  if new.es_empleado  is distinct from old.es_empleado  and not a.rrhh    then raise exception 'Solo Recursos Humanos cambia la marca de empleado.'; end if;
  return new;
end $$;
drop trigger if exists contacto_marcas on conta_terceros;
create trigger contacto_marcas before update of es_cliente, es_proveedor, es_empleado on conta_terceros
  for each row execute function contacto_trg_marcas();

-- Crear un contacto sin repetirlo, aunque ya exista con otra marca que la persona no ve
-- (p. ej. Ventas crea un cliente que ya era proveedor): si el documento existe, le pone la marca y lo devuelve.
create or replace function contacto_crear(p_tipo text, p_numero text, p_dv text, p_nombre text,
  p_cliente boolean default false, p_proveedor boolean default false, p_datos jsonb default '{}')
returns table (id uuid, nombre text, ya_existia boolean)
language plpgsql security definer set search_path = public as $$
declare a record; d text := contacto_doc(p_numero); cid uuid; nom text;
begin
  if not contacto_puede_editar() then raise exception 'No tienes permiso para crear contactos.'; end if;
  select * into a from contacto_areas();
  if p_cliente and not (a.todo or a.ventas) then raise exception 'Solo Ventas o Contabilidad crean clientes.'; end if;
  if p_proveedor and not (a.todo or a.compras) then raise exception 'Solo Logística o Contabilidad crean proveedores.'; end if;
  if not (p_cliente or p_proveedor) and not a.todo then raise exception 'Marca si es cliente o proveedor.'; end if;
  if d is null or length(d) < 5 then raise exception 'Escribe el NIT o la cédula.'; end if;
  if coalesce(trim(p_nombre), '') = '' then raise exception 'Escribe el nombre.'; end if;

  select t.id, t.nombre into cid, nom from conta_terceros t where contacto_doc(t.numero_documento) = d order by t.created_at limit 1;
  if cid is not null then
    update conta_terceros t set es_cliente = t.es_cliente or p_cliente, es_proveedor = t.es_proveedor or p_proveedor, updated_at = now() where t.id = cid;
    return query select cid, nom, true;
    return;
  end if;
  insert into conta_terceros (tipo_documento, numero_documento, dv, nombre, es_cliente, es_proveedor,
                              direccion, ciudad, telefono, email, contacto)
  values (coalesce(nullif(p_tipo, ''), 'NIT'), d, nullif(trim(coalesce(p_dv, '')), ''), upper(trim(p_nombre)), p_cliente, p_proveedor,
          nullif(trim(p_datos->>'direccion'), ''), nullif(trim(p_datos->>'ciudad'), ''), nullif(trim(p_datos->>'telefono'), ''),
          nullif(trim(p_datos->>'email'), ''), nullif(trim(p_datos->>'contacto'), ''))
  returning conta_terceros.id, conta_terceros.nombre into cid, nom;
  return query select cid, nom, false;
end $$;
revoke all on function contacto_crear(text, text, text, text, boolean, boolean, jsonb) from public, anon;
grant execute on function contacto_crear(text, text, text, text, boolean, boolean, jsonb) to authenticated;

-- Calificar proveedores desde Contactos: lo que ya existía (Logística con Órdenes de compra en Todo) más gerencia.
-- (proveedor_evaluaciones ya permite a mi_nivel('ordenes_compra') = 'todo', y ADMIN tiene 'todo' en todo.)
