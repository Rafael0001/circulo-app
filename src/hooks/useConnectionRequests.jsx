import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import {
  acceptConnectionRequest,
  declineConnectionRequest,
  listConnectionRequests,
} from '../lib/invites'
import { useAuth } from './useAuth'
import { useFriends } from './useFriends'

const ConnectionRequestsContext = createContext(null)

export function ConnectionRequestsProvider({ children }) {
  const { user } = useAuth()
  const { refreshFriends } = useFriends()
  const userId = user?.id ?? null
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(Boolean(userId))

  const refreshRequests = useCallback(async () => {
    if (!userId) {
      setRequests([])
      setLoading(false)
      return []
    }

    const next = await listConnectionRequests(userId)
    setRequests(next)
    setLoading(false)
    return next
  }, [userId])

  useEffect(() => {
    let cancelled = false

    listConnectionRequests(userId).then((next) => {
      if (!cancelled) {
        setRequests(next)
        setLoading(false)
      }
    })

    if (!userId || !isSupabaseConfigured || !supabase) {
      return () => {
        cancelled = true
      }
    }

    const channel = supabase
      .channel(`connection-requests-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'connection_requests', filter: `to_user_id=eq.${userId}` },
        () => {
          listConnectionRequests(userId).then((next) => {
            if (!cancelled) setRequests(next)
          })
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'connection_requests', filter: `from_user_id=eq.${userId}` },
        () => {
          listConnectionRequests(userId).then((next) => {
            if (!cancelled) setRequests(next)
          })
        },
      )
      .subscribe()

    return () => {
      cancelled = true
      supabase.removeChannel(channel)
    }
  }, [userId])

  const acceptRequest = useCallback(
    async (requestId) => {
      const result = await acceptConnectionRequest(requestId, userId)
      if (!result.error) {
        await refreshFriends()
        await refreshRequests()
      }
      return result
    },
    [refreshFriends, refreshRequests, userId],
  )

  const declineRequest = useCallback(
    async (requestId) => {
      const result = await declineConnectionRequest(requestId, userId)
      if (!result.error) await refreshRequests()
      return result
    },
    [refreshRequests, userId],
  )

  const value = useMemo(
    () => ({
      requests,
      incomingRequests: requests.filter((item) => item.incoming),
      outgoingRequests: requests.filter((item) => !item.incoming),
      loading,
      refreshRequests,
      acceptRequest,
      declineRequest,
    }),
    [requests, loading, refreshRequests, acceptRequest, declineRequest],
  )

  return <ConnectionRequestsContext.Provider value={value}>{children}</ConnectionRequestsContext.Provider>
}

/* eslint-disable react-refresh/only-export-components -- hook shares the provider module */
export function useConnectionRequests() {
  const context = useContext(ConnectionRequestsContext)

  if (!context) {
    throw new Error('useConnectionRequests must be used within ConnectionRequestsProvider')
  }

  return context
}
