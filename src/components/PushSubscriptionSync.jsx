import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { syncPushSubscription } from '../lib/webPush'

export default function PushSubscriptionSync() {
  const { user } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (!user?.id) return undefined
    syncPushSubscription(user.id).catch(() => {})
    return undefined
  }, [user?.id])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined

    const onMessage = (event) => {
      if (event?.data?.type !== 'circulo-notification-click') return
      const url = event.data.url || '/'
      navigate(url)
    }

    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [navigate])

  return null
}
