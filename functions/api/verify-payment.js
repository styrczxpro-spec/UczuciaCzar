import verifyPayment from '../../netlify/functions/verify-payment.mjs';

export async function onRequest({ request, env }) {
  return verifyPayment(request, env);
}
