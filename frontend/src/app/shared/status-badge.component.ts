import { Component, input } from '@angular/core';

export type StatusBadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  template: `<span role="status" class="status" [class]="'status status-badge status-badge--' + variant()">{{ label() }}</span>`,
  styles: [`
    :host { display: inline-flex; }
    .status-badge { display: inline-flex; align-items: center; min-height: 28px; padding: 4px 10px;
      border-radius: 999px; font-size: .8rem; font-weight: 700; }
    .status-badge--neutral { color: var(--ink); background: #e8edf2; }
    .status-badge--info { color: #164b73; background: #dceefa; }
    .status-badge--success { color: #145c3c; background: #dff4e8; }
    .status-badge--warning { color: #684700; background: #fff0c2; }
    .status-badge--danger { color: #8e1d16; background: #ffe3df; }
  `],
})
export class StatusBadgeComponent {
  readonly label = input.required<string>();
  readonly variant = input<StatusBadgeVariant>('neutral');
}
