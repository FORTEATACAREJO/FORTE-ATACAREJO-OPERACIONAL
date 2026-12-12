import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import {centralCnpj, centralCustomer, legacyCustomer} from './directory.mjs';

const headers = {'Cache-Control': 'no-store'};

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, {status: 405, headers});
  const token = request.headers.get('X-Forte-Central-Token') || '';
  if (token.length < 32 || token.length > 128) return new Response(null, {status: 401, headers});

  try {
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const {data: empresa, error: authError} = await client.rpc('fc_autorizar_central_fiscal', {p_token: token});
    if (authError) return new Response(null, {status: 503, headers});
    if (!empresa) return new Response(null, {status: 401, headers});
    const body = await request.json().catch(() => null);
    const cnpj = centralCnpj(body?.cnpj);
    if (!cnpj) return new Response(null, {status: 400, headers});
    let customer = await centralCustomer(client, empresa, cnpj);
    if (customer === undefined) {
      const {data, error} = await client.from('fc_app_state')
        .select('clientes:estado->clientes').eq('empresa_id', empresa).maybeSingle();
      if (error) throw new Error('Cadastro operacional indisponível.');
      customer = legacyCustomer(data, cnpj);
    }
    return customer ? Response.json(customer, {headers}) : new Response(null, {status: 404, headers});
  } catch {
    return new Response(null, {status: 503, headers});
  }
});
