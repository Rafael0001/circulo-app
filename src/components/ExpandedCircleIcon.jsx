import { useId } from 'react'

const RADIUS = 9.15

const PETAL_CENTERS = Array.from({ length: 6 }, (_, index) => {
  const angle = (Math.PI / 3) * index - Math.PI / 2
  return {
    x: 12 + Math.cos(angle) * RADIUS,
    y: 12 + Math.sin(angle) * RADIUS,
  }
})

export default function ExpandedCircleIcon({ size = 18, className = '' }) {
  const clipId = `expanded-circle-${useId().replace(/:/g, '')}`

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="12" cy="12" r={RADIUS} />
        </clipPath>
      </defs>
      <circle cx="12" cy="12" r={RADIUS} stroke="currentColor" strokeWidth="1.45" />
      <g clipPath={`url(#${clipId})`}>
        {PETAL_CENTERS.map((center) => (
          <circle
            key={`${center.x}-${center.y}`}
            cx={center.x}
            cy={center.y}
            r={RADIUS}
            stroke="currentColor"
            strokeWidth="1.45"
          />
        ))}
      </g>
    </svg>
  )
}
