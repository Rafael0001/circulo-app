import { isSupabaseConfigured, supabase } from './supabase'
import { isBlockedPair } from './blocksStorage'
import { mapFriendRecord, readFriends, upsertStoredFriend, writeFriends } from './friendsStorage'

const DEMO_INVITES_KEY = 'circulo_invite_sessions'
const DEMO_REQUESTS_KEY = 'circulo_connection_requests'
const EXPIRY_MS = 20 * 60 * 1000

export function inviteUrl(token) {
  return `${window.location.origin}/convite/${token}`
}

export function tokenFromScan(raw) {
  if (!raw || typeof raw !== 'string') return null
  const text = raw.trim()

  try {
    const url = new URL(text)
    const match = url.pathname.match(/\/convite\/([^/?#]+)/)
    if (match?.[1]) return decodeURIComponent(match[1])
  } catch {
    // not a URL — maybe a raw token
  }

  if (/^[a-z0-9-]{16,}$/i.test(text)) return text
  return null
}

function readDemoInvites() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DEMO_INVITES_KEY) || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeDemoInvites(invites) {
  localStorage.setItem(DEMO_INVITES_KEY, JSON.stringify(invites))
}

function readDemoRequests() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DEMO_REQUESTS_KEY) || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeDemoRequests(requests) {
  localStorage.setItem(DEMO_REQUESTS_KEY, JSON.stringify(requests))
}

function demoLookup(token, currentUserId) {
  const invite = readDemoInvites().find((item) => item.token === token)
  if (!invite) return { status: 'invalid' }
  if (new Date(invite.expiresAt).getTime() < Date.now()) return { status: 'expired' }

  return {
    status: 'ok',
    expires_at: invite.expiresAt,
    name: invite.name || 'Alguém',
    avatar_url: invite.avatarUrl || null,
    creator_id: invite.userId,
    is_self: Boolean(currentUserId && currentUserId === invite.userId),
    already_friends: readFriends(currentUserId).some((friend) => friend.id === invite.userId),
  }
}

export async function createInvite({ userId, name, avatarUrl }) {
  const expiresAt = new Date(Date.now() + EXPIRY_MS).toISOString()

  if (!isSupabaseConfigured) {
    const token = crypto.randomUUID().replaceAll('-', '')
    writeDemoInvites([
      ...readDemoInvites().filter((item) => item.userId !== userId && new Date(item.expiresAt).getTime() > Date.now()),
      { token, userId, name, avatarUrl, expiresAt },
    ])
    return { token, expiresAt, error: null }
  }

  const { data, error } = await supabase
    .from('qr_sessions')
    .insert({ user_id: userId, expires_at: expiresAt })
    .select('token, expires_at')
    .single()

  if (error) return { token: null, expiresAt: null, error }
  return { token: data.token, expiresAt: data.expires_at, error: null }
}

export async function lookupInvite(token, currentUserId) {
  if (!token) return { status: 'invalid' }

  if (!isSupabaseConfigured) {
    return demoLookup(token, currentUserId)
  }

  const { data, error } = await supabase.rpc('lookup_invite', { invite_token: token })
  if (error || !data) return { status: 'invalid' }
  return data
}

function mapRequestError(error) {
  const message = error?.message || ''
  if (message.includes('self_invite')) return { status: 'self', error: { message: 'Você não pode adicionar a si mesmo.' } }
  if (message.includes('expired_invite')) return { status: 'expired', error: { message: 'Este convite expirou.' } }
  if (message.includes('invalid_invite')) return { status: 'invalid', error: { message: 'Convite inválido.' } }
  if (message.includes('not_authenticated')) return { status: 'auth', error: { message: 'Entre para pedir a conexão.' } }
  if (message.includes('blocked_relationship')) {
    return { status: 'blocked', error: { message: 'Não é possível conectar enquanto houver um bloqueio ativo.' } }
  }
  if (message.includes('invalid_request')) {
    return { status: 'invalid', error: { message: 'Este pedido não está mais disponível.' } }
  }
  return { status: 'error', error }
}

export async function requestInvite(token, currentUser) {
  const currentUserId = currentUser?.id

  if (!isSupabaseConfigured) {
    const invite = demoLookup(token, currentUserId)
    if (invite.status !== 'ok') return { status: invite.status, error: { message: 'Convite inválido ou expirado.' } }
    if (invite.is_self) return { status: 'self', error: { message: 'Você não pode adicionar a si mesmo.' } }
    if (isBlockedPair(currentUserId, invite.creator_id)) {
      return { status: 'blocked', error: { message: 'Não é possível conectar enquanto houver um bloqueio ativo.' } }
    }

    const already =
      readFriends(currentUserId).some((friend) => friend.id === invite.creator_id) &&
      readFriends(invite.creator_id).some((friend) => friend.id === currentUserId)

    if (already) {
      return {
        status: 'already',
        id: invite.creator_id,
        name: invite.name,
        avatar_url: invite.avatar_url,
        error: null,
      }
    }

    const requests = readDemoRequests()
    const existing = requests.find(
      (item) =>
        item.status === 'pending' &&
        ((item.fromUserId === currentUserId && item.toUserId === invite.creator_id) ||
          (item.fromUserId === invite.creator_id && item.toUserId === currentUserId)),
    )

    if (existing) {
      return {
        status: 'pending',
        request_id: existing.id,
        id: invite.creator_id,
        name: invite.name,
        avatar_url: invite.avatar_url,
        incoming: existing.toUserId === currentUserId,
        error: null,
      }
    }

    const request = {
      id: crypto.randomUUID(),
      fromUserId: currentUserId,
      toUserId: invite.creator_id,
      fromName: currentUser?.name || currentUser?.user_metadata?.name || currentUser?.email?.split('@')[0] || 'Você',
      fromAvatar: currentUser?.avatar_url || currentUser?.user_metadata?.avatar_url || null,
      toName: invite.name,
      toAvatar: invite.avatar_url,
      status: 'pending',
      createdAt: new Date().toISOString(),
    }
    writeDemoRequests([request, ...requests])
    writeDemoInvites(readDemoInvites().filter((item) => item.token !== token))

    return {
      status: 'pending',
      request_id: request.id,
      id: invite.creator_id,
      name: invite.name,
      avatar_url: invite.avatar_url,
      incoming: false,
      error: null,
    }
  }

  const { data, error } = await supabase.rpc('request_invite', { invite_token: token })
  if (error) return mapRequestError(error)
  return { ...data, error: null }
}

export async function listConnectionRequests(userId) {
  if (!userId) return []

  if (!isSupabaseConfigured) {
    return readDemoRequests()
      .filter((item) => item.status === 'pending' && (item.fromUserId === userId || item.toUserId === userId))
      .map((item) => ({
        id: item.id,
        from_user_id: item.fromUserId,
        to_user_id: item.toUserId,
        status: item.status,
        created_at: item.createdAt,
        name: item.toUserId === userId ? item.fromName : item.toName,
        avatar_url: item.toUserId === userId ? item.fromAvatar : item.toAvatar,
        incoming: item.toUserId === userId,
      }))
  }

  const { data, error } = await supabase.rpc('list_connection_requests')
  if (error) return []
  return Array.isArray(data) ? data : []
}

export async function acceptConnectionRequest(requestId, userId) {
  if (!requestId || !userId) {
    return { status: 'error', error: { message: 'Não foi possível aceitar o pedido.' } }
  }

  if (!isSupabaseConfigured) {
    const requests = readDemoRequests()
    const request = requests.find((item) => item.id === requestId && item.toUserId === userId && item.status === 'pending')
    if (!request) return { status: 'invalid', error: { message: 'Este pedido não está mais disponível.' } }
    if (isBlockedPair(userId, request.fromUserId)) {
      return { status: 'blocked', error: { message: 'Não é possível conectar enquanto houver um bloqueio ativo.' } }
    }

    upsertStoredFriend(
      userId,
      mapFriendRecord({ id: request.fromUserId, name: request.fromName, avatar_url: request.fromAvatar }),
    )
    upsertStoredFriend(
      request.fromUserId,
      mapFriendRecord({ id: userId, name: request.toName, avatar_url: request.toAvatar }),
    )
    writeDemoRequests(requests.map((item) => (item.id === requestId ? { ...item, status: 'accepted' } : item)))

    return {
      status: 'accepted',
      id: request.fromUserId,
      name: request.fromName,
      avatar_url: request.fromAvatar,
      error: null,
    }
  }

  const { data, error } = await supabase.rpc('accept_connection_request', { request_id: requestId })
  if (error) return mapRequestError(error)
  return { ...data, error: null }
}

export async function declineConnectionRequest(requestId, userId) {
  if (!requestId || !userId) {
    return { status: 'error', error: { message: 'Não foi possível recusar o pedido.' } }
  }

  if (!isSupabaseConfigured) {
    const requests = readDemoRequests()
    const request = requests.find((item) => item.id === requestId && item.toUserId === userId && item.status === 'pending')
    if (!request) return { status: 'invalid', error: { message: 'Este pedido não está mais disponível.' } }
    writeDemoRequests(requests.map((item) => (item.id === requestId ? { ...item, status: 'declined' } : item)))
    return { status: 'declined', id: requestId, error: null }
  }

  const { data, error } = await supabase.rpc('decline_connection_request', { request_id: requestId })
  if (error) return mapRequestError(error)
  return { ...data, error: null }
}

export async function acceptInvite(token, currentUser) {
  const currentUserId = currentUser?.id

  if (!isSupabaseConfigured) {
    const invite = demoLookup(token, currentUserId)
    if (invite.status !== 'ok') return { status: invite.status, error: { message: 'Convite inválido ou expirado.' } }
    if (invite.is_self) return { status: 'self', error: { message: 'Você não pode adicionar a si mesmo.' } }
    if (isBlockedPair(currentUserId, invite.creator_id)) {
      return { status: 'blocked', error: { message: 'Não é possível conectar enquanto houver um bloqueio ativo.' } }
    }

    const other = mapFriendRecord({
      id: invite.creator_id,
      name: invite.name,
      avatar_url: invite.avatar_url,
    })
    const me = mapFriendRecord({
      id: currentUserId,
      name: currentUser?.name || currentUser?.user_metadata?.name || currentUser?.email?.split('@')[0] || 'Você',
      avatar_url: currentUser?.avatar_url,
    })

    const already =
      readFriends(currentUserId).some((friend) => friend.id === invite.creator_id) &&
      readFriends(invite.creator_id).some((friend) => friend.id === currentUserId)

    const snapshotMine = readFriends(currentUserId)
    const snapshotTheirs = readFriends(invite.creator_id)

    try {
      upsertStoredFriend(currentUserId, other)
      upsertStoredFriend(invite.creator_id, me)
      if (
        !readFriends(currentUserId).some((friend) => friend.id === invite.creator_id) ||
        !readFriends(invite.creator_id).some((friend) => friend.id === currentUserId)
      ) {
        throw new Error('incomplete_relationship')
      }
    } catch (error) {
      writeFriends(currentUserId, snapshotMine)
      writeFriends(invite.creator_id, snapshotTheirs)
      return { status: 'error', error }
    }

    return {
      status: already ? 'already' : 'created',
      id: invite.creator_id,
      name: invite.name,
      avatar_url: invite.avatar_url,
      error: null,
    }
  }

  const { data, error } = await supabase.rpc('accept_invite', { invite_token: token })
  if (error) {
    const message = error.message || ''
    if (message.includes('self_invite')) return { status: 'self', error: { message: 'Você não pode adicionar a si mesmo.' } }
    if (message.includes('expired_invite')) return { status: 'expired', error: { message: 'Este convite expirou.' } }
    if (message.includes('invalid_invite')) return { status: 'invalid', error: { message: 'Convite inválido.' } }
    if (message.includes('not_authenticated')) return { status: 'auth', error: { message: 'Entre para aceitar o convite.' } }
    if (message.includes('blocked_relationship')) {
      return { status: 'blocked', error: { message: 'Não é possível conectar enquanto houver um bloqueio ativo.' } }
    }
    return { status: 'error', error }
  }

  return { ...data, error: null }
}

export function formatCountdown(expiresAt) {
  const remaining = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000))
  const minutes = String(Math.floor(remaining / 60)).padStart(2, '0')
  const seconds = String(remaining % 60).padStart(2, '0')
  return { remaining, label: `${minutes}:${seconds}` }
}
