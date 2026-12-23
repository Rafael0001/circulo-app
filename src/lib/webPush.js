import { isSupabaseConfigured, supabase } from './supabase'
import { isIosDevice, isStandaloneDisplay } from './pwa'

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || ''

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const output = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i)
  }
  return output
}

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

export function pushPermissionState() {
  if (!isPushSupported()) return 'unsupported'
  return Notification.permission
}

export function pushAvailability() {
  if (!isPushSupported()) {
    return {
      supported: false,
      reason: 'Este navegador não suporta notificações push.',
    }
  }

  if (!VAPID_PUBLIC_KEY) {
    return {
      supported: false,
      reason: 'As notificações push ainda não foram configuradas neste ambiente.',
    }
  }

  if (isIosDevice() && !isStandaloneDisplay()) {
    return {
      supported: false,
      reason: 'No iPhone/iPad, adicione o Círculo à Tela de Início e abra o app por lá para ativar as notificações.',
    }
  }

  return { supported: true, reason: '' }
}

async function getRegistration() {
  if (!('serviceWorker' in navigator)) return null
  const existing = await navigator.serviceWorker.getRegistration()
  if (existing) return existing
  return navigator.serviceWorker.ready
}

export async function getExistingPushSubscription() {
  const registration = await getRegistration()
  if (!registration?.pushManager) return null
  return registration.pushManager.getSubscription()
}

async function persistSubscription(userId, subscription) {
  if (!isSupabaseConfigured || !supabase || !userId || !subscription) {
    return { error: { message: 'Não foi possível salvar a assinatura.' } }
  }

  const json = subscription.toJSON()
  const endpoint = json.endpoint
  const p256dh = json.keys?.p256dh
  const auth = json.keys?.auth

  if (!endpoint || !p256dh || !auth) {
    return { error: { message: 'Assinatura push inválida.' } }
  }

  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint,
      p256dh,
      auth,
      user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 240) : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'endpoint' },
  )

  return { error }
}

export async function enablePushNotifications(userId) {
  const availability = pushAvailability()
  if (!availability.supported) {
    return { error: { message: availability.reason } }
  }

  if (!userId) {
    return { error: { message: 'Faça login para ativar as notificações.' } }
  }

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    return { error: { message: 'Permissão de notificação não concedida.' } }
  }

  const registration = await getRegistration()
  if (!registration?.pushManager) {
    return { error: { message: 'Service Worker indisponível. Abra o app instalado ou recarregue a página.' } }
  }

  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    })
  }

  const { error } = await persistSubscription(userId, subscription)
  if (error) {
    return { error: { message: error.message || 'Não foi possível registrar o dispositivo.' } }
  }

  return { error: null, subscription }
}

export async function syncPushSubscription(userId) {
  if (!userId || !pushAvailability().supported) return { error: null }
  if (Notification.permission !== 'granted') return { error: null }

  const subscription = await getExistingPushSubscription()
  if (!subscription) return { error: null }
  return persistSubscription(userId, subscription)
}

export async function disablePushNotifications(userId) {
  const subscription = await getExistingPushSubscription()
  if (subscription) {
    try {
      await subscription.unsubscribe()
    } catch {
      // ignore
    }

    if (isSupabaseConfigured && supabase && userId) {
      await supabase
        .from('push_subscriptions')
        .delete()
        .eq('user_id', userId)
        .eq('endpoint', subscription.endpoint)
    }
  }

  return { error: null }
}

export async function notifyPulsoPublished(pulsoId) {
  if (!pulsoId || !isSupabaseConfigured || !supabase) return { error: null }

  const { data, error } = await supabase.functions.invoke('notify-pulso', {
    body: { pulsoId },
  })

  return { data, error }
}

export async function notifyConnectionRequest(requestId) {
  if (!requestId || !isSupabaseConfigured || !supabase) return { error: null }

  const { data, error } = await supabase.functions.invoke('notify-connection-request', {
    body: { requestId },
  })

  return { data, error }
}
