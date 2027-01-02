import test from 'node:test';
import assert from 'node:assert/strict';
import { accountOrders, configResponse } from '../functions/_shared/account.mjs';

const uid='12345678-1234-1234-1234-123456789abc';
const orderId='87654321-4321-4321-4321-cba987654321';
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'sb_publishable_test',SUPABASE_SERVICE_ROLE_KEY:'server-only-secret',ADMIN_USER_IDS:uid};
const url='https://shop.example/api/account-orders';
const user={id:uid,email:'customer@example.org',email_confirmed_at:'2027-01-01T12:00:00Z'};
const request=(path='',options={})=>new Request(url+path,{...options,headers:{Authorization:'Bearer mock-session-token',Origin:'https://shop.example',...options.headers}});
const answer=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
function mock(identity=user,rows=[],seen=[]) {
  return async (u,opts)=>{seen.push({url:new URL(u),opts});return u.includes('/auth/v1/user')?answer(identity):answer(rows);};
}
test('public configuration never exposes service key',async()=>{
  const result=await configResponse(env).json();
  assert.equal(result.key,env.SUPABASE_ANON_KEY);
  assert(!JSON.stringify(result).includes(env.SUPABASE_SERVICE_ROLE_KEY));
  assert.equal(configResponse({...env,SUPABASE_ANON_KEY:'sb_secret_not_public'}).status,503);
});
test('rejects unauthenticated requests before upstream calls',async()=>{
  const r=await accountOrders(new Request(url),env,()=>{throw Error('must not fetch');});
  assert.equal(r.status,401);
});
test('customer query is restricted to verified email and non-admin columns',async()=>{
  const seen=[];const r=await accountOrders(request(),{...env,ADMIN_USER_IDS:''},mock(user,[],seen));
  assert.equal(r.status,200);assert.equal(seen.length,2);
  assert.equal(seen[1].url.searchParams.get('customer_email'),'eq."customer@example.org"');
  assert(!seen[1].url.searchParams.get('select').includes('shipping_address'));
  assert.equal((await r.json()).admin,false);
});
test('unverified email cannot read orders',async()=>{
  const seen=[];const r=await accountOrders(request(),env,mock({...user,email_confirmed_at:null},[],seen));
  assert.equal(r.status,403);assert.equal(seen.length,1);
});
test('normal user cannot access admin mode or update status',async()=>{
  const seen=[];const publicEnv={...env,ADMIN_USER_IDS:''};
  assert.equal((await accountOrders(request('?admin=1'),publicEnv,mock(user,[],seen))).status,403);
  assert.equal((await accountOrders(request('',{method:'PATCH',body:JSON.stringify({id:orderId,from:'unfulfilled',to:'processing'})}),publicEnv,mock(user,[],seen))).status,403);
  assert(seen.every(x=>x.url.pathname==='/auth/v1/user'));
});
test('allowlisted admin reads paginated orders and server prices',async()=>{
  const seen=[];const r=await accountOrders(request('?admin=1&offset=50'),env,mock(user,[],seen));
  const result=await r.json();assert.equal(result.admin,true);assert(result.catalog.some(p=>p.id==='custom-letter'));
  assert.equal(seen[1].url.searchParams.get('offset'),'50');assert(!seen[1].url.searchParams.has('customer_email'));
});
test('status changes are restricted to paid orders with matching old status',async()=>{
  const seen=[];const r=await accountOrders(request('',{method:'PATCH',body:JSON.stringify({id:orderId,from:'unfulfilled',to:'processing'})}),env,mock(user,[{id:orderId}],seen));
  assert.equal(r.status,200);assert.equal(seen[1].url.searchParams.get('payment_status'),'eq.paid');
  assert.equal(seen[1].url.searchParams.get('fulfillment_status'),'eq.unfulfilled');
  assert.deepEqual(JSON.parse(seen[1].opts.body),{fulfillment_status:'processing'});
});
test('no skipping steps or changing payment status',async()=>{
  const r=await accountOrders(request('',{method:'PATCH',body:JSON.stringify({id:orderId,from:'unfulfilled',to:'shipped',payment_status:'paid'})}),env,mock());
  assert.equal(r.status,400);
});
test('rejects cross-origin status writes',async()=>{
  const r=await accountOrders(request('',{method:'PATCH',headers:{Origin:'https://other.example'},body:'{}'}),env,()=>{throw Error('must not fetch');});
  assert.equal(r.status,403);
});

test('new secret keys are sent only as apikey to Data API',async()=>{
  const seen=[];
  const r=await accountOrders(request(),{...env,SUPABASE_SERVICE_ROLE_KEY:' sb_secret_test_key '},mock(user,[],seen));
  assert.equal(r.status,200);
  assert.equal(seen[1].opts.headers.apikey,'sb_secret_test_key');
  assert.equal(seen[1].opts.headers.Authorization,undefined);
  assert.equal(seen[1].opts.headers['User-Agent'],'UczuciaCzar-Backend/1.0');
  assert.equal(seen[0].opts.headers.Authorization,'Bearer mock-session-token');
});
test('database authentication failure returns diagnostic without upstream body',async()=>{
  const r=await accountOrders(request(),env,async u=>u.includes('/auth/v1/user')?answer(user):answer({message:'private upstream content'},401));
  assert.equal(r.status,502);
  const data=await r.json();assert.match(data.error,/401/);assert(!data.error.includes('private upstream content'));
});

test('browser classification uses a fixed diagnostic and never echoes provider message',async()=>{
  const r=await accountOrders(request(),{...env,SUPABASE_SERVICE_ROLE_KEY:'sb_secret_test_key'},async u=>u.includes('/auth/v1/user')?answer(user):answer({message:'Forbidden use of secret API key in browser; private data'},401));
  const data=await r.json();assert.match(data.error,/przeglądarkowe/);assert(!data.error.includes('private data'));assert(!data.error.includes('sb_secret_test_key'));
});
