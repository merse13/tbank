import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react'

export interface SelectOption<T extends string = string> {
  value: T
  label: string
}

interface SelectProps<T extends string = string> {
  id?: string
  value: T
  options: SelectOption<T>[]
  onChange: (value: T) => void
  ariaLabel?: string
  placeholder?: string
  className?: string
  buttonClassName?: string
  menuAlign?: 'left' | 'right'
  compactOnMobile?: boolean
}

export function Select<T extends string = string>({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = 'Выберите...',
  className = '',
  buttonClassName = '',
  menuAlign = 'left',
  compactOnMobile = false,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    Math.max(
      0,
      options.findIndex((opt) => opt.value === value),
    ),
  )
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const generatedId = useId()
  const listboxId = `${id ?? generatedId}-listbox`

  const selectedOption = options.find((opt) => opt.value === value)

  useEffect(() => {
    if (!open) return
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [open])

  const openMenu = () => {
    const idx = options.findIndex((opt) => opt.value === value)
    setActiveIndex(idx >= 0 ? idx : 0)
    setOpen(true)
  }

  const selectOption = (opt: SelectOption<T>) => {
    onChange(opt.value)
    setOpen(false)
    buttonRef.current?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault()
        openMenu()
      }
      return
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        setActiveIndex((prev) => (prev + 1) % options.length)
        break
      case 'ArrowUp':
        event.preventDefault()
        setActiveIndex((prev) => (prev - 1 + options.length) % options.length)
        break
      case 'Home':
        event.preventDefault()
        setActiveIndex(0)
        break
      case 'End':
        event.preventDefault()
        setActiveIndex(options.length - 1)
        break
      case 'Enter':
      case ' ':
        event.preventDefault()
        if (options[activeIndex]) {
          selectOption(options[activeIndex])
        }
        break
      case 'Escape':
        event.preventDefault()
        setOpen(false)
        break
      case 'Tab':
        setOpen(false)
        break
    }
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border bg-white px-3.5 text-left text-sm text-[#141517] transition-colors focus:border-[#141517] focus:outline-none ${
          open ? 'border-[#141517]' : 'border-[#D4D0C7] hover:border-[#B5B0A5]'
        } ${buttonClassName}`}
      >
        {compactOnMobile ? (
          <>
            <span className="relative flex items-center justify-center sm:hidden">
              <SlidersHorizontal className="h-4 w-4 text-[#141517]" aria-hidden="true" />
              {selectedOption && (
                <span
                  className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-[#141517]"
                  aria-hidden="true"
                />
              )}
            </span>
            <span
              className={`hidden truncate sm:inline ${
                selectedOption ? 'text-[#141517]' : 'text-[#5C6066]'
              }`}
            >
              {selectedOption?.label ?? placeholder}
            </span>
            <ChevronDown
              className={`hidden h-4 w-4 shrink-0 text-[#5C6066] transition-transform duration-150 sm:block ${
                open ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </>
        ) : (
          <>
            <span className={selectedOption ? 'truncate' : 'truncate text-[#787C82]'}>
              {selectedOption?.label ?? placeholder}
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[#5C6066] transition-transform duration-150 ${
                open ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </>
        )}
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute z-40 mt-1.5 max-h-60 overflow-auto rounded-xl border border-[#E6E3DC] bg-white p-1.5 shadow-[0_12px_32px_rgba(20,21,23,0.12)] ${
            menuAlign === 'right'
              ? 'right-0 left-auto w-max min-w-[180px] max-w-[calc(100vw-2rem)]'
              : 'right-0 left-0'
          }`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value
            const isActive = idx === activeIndex
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  selectOption(opt)
                }}
                className={`flex min-h-[38px] cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
                  isSelected
                    ? 'bg-[#F3F2EE] font-medium text-[#141517]'
                    : isActive
                      ? 'bg-[#F7F6F2] text-[#141517]'
                      : 'text-[#3F434A]'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <Check
                    className="h-4 w-4 shrink-0 text-[#141517]"
                    aria-hidden="true"
                  />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
