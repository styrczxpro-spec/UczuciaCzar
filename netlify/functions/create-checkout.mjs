import { randomUUID } from 'node:crypto';
import { resolveCartItems } from './_shared/catalog.mjs';

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});

function orderHeaders(key) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json'
  };
}

export default async (request, env = process.env) => {
  if (request.method !== 'POST') return json({ error: 'Niedozwolona metoda.' }, 405);

  const origin = request.headers.get('origin');
  const requestOrigin = new URL(request.url).origin;
  if (!origin || origin !== requestOrigin) return json({ error: 'Nieprawidłowe źródło żądania.' }, 403);

  const stripeKey = env.STRIPE_SECRET_KEY;
  const supabaseUrl = env.SUPABASE_URL?.replace(/\/$/, '');
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const shippingRateIds = (env.STRIPE_SHIPPING_RATE_IDS || '').split(',').map(value => value.trim()).filter(Boolean);
  if (!stripeKey || !supabaseUrl || !supabaseKey || shippingRateIds.length === 0) {
    return json({ error: 'Checkout nie jest jeszcze skonfigurowany. Skontaktuj się ze sklepem.' }, 503);
  }

  let requestBody;
  let payload;
  try {
    requestBody = await request.text();
    if (new TextEncoder().encode(requestBody).byteLength > 48000) return json({ error: 'Dane zamówienia są zbyt duże.' }, 413);
    payload = JSON.parse(requestBody);
  } catch {
    return json({ error: 'Nieprawidłowe dane zamówienia.' }, 400);
  }

  if (typeof payload?.email !== 'string' || payload.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
    return json({ error: 'Podaj prawidłowy adres e-mail.' }, 400);
  }

  let items;
  try {
    items = resolveCartItems(payload.items);
  } catch (error) {
    return json({ error: error.message }, 400);
  }

  const allowedCountries = (env.CHECKOUT_ALLOWED_COUNTRIES || 'PL').split(',').map(value => value.trim().toUpperCase()).filter(value => /^[A-Z]{2}$/.test(value));
  if (allowedCountries.length === 0) return json({ error: 'Nie skonfigurowano krajów dostawy.' }, 503);

  const siteOrigin = origin;
  const orderId = randomUUID();
  const parameters = new URLSearchParams({
    mode: 'payment',
    customer_email: payload.email.trim(),
    client_reference_id: orderId,
    'metadata[order_id]': orderId,
    'shipping_address_collection[allowed_countries][0]': allowedCountries[0],
    success_url: `${siteOrigin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteOrigin}/?checkout=cancelled`
  });

  if (env.ENABLE_STRIPE_PROMO_CODES === 'true') parameters.set('allow_promotion_codes', 'true');
  allowedCountries.slice(1).forEach((country, index) => parameters.set(`shipping_address_collection[allowed_countries][${index + 1}]`, country));
  shippingRateIds.forEach((rateId, index) => parameters.set(`shipping_options[${index}][shipping_rate]`, rateId));
  items.forEach((item, index) => {
    parameters.set(`line_items[${index}][price_data][currency]`, 'pln');
    parameters.set(`line_items[${index}][price_data][unit_amount]`, String(item.unitAmount));
    parameters.set(`line_items[${index}][price_data][product_data][name]`, item.name);
    parameters.set(`line_items[${index}][quantity]`, String(item.quantity));
  });

  let session;
  try {
    const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': orderId
      },
      body: parameters
    });
    const result = await response.json();
    if (!response.ok || !result.url || !result.id) {
      console.error('Stripe Checkout session creation failed:', response.status);
      return json({ error: 'Nie udało się rozpocząć płatności. Spróbuj ponownie.' }, 502);
    }
    session = result;
  } catch {
    return json({ error: 'Usługa płatności jest chwilowo niedostępna.' }, 502);
  }

  const order = {
    id: orderId,
    stripe_session_id: session.id,
    customer_email: payload.email.trim(),
    items,
    amount_total: items.reduce((sum, item) => sum + item.unitAmount * item.quantity, 0),
    currency: 'pln',
    payment_status: 'pending',
    fulfillment_status: 'unfulfilled'
  };

  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/orders`, {
      method: 'POST',
      headers: { ...orderHeaders(supabaseKey), Prefer: 'return=minimal' },
      body: JSON.stringify(order)
    });
    if (!response.ok) {
      await fetch(`https://api.stripe.com/v1/checkout/sessions/${session.id}/expire`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${stripeKey}` }
      });
      console.error('Order persistence failed:', response.status);
      return json({ error: 'Nie udało się zapisać zamówienia. Spróbuj ponownie.' }, 502);
    }
  } catch {
    await fetch(`https://api.stripe.com/v1/checkout/sessions/${session.id}/expire`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${stripeKey}` }
    }).catch(() => {});
    return json({ error: 'Baza zamówień jest chwilowo niedostępna.' }, 502);
  }

  return json({ url: session.url });
};