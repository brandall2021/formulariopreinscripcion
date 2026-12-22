import { Component, input, output } from '@angular/core';

let nextConfirmDialogId = 0;

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  /*
   * This component is presentational only. The caller owns the overlay,
   * focus trap, initial focus, and closing behavior around this dialog.
   */
  template: `
    <div class="confirm-dialog" role="dialog" aria-modal="true"
      [attr.aria-labelledby]="titleId" [attr.aria-describedby]="messageId">
      <h2 [id]="titleId">{{ title() }}</h2>
      <p [id]="messageId">{{ message() }}</p>
      <div class="confirm-dialog__actions">
        <button type="button" class="confirm-dialog__confirm" (click)="confirm.emit()">{{ confirmLabel() }}</button>
        <button type="button" class="confirm-dialog__cancel" (click)="cancel.emit()">Cancelar</button>
      </div>
    </div>
  `,
  styles: [`
    .confirm-dialog { max-width: 32rem; padding: 1.5rem; border: 1px solid var(--line);
      border-radius: var(--radius); background: var(--surface); box-shadow: 0 12px 32px rgba(15,23,42,.2); }
    h2 { margin: 0 0 .75rem; color: var(--navy); }
    p { margin: 0 0 1.25rem; }
    .confirm-dialog__actions { display: flex; justify-content: end; gap: .75rem; flex-wrap: wrap; }
    button { min-height: 44px; padding: 9px 15px; border-radius: 8px; font: inherit; font-weight: 700; cursor: pointer; }
    button:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
    .confirm-dialog__confirm { border: 0; color: #fff; background: var(--danger); }
    .confirm-dialog__cancel { border: 1px solid var(--line); color: var(--ink); background: var(--surface); }
  `],
})
export class ConfirmDialogComponent {
  readonly titleId = `confirm-dialog-title-${++nextConfirmDialogId}`;
  readonly messageId = `confirm-dialog-message-${nextConfirmDialogId}`;
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly confirmLabel = input('Confirmar');
  readonly confirm = output<void>();
  readonly cancel = output<void>();
}
