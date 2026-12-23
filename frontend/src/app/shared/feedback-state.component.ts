import { Component, input, output } from '@angular/core';

export type FeedbackKind = 'loading' | 'empty' | 'error';

@Component({
  selector: 'app-feedback-state',
  standalone: true,
  template: `
    <div [class]="'feedback-state feedback-state--' + kind()"
      [attr.role]="kind() === 'error' ? 'alert' : 'status'" [attr.aria-live]="kind() === 'error' ? 'assertive' : 'polite'">
      <p>{{ message() }}</p>
      @if (kind() === 'error') {
        <button type="button" (click)="retry.emit()">Reintentar</button>
      }
    </div>
  `,
  styles: [`
    .feedback-state { display: grid; gap: .75rem; padding: 1rem; border-radius: 8px; }
    .feedback-state p { margin: 0; }
    .feedback-state--loading, .feedback-state--empty { color: var(--muted); background: #f1f4f7; }
    .feedback-state--error { color: var(--danger); background: #fff0ee; }
    button { min-height: 44px; width: fit-content; padding: 8px 14px; border: 1px solid currentColor;
      border-radius: 8px; color: inherit; background: transparent; font: inherit; font-weight: 700; cursor: pointer; }
    button:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
  `],
})
export class FeedbackStateComponent {
  readonly kind = input.required<FeedbackKind>();
  readonly message = input.required<string>();
  readonly retry = output<void>();
}
