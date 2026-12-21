
/** Нейтральный знак приложения: квадрат с кадром и текст «Studio CRM». */
export default function BrandLogo({ className, showText = true }: { className?: string; showText?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className || ''}`} aria-label="Studio CRM">
      <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden="true">
        <rect x="1" y="1" width="30" height="30" rx="9" className="fill-accent" />
        <rect x="8" y="10" width="12" height="12" rx="3" fill="none" stroke="white" strokeWidth="2.2" />
        <path d="M20 14.5l5-3v9l-5-3z" fill="white" />
      </svg>
      {showText && <span className="text-[15px] font-bold text-bright tracking-tight whitespace-nowrap">Studio CRM</span>}
    </span>
  );
}
