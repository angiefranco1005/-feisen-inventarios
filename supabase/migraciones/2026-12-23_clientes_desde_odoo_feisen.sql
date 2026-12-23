-- Clientes de Odoo Feisen → Contactos (Angie, 23-dic-2026): el cliente se crea en Odoo, que es más riguroso,
-- y acá se actualiza solo. Desde la OF ya no se crean clientes.
-- Lee Odoo la función `clientes-odoo-feisen`; aquí se decide qué se crea y qué se cambia. No borra a nadie.

create table if not exists contacto_odoo_feisen (
  contacto_id uuid primary key references conta_terceros(id) on delete cascade,
  odoo_id     integer not null unique,
  updated_at  timestamptz not null default now()
);
create table if not exists clientes_odoo_feisen_estado (
  id        int primary key default 1 check (id = 1),
  ultima    timestamptz,
  resultado jsonb
);
alter table contacto_odoo_feisen enable row level security;
alter table clientes_odoo_feisen_estado enable row level security;
drop policy if exists contacto_odoo_feisen_ver on contacto_odoo_feisen;
create policy contacto_odoo_feisen_ver on contacto_odoo_feisen for select to authenticated
  using (exists (select 1 from conta_terceros t where t.id = contacto_id));
drop policy if exists clientes_odoo_feisen_estado_ver on clientes_odoo_feisen_estado;
create policy clientes_odoo_feisen_estado_ver on clientes_odoo_feisen_estado for select to authenticated
  using ((select a.todo or a.ventas from contacto_areas() a));
revoke insert, update, delete on contacto_odoo_feisen, clientes_odoo_feisen_estado from anon, authenticated;

create or replace function clientes_odoo_feisen_aplicar(p_filas jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare e jsonb; t conta_terceros; v_doc text; v_nombre text;
  n_nuevos int := 0; n_cambios int := 0; n_iguales int := 0; errores jsonb := '[]'; r jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('clientes_odoo_feisen'));   -- el cron y el botón, uno después del otro
  perform set_config('contactos.carga', '1', true);   -- apaga contacto_trg_hacia_origen: abajo se hace a mano
  for e in select * from jsonb_array_elements(p_filas) loop
    begin
      v_doc := e->>'doc'; v_nombre := e->>'nombre'; t := null;
      select c.* into t from contacto_odoo_feisen o join conta_terceros c on c.id = o.contacto_id where o.odoo_id = (e->>'odoo_id')::int;
      if t.id is null then
        select * into t from conta_terceros where contacto_doc(numero_documento) = v_doc order by created_at limit 1;
      end if;
      -- El que estaba sin NIT y se llama igual: se completa, si es uno solo
      if t.id is null and (select count(*) from conta_terceros where numero_documento is null and contacto_nombre(nombre) = contacto_nombre(v_nombre)) = 1 then
        select * into t from conta_terceros where numero_documento is null and contacto_nombre(nombre) = contacto_nombre(v_nombre);
      end if;

      if t.id is null then
        insert into conta_terceros (tipo_documento, numero_documento, dv, nombre, es_cliente, direccion, ciudad, telefono, email)
        values (e->>'tipo', v_doc, e->>'dv', v_nombre, true, e->>'direccion', e->>'ciudad', e->>'telefono', e->>'email')
        returning * into t;
        n_nuevos := n_nuevos + 1;
      elsif t.es_empleado then
        -- Los datos de un empleado son de RRHH: solo se le pone la marca de cliente
        if not t.es_cliente then update conta_terceros set es_cliente = true, updated_at = now() where id = t.id; n_cambios := n_cambios + 1;
        else n_iguales := n_iguales + 1; end if;
      else
        -- Lo que en Odoo está vacío no borra lo que hay acá
        update conta_terceros c set es_cliente = true, tipo_documento = e->>'tipo', numero_documento = v_doc, dv = coalesce(e->>'dv', c.dv), nombre = v_nombre,
          direccion = coalesce(e->>'direccion', c.direccion), ciudad = coalesce(e->>'ciudad', c.ciudad),
          telefono = coalesce(e->>'telefono', c.telefono), email = coalesce(e->>'email', c.email), updated_at = now()
        where c.id = t.id and (not c.es_cliente, c.tipo_documento, c.numero_documento, c.dv, c.nombre, c.direccion, c.ciudad, c.telefono, c.email)
          is distinct from (false, e->>'tipo', v_doc, coalesce(e->>'dv', c.dv), v_nombre, coalesce(e->>'direccion', c.direccion),
            coalesce(e->>'ciudad', c.ciudad), coalesce(e->>'telefono', c.telefono), coalesce(e->>'email', c.email));
        if found then
          n_cambios := n_cambios + 1;
          -- Lo mismo que hace contacto_trg_hacia_origen, menos el nombre en la lista de OF: las OF guardan el nombre
          -- escrito, así que el que ya tiene OF se queda como está para no separarlo de su historia
          update proveedores p set nombre = c.nombre, nit = c.numero_documento || coalesce('-' || c.dv, ''), direccion = c.direccion, ciudad = c.ciudad, telefono = c.telefono, email = c.email
            from conta_terceros c where c.id = t.id and p.contacto_id = c.id;
          update of_clientes o set nombre = v_nombre where o.contacto_id = t.id and o.nombre = t.nombre and o.nombre <> v_nombre
            and not exists (select 1 from ordenes_fabricacion x where lower(trim(x.cliente)) = lower(trim(o.nombre)))
            and not exists (select 1 from of_clientes x where x.nombre = v_nombre);
        else n_iguales := n_iguales + 1; end if;
      end if;
      insert into contacto_odoo_feisen (contacto_id, odoo_id) values (t.id, (e->>'odoo_id')::int)
      on conflict (contacto_id) do update set odoo_id = excluded.odoo_id, updated_at = now() where contacto_odoo_feisen.odoo_id <> excluded.odoo_id;
    exception when others then   -- uno con problemas no detiene a los demás
      errores := errores || jsonb_build_object('nombre', e->>'nombre', 'error', sqlerrm);
    end;
  end loop;
  r := jsonb_build_object('nuevos', n_nuevos, 'actualizados', n_cambios, 'iguales', n_iguales, 'errores', errores);
  insert into clientes_odoo_feisen_estado (id, ultima, resultado) values (1, now(), r)
  on conflict (id) do update set ultima = excluded.ultima, resultado = excluded.resultado;
  return r;
end $$;
revoke all on function clientes_odoo_feisen_aplicar(jsonb) from public, anon, authenticated;
grant execute on function clientes_odoo_feisen_aplicar(jsonb) to service_role;

-- Cada 15 minutos (corrido 4 minutos del de ventas)
select cron.schedule('clientes-odoo-feisen-auto', '4-59/15 * * * *', $cron$
  select net.http_post(url := 'https://lgfacrhpaxzvvklztqxv.supabase.co/functions/v1/clientes-odoo-feisen', body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', (select decrypted_secret from vault.decrypted_secrets where name = 'ventas_odoo_cron')),
    timeout_milliseconds := 90000);
$cron$);
