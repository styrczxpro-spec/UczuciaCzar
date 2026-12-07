import stripeWebhook from '../../netlify/functions/stripe-webhook.mjs';

export async function onRequest({ request, env }) {
  return stripeWebhook(request, env);
}
