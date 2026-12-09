import { cn } from '@/lib/utils';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Feuille qui monte du bas de l'écran, comme sur Android et iOS :
 * poignée, fermeture en glissant vers le bas, fond assombri, zones sûres.
 */
const BottomSheet: React.FC<BottomSheetProps> = ({ open, onClose, title, children, className }) => {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [dragY, setDragY] = useState(0);
  const startY = useRef<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);

  // Montée / descente animées
  useEffect(() => {
    if (open) {
      const id = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(id);
    }
    setVisible(false);
    setDragY(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!mounted || !open) return null;

  const onTouchStart = (e: React.TouchEvent) => {
    // On ne glisse la feuille que si son contenu est en haut
    if ((panelRef.current?.scrollTop ?? 0) > 0) return;
    startY.current = e.touches[0].clientY;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (startY.current === null) return;
    setDragY(Math.max(0, e.touches[0].clientY - startY.current));
  };
  const onTouchEnd = () => {
    if (startY.current === null) return;
    startY.current = null;
    if (dragY > 90) onClose();
    else setDragY(0);
  };

  return createPortal(
    <div className="fixed inset-0 z-[75] print:hidden" role="presentation">
      <button
        type="button"
        aria-label="Fermer"
        onClick={onClose}
        className={cn(
          'absolute inset-0 h-full w-full bg-canopy-950/45 transition-opacity duration-200',
          visible ? 'opacity-100' : 'opacity-0'
        )}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={panelRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{
          transform: visible ? `translateY(${dragY}px)` : 'translateY(100%)',
          transition: startY.current !== null ? 'none' : undefined,
        }}
        className={cn(
          'absolute inset-x-0 bottom-0 mx-auto max-h-[88dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[22px] bg-white shadow-[0_-8px_30px_rgba(10,42,32,0.18)] transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]',
          'pb-[max(1rem,env(safe-area-inset-bottom))]',
          className
        )}
      >
        <div className="sticky top-0 z-10 bg-white pb-1 pt-2.5">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-stone-300" />
          {title && (
            <p className="mt-3 px-5 text-[17px] font-semibold text-ink">{title}</p>
          )}
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
};

export default BottomSheet;

/** Ligne de liste tactile (style réglages iOS / Material) */
export const SheetRow: React.FC<{
  icon?: React.ComponentType<{ className?: string }>;
  label: React.ReactNode;
  hint?: React.ReactNode;
  active?: boolean;
  danger?: boolean;
  trailing?: React.ReactNode;
  onClick?: () => void;
  as?: 'button' | 'div';
}> = ({ icon: Icon, label, hint, active, danger, trailing, onClick, as = 'button' }) => {
  const Comp: any = as;
  return (
    <Comp
      type={as === 'button' ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'flex min-h-[52px] w-full items-center gap-3.5 px-5 py-2.5 text-left transition-colors active:bg-stone-100',
        active && 'bg-leaf-50'
      )}
    >
      {Icon && (
        <span
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
            danger ? 'bg-red-50 text-red-700' : active ? 'bg-canopy-900 text-white' : 'bg-leaf-50 text-canopy-700'
          )}
        >
          <Icon className="h-5 w-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className={cn('block text-[15px] leading-tight', danger ? 'text-red-700' : 'text-ink', active && 'font-semibold')}>
          {label}
        </span>
        {hint && <span className="mt-0.5 block truncate text-[13px] text-stone-500">{hint}</span>}
      </span>
      {trailing}
    </Comp>
  );
};
