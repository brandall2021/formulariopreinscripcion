import { Component, input, output } from '@angular/core';

export type ActionButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

@Component({
  selector: 'app-action-button',
  standalone: true,
  template: `
    <button [class]="'action-button action-button--' + variant() + ' focus-ring'" type="button"
      [disabled]="disabled()" [attr.aria-label]="label()" (click)="clicked.emit()">
      @if (icon()) {
        <svg class="action-button__icon" aria-hidden="true" focusable="false"
          [attr.data-icon]="icon()" viewBox="0 0 24 24">
          @switch (icon()) {
            @case ('save') { <path d="M5 4h12l2 2v14H5zM8 4v6h8V4M8 20v-6h8v6" /> }
            @case ('search') { <circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /> }
            @case ('close') { <path d="m6 6 12 12M18 6 6 18" /> }
            @case ('edit') { <path d="m15 5 4 4M4 20l4-.8L20 7l-3-3L5 16l-1 4Z" /> }
            @case ('trash') { <path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" /> }
            @case ('retry') { <path d="M20 7v5h-5M4 17v-5h5M5.6 9a7 7 0 0 1 11.7-2L20 12M4 12l2.7 5a7 7 0 0 0 11.7-2" /> }
            @default { <path d="M12 4v16M4 12h16" /> }
          }
        </svg>
      }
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
    .action-button:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
    .action-button__icon { width: 1.1rem; height: 1.1rem; fill: none; stroke: currentColor;
      stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  `],
})
export class ActionButtonComponent {
  readonly variant = input<ActionButtonVariant>('primary');
  readonly icon = input<string | undefined>();
  readonly label = input.required<string>();
  readonly disabled = input(false);
  readonly clicked = output<void>();
}
