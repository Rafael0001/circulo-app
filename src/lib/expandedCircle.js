import { isBlockedPair } from './blocksStorage'
import { readFriends } from './friendsStorage'
import { isSupabaseConfigured, supabase } from './supabase'

const EMPTY_OVERVIEW = {
  friendsOfFriends: 0,
  expandedCircle: 0,
  circleIds: [],
  authorIds: [],
  via: {},
}

function uniqueIds(ids) {
  return [...new Set((ids || []).filter(Boolean))]
}

function localNeighbors(userId) {
  return readFriends(userId)
    .map((friend) => friend.id)
    .filter((friendId) => friendId && friendId !== userId && !isBlockedPair(userId, friendId))
}

function localName(userId, personId) {
  const match = readFriends(userId).find((friend) => friend.id === personId)
  return match?.name || 'Amigo'
}

function localNetworkName(userId, personId, firstIds) {
  const direct = readFriends(userId).find((friend) => friend.id === personId)
  if (direct?.name) return direct.name

  for (const friendId of firstIds) {
    const match = readFriends(friendId).find((friend) => friend.id === personId)
    if (match?.name) return match.name
  }

  return 'Amigo'
}

function pickViaName(candidates) {
  return [...candidates].sort((left, right) => left.localeCompare(right, 'pt-BR'))[0] || 'Amigo'
}

export function computeLocalExpandedCircle(userId) {
  if (!userId) return EMPTY_OVERVIEW

  const firstIds = new Set(localNeighbors(userId))
  const secondIds = new Set()

  for (const friendId of firstIds) {
    for (const neighborId of localNeighbors(friendId)) {
      if (neighborId === userId || firstIds.has(neighborId) || isBlockedPair(userId, neighborId)) {
        continue
      }
      secondIds.add(neighborId)
    }
  }

  const thirdIds = new Set()
  for (const personId of secondIds) {
    for (const neighborId of localNeighbors(personId)) {
      if (
        neighborId === userId ||
        firstIds.has(neighborId) ||
        secondIds.has(neighborId) ||
        isBlockedPair(userId, neighborId)
      ) {
        continue
      }
      thirdIds.add(neighborId)
    }
  }

  const circleIds = uniqueIds([...secondIds])
  const authorIds = uniqueIds([...secondIds, ...thirdIds])
  const via = {}

  for (const personId of circleIds) {
    const names = []
    for (const friendId of firstIds) {
      if (localNeighbors(friendId).includes(personId)) {
        names.push(localName(userId, friendId))
      }
    }
    via[personId] = { degree: 2, name: pickViaName(names) }
  }

  for (const personId of uniqueIds([...thirdIds])) {
    const names = []
    for (const connectorId of secondIds) {
      if (localNeighbors(connectorId).includes(personId)) {
        names.push(localNetworkName(userId, connectorId, firstIds))
      }
    }
    via[personId] = { degree: 3, name: pickViaName(names) }
  }

  return {
    friendsOfFriends: circleIds.length,
    expandedCircle: authorIds.length,
    circleIds,
    authorIds,
    via,
  }
}

function normalizeOverview(payload) {
  const hasCircleIds = Array.isArray(payload?.circle_ids)
  const circleIds = uniqueIds(hasCircleIds ? payload.circle_ids : [])
  const authorIds = uniqueIds(
    Array.isArray(payload?.author_ids) ? payload.author_ids : circleIds,
  )
  const friendsOfFriends = Number(payload?.friends_of_friends)
  const expandedCircle = Number(payload?.expanded_circle)
  const via = {}

  if (payload?.via && typeof payload.via === 'object' && !Array.isArray(payload.via)) {
    for (const [personId, entry] of Object.entries(payload.via)) {
      const name = typeof entry?.name === 'string' ? entry.name.trim() : ''
      const degree = Number(entry?.degree)
      if (!personId || !name) continue
      via[personId] = {
        degree: degree === 3 ? 3 : 2,
        name,
      }
    }
  }

  return {
    friendsOfFriends: Number.isFinite(friendsOfFriends) ? friendsOfFriends : circleIds.length,
    expandedCircle: Number.isFinite(expandedCircle) ? expandedCircle : authorIds.length,
    circleIds: hasCircleIds ? circleIds : authorIds,
    authorIds,
    via,
  }
}

export async function fetchExpandedCircleOverview(userId) {
  if (!userId) return EMPTY_OVERVIEW

  if (!isSupabaseConfigured || !supabase) {
    return computeLocalExpandedCircle(userId)
  }

  const { data, error } = await supabase.rpc('expanded_circle_overview')
  if (error) throw error
  return normalizeOverview(data)
}

export function isNetworkPulso(pulso) {
  return pulso?.audience === 'friends_of_friends' || pulso?.audience === 'expanded_circle'
}

export function isCirclePulso(pulso) {
  return !isNetworkPulso(pulso)
}

export function networkAuthorHint(authorId, overview, viewerId) {
  if (!authorId) return ''
  if (viewerId && authorId === viewerId) return 'Seu pulso nesta rede'

  const entry = overview?.via?.[authorId]
  if (!entry?.name) return ''
  if (entry.degree === 3) return `Amigo de ${entry.name} · círculo expandido`
  return `Amigo de ${entry.name}`
}

export function pulsosFromExpandedNetwork(
  pulsos,
  authorIds,
  hiddenIds = [],
  viewerId = null,
  filter = 'all',
) {
  const authors = new Set(authorIds || [])
  const hidden = new Set(hiddenIds || [])

  return (pulsos || []).filter((pulso) => {
    if (hidden.has(pulso.id)) return false

    const authorId = pulso.user_id || pulso.author_id
    const ownNetwork = Boolean(viewerId) && authorId === viewerId && isNetworkPulso(pulso)
    if (!ownNetwork && !authors.has(authorId)) return false

    if (filter === 'circle' && ownNetwork) {
      return pulso.audience === 'friends_of_friends'
    }

    return true
  })
}
