import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Public Supabase configuration. Only the publishable key belongs here.
// Environment variables can override the bundled defaults at build time.
export const SUPABASE_CONFIG = {
  url: import.meta.env.VITE_SUPABASE_URL || 'https://bxczwgmihkgzticszdnw.supabase.co',
  key: import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_zgHytzO-6WEwP6NyIsZpNQ_qToBk8n_',
};

export const supabaseClient: SupabaseClient | null = (() => {
  if (!SUPABASE_CONFIG.url || !SUPABASE_CONFIG.key) return null;
  try {
    return createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  } catch (error) {
    console.error('Could not create the Supabase client', error);
    return null;
  }
})();
