const RADIUS = 36

function circleCenters() {
  const centers = [{ x: 0, y: 0 }]
  const ring = (count, distance, offset = 0) => {
    for (let index = 0; index < count; index += 1) {
      const angle = offset + (Math.PI * 2 * index) / count
      centers.push({
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance,
      })
    }
  }

  ring(6, RADIUS)
  ring(6, RADIUS * Math.sqrt(3), Math.PI / 6)
  ring(12, RADIUS * 2)
  ring(6, RADIUS * 3)
  ring(12, RADIUS * Math.sqrt(7), Math.atan(Math.sqrt(3) / 5))
  return centers
}

const CENTERS = circleCenters()
const DOTS = [
  { x: 28, y: 86, color: '#f0a15a' },
  { x: 312, y: 74, color: '#7ccdc2' },
  { x: 54, y: 168, color: '#ad9ae9' },
  { x: 338, y: 196, color: '#f0c575' },
  { x: 22, y: 268, color: '#7ccdc2' },
  { x: 356, y: 302, color: '#e8a07a' },
  { x: 78, y: 392, color: '#ad9ae9' },
  { x: 318, y: 428, color: '#f0a15a' },
  { x: 46, y: 512, color: '#f0c575' },
  { x: 342, y: 548, color: '#7ccdc2' },
  { x: 96, y: 640, color: '#e8a07a' },
  { x: 300, y: 688, color: '#ad9ae9' },
]

export default function FlorDaVida() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <svg
        className="absolute left-1/2 top-1/2 h-[160%] w-[180%] -translate-x-1/2 -translate-y-1/2 opacity-[0.08]"
        viewBox="-180 -180 360 360"
        fill="none"
      >
        {CENTERS.map((center, index) => (
          <circle
            key={`${center.x}-${center.y}-${index}`}
            cx={center.x}
            cy={center.y}
            r={RADIUS}
            stroke={index % 3 === 0 ? '#c4a27a' : index % 3 === 1 ? '#7ccdc2' : '#ad9ae9'}
            strokeWidth="0.9"
          />
        ))}
      </svg>
      <svg className="absolute inset-0 h-full w-full opacity-70" viewBox="0 0 390 760" fill="none">
        {DOTS.map((dot) => (
          <circle key={`${dot.x}-${dot.y}`} cx={dot.x} cy={dot.y} r="2.4" fill={dot.color} />
        ))}
      </svg>
    </div>
  )
}
