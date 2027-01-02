import { supabaseServiceHeaders } from './_shared/supabase.mjs';
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});

export default async (request, env = process.env) => {
  if (request.method !== 'POST') return json({ error: 'Niedozwolona metoda.' }, 405);
  const origin = request.headers.get('origin');
  if (!origin || origin !== new URL(request.url).origin) return json({ error: 'Nieprawidłowe źródło żądania.' }, 403);

  const stripeKey = env.STRIPE_SECRET_KEY;
  const supabaseUrl = env.SUPABASE_URL?.replace(/\/$/, '');
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!stripeKey || !supabaseUrl || !supabaseKey) return json({ error: 'Weryfikacja płatności nie jest skonfigurowana.' }, 503);

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: 'Nieprawidłowe żądanie.' }, 400);
  }
  if (typeof payload?.sessionId !== 'string' || !/^cs_(test|live)_[a-zA-Z0-9]+$/.test(payload.sessionId)) {
    return json({ error: 'Nieprawidłowa sesja płatności.' }, 400);
  }

  try {
    const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(payload.sessionId)}`, {
      headers: { Authorization: `Bearer ${stripeKey}` }
    });
    if (!response.ok) return json({ error: 'Nie udało się sprawdzić płatności.' }, 502);
    const session = await response.json();
    const orderId = session.metadata?.order_id;
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(orderId || '') || session.id !== payload.sessionId) {
      return json({ error: 'Nie znaleziono powiązanego zamówienia.' }, 404);
    }

    const query = `id=eq.${encodeURIComponent(orderId)}&stripe_session_id=eq.${encodeURIComponent(session.id)}`;
    const existingResponse = await fetch(`${supabaseUrl}/rest/v1/orders?${query}&select=payment_status`, {
      headers: supabaseServiceHeaders(supabaseKey)
    });
    if (!existingResponse.ok) return json({ error: 'Nie udało się odczytać zamówienia.' }, 502);
    const existingOrders = await existingResponse.json();
    if (!existingOrders.length) return json({ error: 'Nie znaleziono zamówienia.' }, 404);
    if (existingOrders[0].payment_status !== 'pending') return json({ status: existingOrders[0].payment_status });
    if (session.payment_status !== 'paid') return json({ status: 'pending' });

    if (session.currency !== 'pln' || !Number.isInteger(session.amount_total)) {
      return json({ error: 'Nieprawidłowa kwota lub waluta płatności.' }, 409);
    }
    const shippingDetails = session.collected_information?.shipping_details || session.shipping_details || null;
    const update = {
      payment_status: 'paid',
      amount_total: session.amount_total,
      customer_email: session.customer_details?.email || session.customer_email,
      customer_name: shippingDetails?.name || session.customer_details?.name || null,
      shipping_address: shippingDetails?.address || null,
      stripe_payment_intent_id: typeof session.payment_intent === 'string' ? session.payment_intent : null,
      paid_at: new Date().toISOString()
    };
    const saved = await fetch(`${supabaseUrl}/rest/v1/orders?${query}&payment_status=eq.pending`, {
      method: 'PATCH',
      headers: {
        ...supabaseServiceHeaders(supabaseKey),
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
      },
      body: JSON.stringify(update)
    });
    if (!saved.ok) return json({ error: 'Nie udało się potwierdzić zamówienia.' }, 502);
    if (!(await saved.json()).length) return json({ status: 'pending' });
    return json({ status: 'paid' });
  } catch {
    return json({ error: 'Usługa weryfikacji jest chwilowo niedostępna.' }, 502);
  }
};