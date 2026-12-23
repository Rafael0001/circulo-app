import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const allowedOrigins = new Set([
  'https://meucirculo.com.br',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
])

function corsHeaders(req: Request) {
  const origin = req.headers.get('Origin') || ''
  return {
    'Access-Control-Allow-Origin': allowedOrigins.has(origin) ? origin : 'https://meucirculo.com.br',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  }
}

function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
  })
}

function readSecretKey() {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy

  const raw = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    return parsed?.default || null
  } catch {
    return null
  }
}

function readPublishableKey() {
  const legacy = Deno.env.get('SUPABASE_ANON_KEY')
  if (legacy) return legacy

  const raw = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    return parsed?.default || null
  } catch {
    return null
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(req) })
  }

  if (req.method !== 'POST') {
    return json(req, { error: 'method_not_allowed' }, 405)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const publishableKey = readPublishableKey()
  const secretKey = readSecretKey()
  const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY')
  const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY')
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:noreply@meucirculo.com.br'

  if (!supabaseUrl || !publishableKey || !secretKey) {
    return json(req, { error: 'server_misconfigured' }, 500)
  }

  if (!vapidPublic || !vapidPrivate) {
    return json(req, { error: 'vapid_not_configured' }, 500)
  }

  const authHeader = req.headers.get('Authorization') || ''
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim()
  if (!jwt) {
    return json(req, { error: 'unauthorized' }, 401)
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: userData, error: userError } = await userClient.auth.getUser(jwt)
  const userId = userData?.user?.id
  if (userError || !userId) {
    return json(req, { error: 'unauthorized' }, 401)
  }

  let pulsoId = ''
  try {
    const body = await req.json()
    pulsoId = typeof body?.pulsoId === 'string' ? body.pulsoId : ''
  } catch {
    return json(req, { error: 'invalid_body' }, 400)
  }

  if (!pulsoId) {
    return json(req, { error: 'missing_pulso_id' }, 400)
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: pulso, error: pulsoError } = await admin
    .from('pulsos')
    .select('id, user_id, is_urgente, created_at, expires_at')
    .eq('id', pulsoId)
    .maybeSingle()

  if (pulsoError || !pulso) {
    return json(req, { error: 'pulso_not_found' }, 404)
  }

  if (pulso.user_id !== userId) {
    return json(req, { error: 'forbidden' }, 403)
  }

  const { data: existingDispatch } = await admin
    .from('pulso_push_dispatches')
    .select('pulso_id')
    .eq('pulso_id', pulsoId)
    .maybeSingle()

  if (existingDispatch) {
    return json(req, { ok: true, duplicate: true, sent: 0 })
  }

  const { error: dispatchInsertError } = await admin.from('pulso_push_dispatches').insert({
    pulso_id: pulsoId,
    recipient_count: 0,
  })

  if (dispatchInsertError) {
    if (dispatchInsertError.code === '23505') {
      return json(req, { ok: true, duplicate: true, sent: 0 })
    }
    return json(req, { error: 'dispatch_lock_failed' }, 500)
  }

  const { data: recipients, error: recipientsError } = await admin.rpc('pulso_push_recipient_ids', {
    p_pulso_id: pulsoId,
  })

  if (recipientsError) {
    await admin.from('pulso_push_dispatches').delete().eq('pulso_id', pulsoId)
    return json(req, { error: 'recipients_failed' }, 500)
  }

  const recipientIds = [...new Set((recipients || []).map((row: { user_id: string }) => row.user_id).filter(Boolean))]

  if (recipientIds.length === 0) {
    await admin.from('pulso_push_dispatches').update({ recipient_count: 0 }).eq('pulso_id', pulsoId)
    return json(req, { ok: true, sent: 0, recipients: 0 })
  }

  const { data: authorProfile } = await admin
    .from('profiles')
    .select('name')
    .eq('id', pulso.user_id)
    .maybeSingle()

  const authorName = (authorProfile?.name || 'Alguém').trim() || 'Alguém'
  const title = pulso.is_urgente ? 'Pulso urgente' : 'Novo Pulso'
  const body = `${authorName} publicou um Pulso`
  const payload = JSON.stringify({
    title,
    body,
    url: `/?pulso=${encodeURIComponent(pulso.id)}`,
    pulsoId: pulso.id,
    tag: `pulso-${pulso.id}`,
  })

  const { data: subscriptions, error: subscriptionsError } = await admin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .in('user_id', recipientIds)

  if (subscriptionsError) {
    await admin.from('pulso_push_dispatches').delete().eq('pulso_id', pulsoId)
    return json(req, { error: 'subscriptions_failed' }, 500)
  }

  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate)

  let sent = 0
  const staleIds: string[] = []

  for (const subscription of subscriptions || []) {
    try {
      await webpush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: {
            p256dh: subscription.p256dh,
            auth: subscription.auth,
          },
        },
        payload,
        { TTL: 60 * 60 },
      )
      sent += 1
    } catch (error) {
      const statusCode = Number(error?.statusCode || error?.status || 0)
      if (statusCode === 404 || statusCode === 410) {
        staleIds.push(subscription.id)
      }
    }
  }

  if (staleIds.length > 0) {
    await admin.from('push_subscriptions').delete().in('id', staleIds)
  }

  await admin
    .from('pulso_push_dispatches')
    .update({ recipient_count: recipientIds.length })
    .eq('pulso_id', pulsoId)

  return json(req, {
    ok: true,
    sent,
    recipients: recipientIds.length,
    staleRemoved: staleIds.length,
  })
})
