import { describe, it, expect, vi } from 'vitest';
import { createModalEscapeAndFocusController } from '../../src/renderer/utils/modalA11y';

interface FakeElement {
  id: string;
  isConnected: boolean;
  focus: () => void;
}

function createFakeDom() {
  const listeners = new Map<string, Set<(ev: any) => void>>();
  let activeElement: FakeElement | null = null;

  const makeElement = (id: string, isConnected = true): FakeElement => {
    const el: FakeElement = {
      id,
      isConnected,
      focus: vi.fn(() => {
        if (el.isConnected) {
          activeElement = el;
        }
      }),
    };
    return el;
  };

  const target = {
    addEventListener: (type: string, fn: (ev: any) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (ev: any) => void) => {
      listeners.get(type)?.delete(fn);
    },
    dispatchKeyDown: (key: string) => {
      const ev = {
        key,
        defaultPrevented: false,
        propagationStopped: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {
          this.propagationStopped = true;
        },
      };
      for (const fn of Array.from(listeners.get('keydown') || [])) {
        fn(ev);
      }
      return ev;
    },
    getActiveElement: () => activeElement,
    setActiveElement: (el: FakeElement | null) => {
      activeElement = el;
    },
  };

  return { makeElement, target };
}

describe('UI Redesign TDD — Escape Modal = BATAL & Pengembalian Fokus (Langkah C.1)', () => {
  it('Escape pada modal Hapus Playlist memanggil onCancel (BATAL), TIDAK memanggil onConfirm, dan mengembalikan fokus ke tombol asal', () => {
    const { makeElement, target } = createFakeDom();
    const triggerDeleteBtn = makeElement('btn-delete-playlist');
    const modalCancelBtn = makeElement('btn-modal-cancel');
    target.setActiveElement(triggerDeleteBtn);

    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const ctrl = createModalEscapeAndFocusController({
      onCancel: () => {
        onCancel();
        ctrl.deactivate();
      },
      initialFocusEl: modalCancelBtn,
      eventTarget: target,
      getActiveElement: target.getActiveElement,
    });

    ctrl.activate();
    expect(target.getActiveElement()?.id).toBe('btn-modal-cancel');

    const ev = target.dispatchKeyDown('Escape');
    expect(ev.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(target.getActiveElement()?.id).toBe('btn-delete-playlist');
  });

  it('Escape pada modal Konfirmasi Duplikat Antrean membatalkan penambahan duplikat dan mengembalikan fokus ke tombol Tambah ke Antrean', () => {
    const { makeElement, target } = createFakeDom();
    const addToQueueBtn = makeElement('btn-add-to-queue-row-3');
    const cancelDupBtn = makeElement('btn-cancel-duplicate-queue');
    target.setActiveElement(addToQueueBtn);

    const confirmDuplicateQueue = vi.fn();
    const cancelDuplicateQueue = vi.fn();

    const ctrl = createModalEscapeAndFocusController({
      onCancel: () => {
        cancelDuplicateQueue();
        ctrl.deactivate();
      },
      initialFocusEl: cancelDupBtn,
      eventTarget: target,
      getActiveElement: target.getActiveElement,
    });

    ctrl.activate();
    expect(target.getActiveElement()?.id).toBe('btn-cancel-duplicate-queue');

    target.dispatchKeyDown('Escape');
    expect(cancelDuplicateQueue).toHaveBeenCalledTimes(1);
    expect(confirmDuplicateQueue).not.toHaveBeenCalled();
    expect(target.getActiveElement()?.id).toBe('btn-add-to-queue-row-3');
  });

  it('tombol selain Escape (mis. Enter atau huruf) di dalam modal tidak memicu pembatalan', () => {
    const { makeElement, target } = createFakeDom();
    const originBtn = makeElement('btn-create-playlist-sidebar');
    const nameInput = makeElement('input-playlist-name');
    target.setActiveElement(originBtn);

    const onCancel = vi.fn();
    const ctrl = createModalEscapeAndFocusController({
      onCancel,
      initialFocusEl: nameInput,
      eventTarget: target,
      getActiveElement: target.getActiveElement,
    });

    ctrl.activate();
    target.dispatchKeyDown('a');
    target.dispatchKeyDown('Enter');
    expect(onCancel).not.toHaveBeenCalled();
    expect(target.getActiveElement()?.id).toBe('input-playlist-name');

    ctrl.deactivate();
    expect(target.getActiveElement()?.id).toBe('btn-create-playlist-sidebar');
  });

  it('klik tombol Batal secara manual (deactivate tanpa Escape) tetap mengembalikan fokus ke elemen pemicu', () => {
    const { makeElement, target } = createFakeDom();
    const restoreBtn = makeElement('btn-restore-library');
    const cancelRestoreBtn = makeElement('btn-cancel-restore');
    target.setActiveElement(restoreBtn);

    const ctrl = createModalEscapeAndFocusController({
      onCancel: vi.fn(),
      initialFocusEl: cancelRestoreBtn,
      eventTarget: target,
      getActiveElement: target.getActiveElement,
    });

    ctrl.activate();
    expect(target.getActiveElement()?.id).toBe('btn-cancel-restore');

    // Simulasi klik tombol Batal -> modal ditutup -> deactivate()
    ctrl.deactivate();
    expect(target.getActiveElement()?.id).toBe('btn-restore-library');
  });

  it('jika elemen pemicu sudah terlepas dari DOM (isConnected = false), penutupan modal aman tanpa galat', () => {
    const { makeElement, target } = createFakeDom();
    const detachedTrigger = makeElement('btn-transient', true);
    const modalBtn = makeElement('btn-modal-cancel', true);
    target.setActiveElement(detachedTrigger);

    const ctrl = createModalEscapeAndFocusController({
      onCancel: vi.fn(),
      initialFocusEl: modalBtn,
      eventTarget: target,
      getActiveElement: target.getActiveElement,
    });

    ctrl.activate();
    detachedTrigger.isConnected = false;

    expect(() => ctrl.deactivate()).not.toThrow();
    expect(target.getActiveElement()?.id).toBe('btn-modal-cancel');
  });
});
