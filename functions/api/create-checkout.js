import createCheckout from '../../netlify/functions/create-checkout.mjs';

export async function onRequest({ request, env }) {
  return createCheckout(request, env);
}
