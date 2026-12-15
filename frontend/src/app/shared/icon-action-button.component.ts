import { Component, input, output } from '@angular/core';

export type IconName =
  | 'person-add'
  | 'search'
  | 'chevron-left'
  | 'chevron-right'
  | 'eye'
  | 'eye-off'
  | 'edit'
  | 'person-minus'
  | 'person-check'
  | 'trash'
  | 'mail-forward'
  | 'file-down'
  | 'save'
  | 'close'
  | 'retry';

export type IconButtonType = 'button' | 'submit';
export type IconButtonVariant = 'normal' | 'primary' | 'danger';

@Component({
  selector: 'app-icon-action-button',
  standalone: true,
  styles: [`
    :host { display: inline-flex; vertical-align: middle; }
    .icon-action {
      display: inline-grid; width: 44px; height: 44px; min-width: 44px; min-height: 44px;
      place-items: center; padding: 0; border: 1px solid transparent; border-radius: 8px;
      background: transparent; color: var(--navy); cursor: pointer;
    }
    .icon-action:hover:not(:disabled) { background: #e8f1f8; }
    .icon-action--primary { color: var(--navy); }
    .icon-action--danger { color: var(--red); }
    .icon-action--danger:hover:not(:disabled) { background: #fff0ee; }
    .icon-action:focus-visible { outline: 3px solid var(--gold); outline-offset: 2px; }
    .icon-action:disabled { opacity: .5; cursor: not-allowed; }
    svg {
      width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8;
      stroke-linecap: round; stroke-linejoin: round;
    }
    @media (prefers-reduced-motion: reduce) {
      .icon-action { transition: none; }
    }
  `],
  template: `
    <button
      class="unstyled icon-action"
      [class.icon-action--primary]="variant() === 'primary'"
      [class.icon-action--danger]="variant() === 'danger'"
      [type]="type()"
      [disabled]="disabled()"
      [attr.aria-label]="label()"
      [attr.title]="label()"
      [attr.aria-busy]="busy() ? 'true' : null"
      [attr.aria-expanded]="expanded()"
      (click)="clicked.emit()">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"
           [attr.data-icon]="icon()">
        @switch (icon()) {
          @case ('person-add') {
            <circle cx="9" cy="8" r="3" />
            <path d="M4 20v-1a5 5 0 0 1 10 0v1M19 8v6M16 11h6" />
          }
          @case ('search') {
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          }
          @case ('chevron-left') { <path d="m15 18-6-6 6-6" /> }
          @case ('chevron-right') { <path d="m9 18 6-6-6-6" /> }
          @case ('eye') {
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
          }
          @case ('eye-off') {
            <path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" />
            <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a15 15 0 0 1-3.1 3.9M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7c1 0 1.9-.2 2.8-.5" />
          }
          @case ('edit') {
            <path d="m15 5 4 4M4 20l4-.8L20 7l-3-3L5 16l-1 4Z" />
          }
          @case ('person-minus') {
            <circle cx="9" cy="8" r="3" />
            <path d="M3 20v-1a6 6 0 0 1 12 0v1M17 11h6" />
          }
          @case ('person-check') {
            <circle cx="9" cy="8" r="3" />
            <path d="M3 20v-1a6 6 0 0 1 12 0v1m1-8 2 2 4-4" />
          }
          @case ('trash') {
            <path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" />
          }
          @case ('mail-forward') {
            <path d="M3 6h12v12H3zM3 7l6 5 6-5m2 6h5m-3-3 3 3-3 3" />
          }
          @case ('file-down') {
            <path d="M6 3h8l4 4v14H6zM14 3v5h5m-4 4v7m-3-3 3 3 3-3" />
          }
          @case ('save') { <path d="m5 12 4 4L19 6" /> }
          @case ('close') { <path d="m6 6 12 12M18 6 6 18" /> }
          @case ('retry') {
            <path d="M20 7v5h-5M4 17v-5h5" />
            <path d="M5.6 9a7 7 0 0 1 11.7-2L20 12M4 12l2.7 5a7 7 0 0 0 11.7-2" />
          }
        }
      </svg>
    </button>
  `,
})
export class IconActionButtonComponent {
  readonly icon = input.required<IconName>();
  readonly label = input.required<string>();
  readonly type = input<IconButtonType>('button');
  readonly variant = input<IconButtonVariant>('normal');
  readonly disabled = input(false);
  readonly busy = input(false);
  readonly expanded = input<boolean | null>(null);
  readonly clicked = output<void>();
}
