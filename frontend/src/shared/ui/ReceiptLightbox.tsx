import { useEffect } from 'react'
import { X } from 'lucide-react'

interface ReceiptLightboxProps {
  url: string | null
  onClose: () => void
}

export function ReceiptLightbox({ url, onClose }: ReceiptLightboxProps) {
  useEffect(() => {
    if (!url) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [url, onClose])

  if (!url) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141517]/75 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Просмотр чека"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] max-w-2xl overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white p-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть просмотр чека"
          className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-xl bg-white/95 text-[#141517] shadow-sm ring-1 ring-[#E6E3DC] hover:bg-[#F7F6F2]"
        >
          <X className="h-5 w-5" />
        </button>
        <img
          src={url}
          alt="Подтверждающий чек расхода"
          className="max-h-[82vh] w-auto rounded-xl object-contain"
        />
      </div>
    </div>
  )
}
