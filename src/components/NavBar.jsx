import { Home, Plus, User, Sparkles } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import ExpandedCircleIcon from './ExpandedCircleIcon'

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

export default function NavBar() {
  return (
    <nav className="safe-x fixed inset-x-0 bottom-0 z-40 mx-auto flex w-full max-w-md items-center justify-around border-t border-[#eadbcb] bg-[#fffaf4]/90 px-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-sm">
      {navItems.map(({ label, to, icon: Icon, end, ariaLabel, stacked }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          aria-label={ariaLabel || label}
          className={({ isActive }) =>
            `relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-full px-1 py-2 text-[10px] font-medium transition ${
              isActive ? 'text-[#8a5e3b]' : 'text-[#8a7a6d]'
            }`
          }
        >
          <Icon size={to === '/circulo-expandido' ? 20 : 18} />
          {stacked ? (
            <span className="text-center leading-[1.05]">
              <span className="block">Círculo</span>
              <span className="block">Expandido</span>
            </span>
          ) : (
            <span className="max-w-full truncate">{label}</span>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
