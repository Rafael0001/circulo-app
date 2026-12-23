const PULSO_PATH = /^\/(?:\?pulso=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/i
const REQUEST_PATH =
  /^\/adicionar-amigo(?:\?pedido=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/i

export function safeNotificationPath(url) {
  if (typeof url !== 'string') return '/'
  const trimmed = url.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('://')) {
    return '/'
  }
  return PULSO_PATH.test(trimmed) || REQUEST_PATH.test(trimmed) ? trimmed : '/'
}
