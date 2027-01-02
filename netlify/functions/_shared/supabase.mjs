// Opaque Supabase keys belong in apikey; legacy service-role JWTs also use Authorization.
export function supabaseServiceHeaders(key) {
  const value = typeof key === 'string' ? key.trim() : '';
  if (!value) throw new Error('Missing Supabase service key');
  return {
    apikey: value,
    ...(value.startsWith('sb_secret_') ? {} : {Authorization: 'Bearer ' + value}),
    'Content-Type': 'application/json'
  };
}
