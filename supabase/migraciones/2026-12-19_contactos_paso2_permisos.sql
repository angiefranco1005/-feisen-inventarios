-- Contactos, paso 2: permisos por la matriz (módulo 'contactos') y alta automática en Compras y OF.
-- Decidido el 19-dic-2026: lo ven y crean Ventas, Compras (Logística) y RRHH. Un empleado que no es cliente
-- ni proveedor solo lo ven ADMIN y RRHH. Re-ejecutable.

-- Quién ve
drop policy if exists contactos_ver on conta_terceros;
create policy contactos_ver on conta_terceros for select to authenticated using (
  (select get_my_rol()) in ('ADMIN', 'RRHH')
  or ((select mi_nivel('contactos')) in ('ve', 'registra', 'todo') and (es_cliente or es_proveedor or not es_empleado))
);

-- Quién crea y corrige (la marca de empleado solo la pone RRHH, desde su hoja de vida)
drop policy if exists contactos_crear on conta_terceros;
create policy contactos_crear on conta_terceros for insert to authenticated with check (
  (select mi_nivel('contactos')) in ('registra', 'todo') and (not es_empleado or (select get_my_rol()) in ('ADMIN', 'RRHH'))
);
drop policy if exists contactos_cambiar on conta_terceros;
create policy contactos_cambiar on conta_terceros for update to authenticated
  using ((select mi_nivel('contactos')) in ('registra', 'todo')
         and ((select get_my_rol()) in ('ADMIN', 'RRHH') or es_cliente or es_proveedor or not es_empleado))
  with check ((select mi_nivel('contactos')) in ('registra', 'todo'));

-- Si en Contactos lo marcan como proveedor o cliente, aparece de una vez en Compras y en OF
create or replace function contacto_trg_alta() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 then return null; end if;
  if new.es_proveedor and not exists (select 1 from proveedores where contacto_id = new.id) then
    insert into proveedores (nombre, nit, direccion, ciudad, telefono, email, contacto, activo, contacto_id)
    values (new.nombre, case when new.numero_documento is null then null else new.numero_documento || coalesce('-' || new.dv, '') end,
            new.direccion, new.ciudad, new.telefono, new.email, new.contacto, true, new.id);
  end if;
  if new.es_cliente and not exists (select 1 from of_clientes where contacto_id = new.id) then
    insert into of_clientes (nombre, contacto_id) values (new.nombre, new.id);
  end if;
  return null;
end $$;
drop trigger if exists contacto_alta on conta_terceros;
create trigger contacto_alta after insert or update of es_proveedor, es_cliente on conta_terceros
  for each row execute function contacto_trg_alta();

-- Módulo en la matriz de permisos: Registra para Compras, Ventas y RRHH (se cambia en Configuración › Permisos)
insert into rol_permisos (rol, modulo, nivel) values
  ('LOGISTICA', 'contactos', 'registra'), ('COMERCIAL', 'contactos', 'registra'),
  ('JEFE_VENTAS', 'contactos', 'registra'), ('RRHH', 'contactos', 'registra')
on conflict (rol, modulo) do nothing;
