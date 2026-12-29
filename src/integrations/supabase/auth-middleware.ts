import { supabase } from '@/integrations/supabase/client'

export async function getAuthenticatedSession() {
  const { data, error } = await supabase.auth.getSession()
  if (error) return null
  return data.session ?? null
}

export async function requireAuth() {
  const session = await getAuthenticatedSession()
  return {
    authenticated: Boolean(session),
    session,
    user: session?.user ?? null,
  }
}

export async function requireSupabaseAuth() {
  const auth = await requireAuth()
  if (!auth.authenticated || !auth.user) {
    return {
      ok: false as const,
      user: null,
      session: null,
    }
  }
  return {
    ok: true as const,
    user: auth.user,
    session: auth.session,
  }
}