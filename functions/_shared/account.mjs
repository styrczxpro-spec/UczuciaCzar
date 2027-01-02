import { listCatalog } from '../../netlify/functions/_shared/catalog.mjs';

const response = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function publicConfig(env) {
  try {
    const url = new URL(env.SUPABASE_URL);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
    const key = env.SUPABASE_ANON_KEY || '';
    // A server-side service key must never be published, even if configured by mistake.
    if (!key.startsWith('sb_publishable_')) {
      const part = key.split('.')[1];
      if (!part || JSON.parse(atob(part.replace(/-/g,'+').replace(/_/g,'/'))).role !== 'anon') return null;
    }
    return { url: url.href.replace(/\/$/, ''), key };
  } catch { return null; }
}

export function configResponse(env) {
  const config = publicConfig(env);
  return config ? response(config) : response({ error: 'Konta nie są jeszcze skonfigurowane.' }, 503);
}

function quoted(value) { return '"' + value.replace(/\\/g,'\\\\').replace(/"/g,'\\"') + '"'; }
const customerColumns = 'id,created_at,payment_status,fulfillment_status,amount_total,currency,items';
const adminColumns = customerColumns + ',customer_email,customer_name,shipping_address';
const nextStatus = { unfulfilled:'processing', processing:'shipped' };

export async function accountOrders(request, env, fetcher = fetch) {
  if (request.method !== 'GET' && request.method !== 'PATCH') return response({error:'Niedozwolona metoda.'},405);
  const target = new URL(request.url);
  if (request.method === 'PATCH' && request.headers.get('origin') !== target.origin) return response({error:'Nieprawidłowe źródło żądania.'},403);
  const token = request.headers.get('authorization') || '';
  if (!/^Bearer [^\s]{10,8192}$/.test(token)) return response({error:'Zaloguj się.'},401);
  const config = publicConfig(env);
  const secret = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!config || !secret) return response({error:'Konta i zamówienia nie są jeszcze skonfigurowane.'},503);
  try {
    const auth = await fetcher(config.url + '/auth/v1/user', {headers:{apikey:config.key,Authorization:token}});
    if (!auth.ok) return response({error:'Sesja wygasła lub jest nieprawidłowa.'},401);
    const user = await auth.json();
    if (!uuid.test(user.id || '') || user.is_anonymous || typeof user.email !== 'string' || !user.email_confirmed_at) return response({error:'Potwierdź swój adres e-mail.'},403);
    const isAdmin = (env.ADMIN_USER_IDS || '').split(',').map(s=>s.trim().toLowerCase()).filter(s=>uuid.test(s)).includes(user.id.toLowerCase());
    const adminMode = target.searchParams.get('admin') === '1';
    if ((adminMode || request.method === 'PATCH') && !isAdmin) return response({error:'Brak uprawnień administratora.'},403);
    const headers = {apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'};
    const ordersUrl = config.url + '/rest/v1/orders';
    if (request.method === 'PATCH') {
      const raw=await request.text();
      if(raw.length>2048)return response({error:'Za duże żądanie.'},413);
      let body;try{body=JSON.parse(raw);}catch{return response({error:'Nieprawidłowe dane.'},400);}
      if (!uuid.test(body?.id || '') || typeof body.from !== 'string' || !Object.hasOwn(nextStatus,body.from) || nextStatus[body.from] !== body.to) return response({error:'Niedozwolona zmiana statusu.'},400);
      const query=new URLSearchParams({id:'eq.'+body.id,payment_status:'eq.paid',fulfillment_status:'eq.'+body.from,select:'id,fulfillment_status'});
      const saved=await fetcher(ordersUrl+'?'+query,{method:'PATCH',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify({fulfillment_status:body.to})});
      if(!saved.ok)return response({error:'Nie udało się zapisać statusu.'},502);
      const rows=await saved.json();
      return rows.length===1 ? response({updated:true}) : response({error:'Status zmienił się lub zamówienie nie jest opłacone. Odśwież listę.'},409);
    }
    const offset=Number(target.searchParams.get('offset') || '0');
    if (!Number.isSafeInteger(offset) || offset<0 || offset>100000) return response({error:'Nieprawidłowa strona.'},400);
    const query=new URLSearchParams({select:adminMode?adminColumns:customerColumns,order:'created_at.desc,id.desc',limit:'51',offset:String(offset)});
    if (!adminMode) query.set('customer_email','eq.'+quoted(user.email));
    const orders=await fetcher(ordersUrl+'?'+query,{headers});
    if(!orders.ok)return response({error:'Nie udało się pobrać zamówień.'},502);
    const rows=await orders.json();
    if(!Array.isArray(rows))return response({error:'Nieprawidłowa odpowiedź bazy.'},502);
    return response({admin:isAdmin,orders:rows.slice(0,50),hasMore:rows.length>50,...(adminMode?{catalog:listCatalog()}: {})});
  } catch {
    return response({error:'Usługa kont jest chwilowo niedostępna.'},502);
  }
}
