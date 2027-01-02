import { listCatalog } from '../../netlify/functions/_shared/catalog.mjs';
import { supabaseServiceHeaders } from '../../netlify/functions/_shared/supabase.mjs';

const response = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function inspectPublicConfig(env) {
  const rawUrl = typeof env.SUPABASE_URL === 'string' ? env.SUPABASE_URL.trim() : '';
  const key = typeof env.SUPABASE_ANON_KEY === 'string' ? env.SUPABASE_ANON_KEY.trim() : '';
  if (!rawUrl) return { error: 'Brakuje zmiennej SUPABASE_URL w konfiguracji wdrożenia.' };
  let url;
  try { url = new URL(rawUrl); } catch { return { error: 'SUPABASE_URL ma nieprawidłowy format. Wymagany jest pełny adres HTTPS projektu.' }; }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    return { error: 'SUPABASE_URL musi być adresem głównym projektu HTTPS, bez dodatkowej ścieżki.' };
  }
  if (!key) return { error: 'Brakuje zmiennej SUPABASE_ANON_KEY w konfiguracji wdrożenia.' };
  // Only public keys may be returned to the browser. Never return the service role or secret key.
  let isPublic = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
  if (!isPublic && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key)) {
    try {
      const part = key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
      isPublic = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '='))).role === 'anon';
    } catch {}
  }
  if (!isPublic) return { error: 'SUPABASE_ANON_KEY ma nieprawidłowy format. Użyj klucza publicznego Publishable lub legacy anon.' };
  return { config: { url: url.origin, key } };
}

function publicConfig(env) {
  return inspectPublicConfig(env).config || null;
}

export function configResponse(env) {
  const result = inspectPublicConfig(env);
  return result.config ? response(result.config) : response({ error: result.error }, 503);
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
  const secret = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!config || !secret) return response({error:'Konta i zamówienia nie są jeszcze skonfigurowane.'},503);
  try {
    const auth = await fetcher(config.url + '/auth/v1/user', {headers:{apikey:config.key,Authorization:token}});
    if (!auth.ok) return response({error:'Sesja wygasła lub jest nieprawidłowa.'},401);
    const user = await auth.json();
    if (!uuid.test(user.id || '') || user.is_anonymous || typeof user.email !== 'string' || !user.email_confirmed_at) return response({error:'Potwierdź swój adres e-mail.'},403);
    const isAdmin = (env.ADMIN_USER_IDS || '').split(',').map(s=>s.trim().toLowerCase()).filter(s=>uuid.test(s)).includes(user.id.toLowerCase());
    const adminMode = target.searchParams.get('admin') === '1';
    if ((adminMode || request.method === 'PATCH') && !isAdmin) return response({error:'Brak uprawnień administratora.'},403);
    const headers = supabaseServiceHeaders(secret);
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
    if (!orders.ok) {
      // Return only status categories, never upstream response text, keys or customer data.
      // Classify known authentication failures without exposing provider response content.
      const providerCode = orders.headers.get('sb-error-code') || '';
      let providerMessage = '';
      if (orders.status === 401 || orders.status === 403) {
        try {
          const info = await orders.json();
          providerMessage = typeof info?.message === 'string' ? info.message.toLowerCase() : '';
        } catch {}
      }
      const browserBlocked = /secret.*(?:browser|user.agent)|(?:browser|user.agent).*secret/.test(providerMessage);
      const invalidKey = /invalid api key|invalid apikey|invalid jwt|jwt expired/.test(providerMessage);
      const code = /^[A-Z0-9_]{3,80}$/.test(providerCode) ? providerCode : '';
      const keyKind = secret.startsWith('sb_secret_') ? 'nowy secret' : secret.startsWith('eyJ') ? 'legacy JWT' : secret.startsWith('sb_publishable_') ? 'publiczny (nieprawidłowy dla backendu)' : 'nierozpoznany format';
      console.warn('Supabase orders read failed:', orders.status, code, keyKind);
      const error = orders.status === 401
        ? 'Supabase odrzucił dostęp (401). Typ klucza: ' + keyKind + '. ' + (browserBlocked ? 'API rozpoznało żądanie jako przeglądarkowe.' : invalidKey ? 'API zgłasza nieprawidłowy lub wygasły klucz.' : 'Sprawdź klucz i konfigurację projektu.') + (code ? ' Kod: ' + code + '.' : '')
        : orders.status === 403
          ? 'Supabase odmówił dostępu do zamówień (403). Sprawdź klucz serwerowy i uprawnienia tabeli orders.'
          : orders.status === 404
            ? 'Supabase nie znalazł tabeli orders w Data API (404).'
            : 'Nie udało się pobrać zamówień z Supabase (HTTP ' + orders.status + ').';
      return response({error},502);
    }
    const rows=await orders.json();
    if(!Array.isArray(rows))return response({error:'Nieprawidłowa odpowiedź bazy.'},502);
    return response({admin:isAdmin,orders:rows.slice(0,50),hasMore:rows.length>50,...(adminMode?{catalog:listCatalog()}: {})});
  } catch {
    return response({error:'Usługa kont jest chwilowo niedostępna.'},502);
  }
}
