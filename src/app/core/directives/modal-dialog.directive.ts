import {
  AfterViewInit,
  Directive,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  OnDestroy,
  Output
} from '@angular/core';

/**
 * Opens a native `<dialog>` with `showModal()` so it is centred in the top
 * layer above the shell, and closes it cleanly when Angular removes it.
 *
 * Dismissal (Escape, backdrop click) is surfaced through `dismissed` so each
 * component keeps full control over its own state and unsaved-work guards.
 */
@Directive({
  selector: 'dialog[appModal]',
  standalone: true
})
export class ModalDialogDirective implements AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLDialogElement>>(ElementRef);

  /** Set to false while a save is in flight to ignore Escape and backdrop clicks. */
  @Input('modalDismissible') dismissible = true;

  /** Emitted when the user dismisses the dialog with Escape or a backdrop click. */
  @Output() readonly dismissed = new EventEmitter<void>();

  private get dialog(): HTMLDialogElement {
    return this.host.nativeElement;
  }

  /** Element that opened the dialog, so focus can be handed back on close. */
  private opener: HTMLElement | null = null;

  ngAfterViewInit(): void {
    const active = document.activeElement;
    this.opener = active instanceof HTMLElement && active !== document.body ? active : null;

    // Make the panel itself focusable so clicks on non-interactive chrome
    // (titles, padding, descriptions) keep focus inside the modal.
    const shell = this.dialog.querySelector<HTMLElement>('.modal-shell');
    if (shell && !shell.hasAttribute('tabindex')) {
      shell.setAttribute('tabindex', '-1');
    }

    if (!this.dialog.open) {
      this.dialog.showModal();
    }
  }

  ngOnDestroy(): void {
    const opener = this.opener;
    if (this.dialog.open) {
      this.dialog.close();
    }
    if (!opener?.isConnected) return;

    // Restore focus when the browser left it on <body> (for example after a
    // click on the backdrop or panel chrome), but never steal focus from a
    // dialog that opened in this dialog's place.
    const active = document.activeElement;
    const focusLost = !active || active === document.body || active === this.dialog || this.dialog.contains(active);
    if (focusLost && active !== opener) {
      opener.focus({ preventScroll: true });
    }
  }

  @HostListener('cancel', ['$event'])
  onCancel(event: Event): void {
    event.preventDefault();
    if (this.dismissible) {
      this.dismissed.emit();
    }
  }

  @HostListener('click', ['$event'])
  onClick(event: MouseEvent): void {
    if (!this.dismissible || event.target !== this.dialog) return;

    // Keyboard activation reports (0, 0), so also verify the pointer really
    // landed outside the dialog panel before treating it as a backdrop click.
    const rect = this.dialog.getBoundingClientRect();
    const outside =
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom;

    if (outside) {
      this.dismissed.emit();
    }
  }

  /**
   * Keep keyboard focus cycling inside the dialog. Native modal dialogs make
   * the page inert, but some browsers still let Tab escape to browser chrome
   * from the last control, so wrap explicitly at both ends.
   */
  @HostListener('keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;

    const focusable = this.focusableElements();
    if (!focusable.length) {
      event.preventDefault();
      return;
    }

    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const index = active ? focusable.indexOf(active) : -1;

    if (event.shiftKey) {
      if (index <= 0) {
        event.preventDefault();
        focusable[focusable.length - 1].focus();
      }
    } else if (index === -1 || index === focusable.length - 1) {
      event.preventDefault();
      focusable[0].focus();
    }
  }

  private focusableElements(): HTMLElement[] {
    const selector = [
      'a[href]',
      'button:not([disabled])',
      'input:not([disabled]):not([type="hidden"])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      '[tabindex]:not([tabindex="-1"])'
    ].join(',');
    return Array.from(this.dialog.querySelectorAll<HTMLElement>(selector)).filter(
      element => element.getClientRects().length > 0 && element.getAttribute('aria-hidden') !== 'true'
    );
  }
}
