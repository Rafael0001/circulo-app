self.addEventListener('push', (event) => {
  let payload = {
    title: 'Círculo',
    body: 'Você recebeu um novo Pulso',
    url: '/',
    tag: 'circulo-pulso',
  }

  try {
    if (event.data) {
      const parsed = event.data.json()
      payload = { ...payload, ...parsed }
    }
  } catch {
    try {
      const text = event.data && event.data.text()
      if (text) payload.body = text
    } catch {
      // keep defaults
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || 'Círculo', {
      body: payload.body || 'Você recebeu um novo Pulso',
      icon: '/notification-icon.png',
      badge: '/notification-badge.png',
      tag: payload.tag || 'circulo-pulso',
      renotify: false,
      data: {
        url: payload.url || '/',
        pulsoId: payload.pulsoId || null,
      },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = event.notification?.data?.url || '/'

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })

      for (const client of allClients) {
        if ('focus' in client) {
          await client.focus()
          if ('navigate' in client) {
            await client.navigate(targetUrl)
          } else {
            client.postMessage({ type: 'circulo-notification-click', url: targetUrl })
          }
          return
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl)
      }
    })(),
  )
})
