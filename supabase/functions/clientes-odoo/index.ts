// Contactos de Odoo con documento o marcados como clientes (solo lectura, solo ADMIN).
// Nació el 15/12/2026: of_clientes solo tiene nombres y la cotización y la remisión necesitan el NIT.
// Se le pasa { empresa: 'fc' | 'feisen' }. **No escribe nada en Odoo.**
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const ODOO: Record<string, { url: string; db: string; secreto: string }> = {
  feisen: { url: 'https://construequiposfranco.odoo.com', db: 'snva-proyectos-master-construequipos-main-28681200', secreto: 'ODOO_FEISEN_APIKEY' },
  fc: { url: 'https://fc-sas.odoo.com', db: 'fc-sas', secreto: 'ODOO_FC_APIKEY' },
}
const CAMPOS = ['name', 'vat', 'l10n_latam_identification_type_id', 'l10n_co_verification_code', 'is_company', 'parent_id', 'customer_rank', 'street', 'city', 'phone', 'mobile', 'email', 'active']
const responder = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const auth = req.headers.get('Authorization')
    if (!auth) return responder({ error: 'No autorizado' }, 401)
    const cliente = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data: rol } = await cliente.rpc('get_my_rol')
    if (rol !== 'ADMIN') return responder({ error: 'Solo el administrador puede leer los clientes de Odoo.' }, 403)

    const { empresa } = await req.json()
    const cfg = ODOO[empresa]
    if (!cfg) return responder({ error: 'Empresa inválida.' }, 400)
    const clave = Deno.env.get(cfg.secreto)
    if (!clave) throw new Error(`Falta la clave API de Odoo de ${empresa}.`)
    const q = async (metodo: string, cuerpo: unknown) => {
      const res = await fetch(`${cfg.url}/json/2/res.partner/${metodo}`, {
        method: 'POST', body: JSON.stringify(cuerpo),
        headers: { 'Content-Type': 'application/json', 'Authorization': `bearer ${clave}`, 'X-Odoo-Database': cfg.db },
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(`Odoo respondió ${res.status}: ${data?.message || res.statusText}`)
      return data
    }
    // Los campos cambian entre versiones de Odoo: se piden solo los que existen
    const hay = await q('fields_get', { attributes: ['type'] })
    const contactos = await q('search_read', {
      domain: ['|', ['vat', '!=', false], ['customer_rank', '>', 0]], fields: CAMPOS.filter(c => c in hay), order: 'id', context: { active_test: false },
    })
    return responder({ empresa, contactos })
  } catch (e) {
    return responder({ error: (e as Error).message || 'No se pudo consultar Odoo.' }, 502)
  }
})
