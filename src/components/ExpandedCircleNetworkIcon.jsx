const NODES = [
  { x: 12, y: 6.2, r: 3.25 },
  { x: 6.25, y: 10.6, r: 3.25 },
  { x: 17.75, y: 10.6, r: 3.25 },
  { x: 8.2, y: 17.3, r: 3.25 },
  { x: 15.8, y: 17.3, r: 3.25 },
]

export default function ExpandedCircleNetworkIcon({ size = 18, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10.15" stroke="currentColor" strokeWidth="1.35" />
      {NODES.map((node) => (
        <path
          key={`link-${node.x}-${node.y}`}
          d={`M12 12.35 L${node.x} ${node.y}`}
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      ))}
      {NODES.map((node) => (
        <circle key={`${node.x}-${node.y}`} cx={node.x} cy={node.y} r={node.r} fill="currentColor" />
      ))}
      <circle cx="12" cy="12.35" r="1.55" fill="currentColor" />
    </svg>
  )
}
