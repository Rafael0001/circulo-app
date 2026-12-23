import { isBlockedPair } from './blocksStorage'
import { readFriends } from './friendsStorage'
import { isSupabaseConfigured, supabase } from './supabase'

const EMPTY_OVERVIEW = {
  friendsOfFriends: 0,
  expandedCircle: 0,
  circleIds: [],
  authorIds: [],
}

function uniqueIds(ids) {
  return [...new Set((ids || []).filter(Boolean))]
}

function localNeighbors(userId) {
  return readFriends(userId)
    .map((friend) => friend.id)
    .filter((friendId) => friendId && friendId !== userId && !isBlockedPair(userId, friendId))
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
  return {
    friendsOfFriends: circleIds.length,
    expandedCircle: authorIds.length,
    circleIds,
    authorIds,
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

  return {
    friendsOfFriends: Number.isFinite(friendsOfFriends) ? friendsOfFriends : circleIds.length,
    expandedCircle: Number.isFinite(expandedCircle) ? expandedCircle : authorIds.length,
    circleIds: hasCircleIds ? circleIds : authorIds,
    authorIds,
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
