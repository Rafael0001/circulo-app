export default function CirculoWordmark() {
  return (
    <div className="relative flex items-center gap-1.5">
      <svg className="pointer-events-none absolute -left-2 -top-3 h-8 w-[4.6rem]" viewBox="0 0 92 36" aria-hidden="true">
        <path
          d="M8 28C18 8 42 2 70 8"
          fill="none"
          stroke="#FF6C03"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
        <circle cx="17" cy="17" r="16" fill="#FF6C03" />
        <circle cx="12.2" cy="14.2" r="1.5" fill="#fff" />
        <circle cx="21.8" cy="14.2" r="1.5" fill="#fff" />
        <path
          d="M11.4 20.2c1.8 2.6 9.4 2.6 11.2 0"
          fill="none"
          stroke="#fff"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
      <span className="qr-invite-wordmark relative text-[2.05rem] leading-none text-[#40333a]">círculo</span>
      <svg className="pointer-events-none absolute -bottom-2 right-[-0.4rem] h-5 w-16" viewBox="0 0 64 20" aria-hidden="true">
        <path
          d="M4 6C22 16 44 16 60 8"
          fill="none"
          stroke="#FF6C03"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
    </div>
  )
}
