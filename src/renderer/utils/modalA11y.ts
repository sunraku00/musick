import { useEffect, useRef } from 'react';

export interface FocusableTarget {
  isConnected?: boolean;
  focus: () => void;
}

export interface KeyEventTargetLike {
  addEventListener: (type: string, listener: (ev: any) => void) => void;
  removeEventListener: (type: string, listener: (ev: any) => void) => void;
}

export interface ModalControllerOptions {
  onCancel: () => void;
  initialFocusEl?: FocusableTarget | null;
  eventTarget?: KeyEventTargetLike;
  getActiveElement?: () => FocusableTarget | null;
}

export function createModalEscapeAndFocusController(options: ModalControllerOptions) {
  let active = false;
  let previousFocus: FocusableTarget | null = null;
  const target: KeyEventTargetLike | null =
    options.eventTarget ?? (typeof window !== 'undefined' ? window : null);
  const readActive =
    options.getActiveElement ??
    (() => (typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null));

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (typeof e.stopPropagation === 'function') e.stopPropagation();
      options.onCancel();
    }
  };

  return {
    activate(overrideInitialFocus?: FocusableTarget | null) {
      if (active) return;
      active = true;
      previousFocus = readActive();
      target?.addEventListener('keydown', onKeyDown);
      const toFocus = overrideInitialFocus ?? options.initialFocusEl;
      if (toFocus && toFocus.isConnected !== false) {
        try {
          toFocus.focus();
        } catch {}
      }
    },
    deactivate() {
      if (!active) return;
      active = false;
      target?.removeEventListener('keydown', onKeyDown);
      const origin = previousFocus;
      previousFocus = null;
      if (origin && origin.isConnected !== false && typeof origin.focus === 'function') {
        try {
          origin.focus();
        } catch {}
      }
    },
  };
}

export function useModalEscapeAndFocus(params: {
  isOpen: boolean;
  onCancel: () => void;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
}): void {
  const { isOpen, onCancel, initialFocusRef } = params;
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    if (!isOpen) return;

    const ctrl = createModalEscapeAndFocusController({
      onCancel: () => onCancelRef.current(),
      initialFocusEl: initialFocusRef?.current ?? null,
    });

    ctrl.activate(initialFocusRef?.current ?? null);
    const timer = setTimeout(() => {
      if (initialFocusRef?.current && initialFocusRef.current.isConnected !== false) {
        try {
          initialFocusRef.current.focus();
        } catch {}
      }
    }, 20);

    return () => {
      clearTimeout(timer);
      ctrl.deactivate();
    };
  }, [isOpen, initialFocusRef]);
}
