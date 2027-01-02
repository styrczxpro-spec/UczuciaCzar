import { supabaseServiceHeaders } from './_shared/supabase.mjs';
import { createHmac, timingSafeEqual } from 'node:crypto';

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});

function hasValidSignature(payload, signatureHeader, secret) {
  if (!signatureHeader) return false;
  const parts = signatureHeader.split(',').map(part => part.split('=', 2));
  const timestamp = parts.find(([key]) => key === 't')?.[1];
  const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value);
  if (!timestamp || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;

  const expected = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest();
  return signatures.some(signature => {
    if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
    return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
  });
}

export default async (request, env = process.env) => {
  if (request.method !== 'POST') return json({ error: 'Niedozwolona metoda.' }, 405);
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET;
  const supabaseUrl = env.SUPABASE_URL?.replace(/\/$/, '');
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!webhookSecret || !supabaseUrl || !supabaseKey) return json({ error: 'Webhook nie jest skonfigurowany.' }, 503);

  const payload = await request.text();
  if (payload.length > 500000) return json({ error: 'Zdarzenie jest zbyt duże.' }, 413);
  if (!hasValidSignature(payload, request.headers.get('stripe-signature'), webhookSecret)) {
    return json({ error: 'Nieprawidłowy podpis webhooka.' }, 400);
  }

  let event;
  try {
    event = JSON.parse(payload);
  } catch {
    return json({ error: 'Nieprawidłowe zdarzenie.' }, 400);
  }

  const session = event.data?.object;
  const statusByEvent = {
    'checkout.session.completed': session?.payment_status === 'paid' ? 'paid' : null,
    'checkout.session.async_payment_succeeded': 'paid',
    'checkout.session.async_payment_failed': 'failed',
    'checkout.session.expired': 'expired'
  };
  const paymentStatus = statusByEvent[event.type];
  if (!paymentStatus) return json({ received: true });

  const orderId = session?.metadata?.order_id;
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(orderId || '') || typeof session?.id !== 'string') {
    return json({ error: 'Brak prawidłowego zamówienia.' }, 400);
  }

  if (paymentStatus === null) return json({ received: true });

  const shippingDetails = session.collected_information?.shipping_details || session.shipping_details || null;
  const update = {
    payment_status: paymentStatus,
    amount_total: Number.isInteger(session.amount_total) ? session.amount_total : undefined,
    customer_email: session.customer_details?.email || session.customer_email || undefined,
    customer_name: shippingDetails?.name || session.customer_details?.name || undefined,
    shipping_address: shippingDetails?.address || undefined,
    stripe_payment_intent_id: typeof session.payment_intent === 'string' ? session.payment_intent : undefined,
    paid_at: paymentStatus === 'paid' ? new Date().toISOString() : undefined
  };
  Object.keys(update).forEach(key => update[key] === undefined && delete update[key]);

  try {
    const query = `id=eq.${encodeURIComponent(orderId)}&stripe_session_id=eq.${encodeURIComponent(session.id)}`;
    const existingResponse = await fetch(`${supabaseUrl}/rest/v1/orders?${query}&select=payment_status`, {
      headers: supabaseServiceHeaders(supabaseKey)
    });
    if (!existingResponse.ok) return json({ error: 'Nie udało się odczytać zamówienia.' }, 500);
    const existingOrders = await existingResponse.json();
    if (!existingOrders.length) return json({ error: 'Nie znaleziono zamówienia.' }, 500);
    if (existingOrders[0].payment_status !== 'pending') return json({ received: true });

    const response = await fetch(`${supabaseUrl}/rest/v1/orders?${query}&payment_status=eq.pending`, {
      method: 'PATCH',
      headers: {
        ...supabaseServiceHeaders(supabaseKey),
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
      },
      body: JSON.stringify(update)
    });
    if (!response.ok) {
      console.error('Order payment update failed:', response.status);
      return json({ error: 'Nie udało się zaktualizować zamówienia.' }, 500);
    }
    const rows = await response.json();
    if (!rows.length) return json({ received: true });
  } catch {
    return json({ error: 'Baza zamówień jest chwilowo niedostępna.' }, 500);
  }

  return json({ received: true });
};