const $=id=>document.getElementById(id);
let config=null, token=null, admin=false, mode=false, offset=0, busy=false, generation=0;
const labels={pending:'Oczekuje na płatność',paid:'Opłacone',failed:'Płatność nieudana',expired:'Wygasło',unfulfilled:'Oczekuje na realizację',processing:'W przygotowaniu',shipped:'Wysłane',cancelled:'Anulowane'};
const fmt=n=>new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'}).format(Number(n||0)/100);
const note=s=>{$('notice').textContent=s;};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e;};
async function json(url,options={}) {
  const r=await fetch(url,options);let body;try{body=await r.json();}catch{throw Error('Usługa jest niedostępna.');}
  if(!r.ok){const e=Error(body.error_description||body.msg||body.message||body.error||'Nie udało się wykonać operacji.');e.status=r.status;throw e;}return body;
}
async function authenticate(register) {
  if(busy||!config)return;
  const form=$('login'),email=form.elements.email.value.trim(),password=form.elements.password.value;
  if(!form.reportValidity())return;
  if(register&&password.length<12){note('Użyj hasła składającego się z co najmniej 12 znaków.');return;}
  busy=true;form.querySelectorAll('button').forEach(x=>x.disabled=true);note('Łączenie z usługą kont…');
  try {
    const route=register?'/auth/v1/signup':'/auth/v1/token?grant_type=password';
    const result=await json(config.url+route,{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify({email,password})});
    form.elements.password.value='';
    if(!result.access_token){note('Sprawdź skrzynkę e-mail, potwierdź rejestrację, a następnie się zaloguj.');return;}
    token=result.access_token;generation++;
    $('auth').hidden=true;$('account').hidden=false;offset=0;mode=false;await load();
  }catch(e){note('Nie udało się '+(register?'zarejestrować':'zalogować')+'. '+e.message);form.elements.password.value='';}
  finally{busy=false;form.querySelectorAll('button').forEach(x=>x.disabled=false);}
}
function logout(message='Wylogowano.') {
  const old=token;token=null;admin=false;mode=false;offset=0;generation++;
  $('account').hidden=true;$('auth').hidden=!config;$('orders').replaceChildren();$('catalog-list').replaceChildren();$('stats').replaceChildren();$('admin-mode').hidden=true;
  $('login').reset();note(message);
  if(old&&config)fetch(config.url+'/auth/v1/logout',{method:'POST',headers:{apikey:config.key,Authorization:'Bearer '+old}}).catch(()=>{});
}
function detail(title,body){const d=el('details');d.append(el('summary',title),el('pre',body));return d;}
function render(data) {
  admin=data.admin===true;$('admin-mode').hidden=!admin;$('stats').hidden=!mode;$('catalog').hidden=!mode;
  $('account-title').textContent=mode?'Panel administratora':'Moje zamówienia';
  $('order-note').textContent=mode?'Dostęp administratora zweryfikowany przez serwer. Statystyki dotyczą bieżącej strony (maks. 50 zamówień).':'Zamówienia są przypisywane do potwierdzonego adresu e-mail użytego przy zakupie (dokładne dopasowanie adresu).';
  const root=$('orders');root.replaceChildren();const rows=data.orders||[];
  if(!rows.length)root.append(el('p','Brak zamówień na tej stronie.','muted'));
  if(mode){const stats=$('stats');stats.replaceChildren();for(const [title,value] of [['Zamówienia',rows.length],['Opłacone',rows.filter(o=>o.payment_status==='paid').length],['W przygotowaniu',rows.filter(o=>o.fulfillment_status==='processing').length],['Wpływy na tej stronie',fmt(rows.filter(o=>o.payment_status==='paid').reduce((s,o)=>s+Number(o.amount_total||0),0))]]){const card=el('div');card.append(el('strong',value),el('span',title));stats.append(card);}}
  for(const order of rows){
    const card=el('article',undefined,'order');
    card.append(el('h3','Zamówienie '+order.id),el('p',new Date(order.created_at).toLocaleString('pl-PL')+' · '+fmt(order.amount_total)),el('p',(labels[order.payment_status]||order.payment_status)+' · '+(labels[order.fulfillment_status]||order.fulfillment_status)));
    const items=el('ul');for(const item of Array.isArray(order.items)?order.items:[]){const li=el('li',String(item.name||'Produkt')+' × '+String(item.quantity||1));if(mode&&item.personalization){const values=Object.entries(item.personalization).map(([k,v])=>k+': '+String(v)).join('\n');li.append(detail('Personalizacja',values));}items.append(li);}card.append(items);
    if(mode){card.append(detail('Dane realizacji',JSON.stringify({email:order.customer_email,name:order.customer_name,address:order.shipping_address},null,2)));
      const to={unfulfilled:'processing',processing:'shipped'}[order.fulfillment_status];
      if(order.payment_status==='paid'&&to){const btn=el('button',to==='processing'?'Rozpocznij przygotowanie':'Oznacz jako wysłane');btn.addEventListener('click',()=>update(order.id,order.fulfillment_status,to,btn));card.append(btn);}}
    root.append(card);
  }
  $('page').textContent='Strona '+(offset/50+1);$('previous').disabled=offset===0;$('next').disabled=!data.hasMore;
  const list=$('catalog-list');list.replaceChildren();if(mode)for(const item of data.catalog||[]){const p=el('div',item.name+' — '+item.prices.map(x=>x.name+': '+fmt(x.amount)).join(' · '),'catalog-item');list.append(p);}
}
async function load() {
  if(!token)return;const ticket=++generation;note('Pobieranie zamówień…');$('refresh').disabled=true;
  try {const data=await json('/api/account-orders?offset='+offset+(mode?'&admin=1':''),{headers:{Authorization:'Bearer '+token}});if(ticket!==generation)return;render(data);note('Statusy aktualne: '+new Date().toLocaleTimeString('pl-PL'));}
  catch(e){if(ticket!==generation)return;if(e.status===401){logout('Sesja wygasła. Zaloguj się ponownie.');return;} $('orders').replaceChildren();$('stats').replaceChildren();$('catalog-list').replaceChildren();note(e.message);}
  finally{if(ticket===generation)$('refresh').disabled=false;}
}
async function update(id,from,to,button){if(!token||!admin)return;if(!confirm('Zmienić status zamówienia na: '+labels[to]+'?'))return;button.disabled=true;const ticket=generation;try{await json('/api/account-orders',{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id,from,to})});if(ticket===generation)await load();}catch(e){if(ticket===generation){note(e.message);button.disabled=false;}}}
$('login').addEventListener('submit',e=>{e.preventDefault();authenticate(false);});$('register').addEventListener('click',()=>authenticate(true));$('logout').addEventListener('click',()=>logout());$('customer-mode').addEventListener('click',()=>{mode=false;offset=0;load();});$('admin-mode').addEventListener('click',()=>{if(admin){mode=true;offset=0;load();}});$('refresh').addEventListener('click',load);$('previous').addEventListener('click',()=>{offset=Math.max(0,offset-50);load();});$('next').addEventListener('click',()=>{offset+=50;load();});
try {config=await json('/api/account-config');$('auth').hidden=false;note('Zaloguj się, aby zobaczyć zamówienia.');}catch(e){note(e.message);}
