import { Component, input, output } from '@angular/core';

export type ActionButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

@Component({
  selector: 'app-action-button',
  standalone: true,
  template: `
    <button [class]="'action-button action-button--' + variant()" type="button"
      [disabled]="disabled()" [attr.aria-label]="label()" (click)="clicked.emit()">
      @if (icon()) { <span class="action-button__icon" aria-hidden="true" [attr.data-icon]="icon()">◆</span> }
      <span>{{ label() }}</span>
    </button>
  `,
  styles: [`
    :host { display: inline-flex; }
    .action-button { display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
      min-height: 44px; padding: 10px 16px; border: 1px solid transparent; border-radius: 8px;
      font: inherit; font-weight: 700; cursor: pointer; }
    .action-button--primary { color: #fff; background: var(--blue); }
    .action-button--secondary { color: var(--blue); background: #e5eff7; }
    .action-button--danger { color: #fff; background: var(--danger); }
    .action-button--ghost { color: var(--blue); background: transparent; border-color: var(--blue); }
    .action-button:disabled { opacity: .55; cursor: not-allowed; }
    .action-button:focus-visible { outline: 3px solid var(--gold); outline-offset: 3px; }
  `],
})
export class ActionButtonComponent {
  readonly variant = input<ActionButtonVariant>('primary');
  readonly icon = input<string | undefined>();
  readonly label = input.required<string>();
  readonly disabled = input(false);
  readonly clicked = output<void>();
}
