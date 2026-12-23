import { Home, Plus, User, Sparkles } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import ExpandedCircleIcon from './ExpandedCircleIcon'
import { useConnectionRequests } from '../hooks/useConnectionRequests'

const navItems = [
  { label: 'Círculo', to: '/', icon: Home, end: true },
  {
    label: 'Círculo Expandido',
    to: '/circulo-expandido',
    icon: ExpandedCircleIcon,
    ariaLabel: 'Círculo Expandido',
    stacked: true,
  },
  { label: 'Amigos', to: '/adicionar-amigo', icon: Plus },
  { label: 'Pulso', to: '/criar-pulso', icon: Sparkles },
  { label: 'Perfil', to: '/perfil', icon: User },
]

export default function NavBar({ tone = 'default' }) {
  const { incomingRequests } = useConnectionRequests()
  const pendingCount = incomingRequests.length
  const invite = tone === 'invite'

  return (
    <nav
      className={`safe-x fixed inset-x-0 bottom-0 z-40 mx-auto flex w-full max-w-md items-center justify-around px-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${
        invite
          ? 'bg-[#fff8ef] pt-2'
          : 'border-t border-[#eadbcb] bg-[#fffaf4]/90 pt-3 backdrop-blur-sm'
      }`}
    >
      {navItems.map(({ label, to, icon: Icon, end, ariaLabel, stacked }) => {
        const isPlus = invite && to === '/adicionar-amigo'
        return (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-label={ariaLabel || label}
            className={({ isActive }) =>
              `relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-full px-1 py-2 text-[10px] font-medium transition ${
                invite
                  ? 'text-[#ff852b]'
                  : isActive
                    ? 'text-[#8a5e3b]'
                    : 'text-[#8a7a6d]'
              }`
            }
          >
            <span
              className={`relative ${
                isPlus
                  ? 'flex h-12 w-12 items-center justify-center rounded-full bg-[#ff852b] text-white shadow-[0_8px_16px_rgba(255,133,43,0.28)]'
                  : ''
              }`}
            >
              <Icon size={isPlus ? 26 : to === '/circulo-expandido' ? 20 : invite ? 22 : 18} />
              {to === '/adicionar-amigo' && pendingCount > 0 ? (
                <span
                  className={`absolute flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-semibold text-white ${
                    invite ? '-right-1 -top-1 bg-[#3e312a]' : '-right-2 -top-1 bg-[#8f6545]'
                  }`}
                >
                  {pendingCount > 9 ? '9+' : pendingCount}
                </span>
              ) : null}
            </span>
            {invite ? null : stacked ? (
              <span className="text-center leading-[1.05]">
                <span className="block">Círculo</span>
                <span className="block">Expandido</span>
              </span>
            ) : (
              <span className="max-w-full truncate">{label}</span>
            )}
          </NavLink>
        )
      })}
    </nav>
  )
}
