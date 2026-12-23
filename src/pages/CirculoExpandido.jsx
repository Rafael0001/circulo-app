import { Plus, Search, Settings, SlidersHorizontal, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import ExpandedCircleIcon from '../components/ExpandedCircleIcon'
import ExpandedCircleNetworkIcon from '../components/ExpandedCircleNetworkIcon'
import FlorDaVida from '../components/FlorDaVida'
import NavBar from '../components/NavBar'
import NetworkPulsoComposer from '../components/NetworkPulsoComposer'
import PulsoCard from '../components/PulsoCard'
import { useAuth } from '../hooks/useAuth'
import { useFriends } from '../hooks/useFriends'
import { usePulsos } from '../hooks/usePulsos'
import {
  fetchExpandedCircleOverview,
  networkAuthorHint,
  pulsosFromExpandedNetwork,
} from '../lib/expandedCircle'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

function formatPeopleCount(value) {
  const count = Number(value) || 0
  if (count < 1000) return String(count)
  const compact = count / 1000
  return `${compact >= 10 ? Math.round(compact) : compact.toFixed(1).replace(/\.0$/, '')}k`
}

function IndicatorCard({ icon: Icon, iconClass, value, hint }) {
  return (
    <article className="flex items-center gap-3 rounded-[22px] border border-[#efe4d6] bg-white/90 px-3.5 py-3 shadow-[0_10px_28px_rgba(166,139,107,0.08)]">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${iconClass}`}>
        <Icon size={18} strokeWidth={1.8} />
      </span>
      <div className="min-w-0">
        <p className="font-display text-[1.35rem] font-semibold leading-none tracking-[-0.03em] text-[#2e2926]">
          {value}
        </p>
        <p className="mt-1 text-[11px] leading-4 text-[#8d7c6b]">{hint}</p>
      </div>
    </article>
  )
}

export default function CirculoExpandido() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { friends, blockedUsers } = useFriends()
  const { pulsos, hiddenPulsos, criarPulso } = usePulsos()
  const [overview, setOverview] = useState({
    friendsOfFriends: 0,
    expandedCircle: 0,
    circleIds: [],
    authorIds: [],
    via: {},
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)
  const [filter, setFilter] = useState('all')
  const [composerOpen, setComposerOpen] = useState(false)
  const [networkAvatars, setNetworkAvatars] = useState(() => new Map())

  const friendKey = friends.map((friend) => friend.id).join('|')
  const blockKey = blockedUsers.map((item) => item.id).sort().join('|')
  const userId = user?.id ?? null
  const avatarById = useMemo(() => {
    const map = new Map(friends.map((friend) => [friend.id, friend.avatarUrl]))
    networkAvatars.forEach((url, id) => {
      if (url) map.set(id, url)
    })
    if (userId) map.set(userId, user?.user_metadata?.avatar_url || map.get(userId) || null)
    return map
  }, [friends, networkAvatars, user, userId])

  useEffect(() => {
    if (!userId) return undefined

    let cancelled = false

    const load = () => {
      fetchExpandedCircleOverview(userId)
        .then((next) => {
          if (cancelled) return
          setOverview(next)
          setError('')
        })
        .catch(() => {
          if (!cancelled) setError('Não foi possível atualizar esta rede agora.')
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }

    load()

    const onVisible = () => {
      if (document.visibilityState === 'visible') load()
    }

    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      cancelled = true
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId, friendKey, blockKey])

  const hiddenIds = hiddenPulsos.map((pulso) => pulso.id)
  const visibleAuthorIds = filter === 'circle' ? overview.circleIds : overview.authorIds
  const networkPulsos = pulsosFromExpandedNetwork(
    pulsos,
    visibleAuthorIds,
    hiddenIds,
    userId,
    filter,
  )
  const networkAuthorKey = [...new Set(networkPulsos.map((pulso) => pulso.user_id || pulso.author_id))]
    .filter(Boolean)
    .sort()
    .join('|')

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !networkAuthorKey) return undefined

    let cancelled = false
    const ids = networkAuthorKey.split('|')

    supabase
      .from('profiles')
      .select('id, avatar_url')
      .in('id', ids)
      .then(({ data }) => {
        if (cancelled) return
        setNetworkAvatars(new Map((data || []).map((profile) => [profile.id, profile.avatar_url])))
      })

    return () => {
      cancelled = true
    }
  }, [networkAuthorKey])
  const feed = networkPulsos.filter((pulso) => {
    const authorId = pulso.user_id || pulso.author_id
    const hint = networkAuthorHint(authorId, overview, userId)
    const text = `${pulso.author || ''} ${hint} ${pulso.content || ''}`.toLowerCase()
    return !query.trim() || text.includes(query.trim().toLowerCase())
  })

  return (
    <div className="relative mx-auto flex min-h-screen max-w-md flex-col overflow-hidden px-4 pb-28 pt-4">
      <FlorDaVida />

      <div className="relative z-10 flex flex-1 flex-col">
        <header className="mb-5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSearchOpen((open) => !open)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#5c534c] hover:bg-white/70"
            aria-label="Buscar pulsos desta rede"
          >
            <Search size={20} strokeWidth={1.8} />
          </button>
          <p className="font-display text-[1.7rem] italic leading-none tracking-[-0.03em] text-[#3a312b]">
            círculo
          </p>
          <button
            type="button"
            onClick={() => navigate('/configurar-circulos')}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#5c534c] hover:bg-white/70"
            aria-label="Configurações dos círculos"
          >
            <Settings size={20} strokeWidth={1.8} />
          </button>
        </header>

        {searchOpen ? (
          <label className="mb-4 block">
            <span className="sr-only">Buscar pulsos desta rede</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar nesta rede"
              className="w-full rounded-full border border-[#eadfce] bg-white/90 px-4 py-2.5 text-sm text-[#2e2926] outline-none focus:border-[#d4a86d]"
            />
          </label>
        ) : null}

        <section className="mb-5 flex flex-col items-center text-center">
          <div className="relative mb-4 flex h-[5.5rem] w-[5.5rem] items-center justify-center">
            <span className="absolute inset-0 rounded-full border border-[#e4d5f4]" />
            <span className="absolute inset-2 rounded-full border border-[#efe6f8]" />
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#f3e9fb] text-[#7b5ea7]">
              <ExpandedCircleNetworkIcon size={40} />
            </span>
          </div>
          <h1 className="font-display text-[1.85rem] font-semibold leading-none tracking-[-0.03em] text-[#2e2926]">
            Amigos de Amigos
          </h1>
          <p className="mt-2 max-w-[16.5rem] text-sm leading-6 text-[#8d7c6b]">
            Descubra o que está acontecendo através da sua rede.
          </p>
        </section>

        <section className="grid grid-cols-2 gap-3">
          <IndicatorCard
            icon={Users}
            iconClass="bg-[#e7f4ef] text-[#3f8f7c]"
            value={loading ? '—' : formatPeopleCount(overview.friendsOfFriends)}
            hint="amigos de amigos"
          />
          <IndicatorCard
            icon={ExpandedCircleIcon}
            iconClass="bg-[#f3e9fb] text-[#7b5ea7]"
            value={loading ? '—' : formatPeopleCount(overview.expandedCircle)}
            hint="círculo expandido"
          />
        </section>

        <button
          type="button"
          onClick={() => setComposerOpen(true)}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#f15a22] px-4 py-3 text-sm font-semibold text-white shadow-[0_8px_18px_rgba(241,90,34,0.22)]"
        >
          <Plus size={16} strokeWidth={2.2} />
          Criar pulso
        </button>

        {error ? <p className="mt-3 text-sm text-[#b42318]">{error}</p> : null}

        <section className="mt-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-[#2e2926]">Pulsos desta rede</h2>
            <div className="relative">
              <button
                type="button"
                onClick={() => setFilterOpen((open) => !open)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#6d6258] hover:bg-white/80"
                aria-label="Filtrar pulsos desta rede"
                aria-expanded={filterOpen}
              >
                <SlidersHorizontal size={16} strokeWidth={1.8} />
              </button>
              {filterOpen ? (
                <div className="absolute right-0 z-20 mt-1 min-w-[13.5rem] rounded-2xl border border-[#eddcc7] bg-white p-1 shadow-[0_12px_28px_rgba(60,40,20,0.14)]">
                  {[
                    { id: 'all', label: 'Todos' },
                    { id: 'circle', label: 'Amigos de amigos' },
                    { id: 'expanded', label: 'Círculo expandido' },
                  ].map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => {
                        setFilter(option.id)
                        setFilterOpen(false)
                      }}
                      className={`flex w-full rounded-xl px-3 py-2 text-left text-sm ${
                        filter === option.id ? 'bg-[#fff4e4] text-[#5c4634]' : 'text-[#2f2c2a] hover:bg-[#fffaf4]'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <div className="space-y-3">
            {feed.length === 0 ? (
              <p className="rounded-[24px] border border-dashed border-[#eadfce] bg-white/75 px-4 py-6 text-center text-sm text-[#8d7c6b]">
                {query || filter !== 'all'
                  ? 'Nenhum pulso encontrado com esse filtro.'
                  : 'Nenhum pulso desta rede foi compartilhado com você.'}
              </p>
            ) : (
              feed.map((pulso) => (
                <PulsoCard
                  key={pulso.id}
                  pulso={pulso}
                  showAuthorAvatar
                  authorAvatarUrl={avatarById.get(pulso.user_id || pulso.author_id) || null}
                  authorHint={networkAuthorHint(pulso.user_id || pulso.author_id, overview, userId)}
                />
              ))
            )}
          </div>
        </section>
      </div>

      <NetworkPulsoComposer
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        onCreatePulso={criarPulso}
      />

      <NavBar />
    </div>
  )
}
