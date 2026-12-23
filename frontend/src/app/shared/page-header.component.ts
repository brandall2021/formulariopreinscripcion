import { Component, input } from '@angular/core';

@Component({
  selector: 'app-page-header',
  standalone: true,
  template: `
    <header class="page-header admin-page-header">
      <div class="page-header__copy">
        <h1 class="admin-page-title" [attr.id]="headingId()">{{ title() }}</h1>
        @if (description()) { <p>{{ description() }}</p> }
      </div>
      <div class="page-header__actions"><ng-content select="[page-header-actions]" /></div>
    </header>
  `,
  styles: [`
    :host { display: block; }
    .page-header { display: flex; align-items: end; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
    .page-header h1 { margin: 0; }
    .page-header p { margin: .4rem 0 0; color: var(--muted); }
    .page-header__actions { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  `],
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly description = input<string | undefined>();
  readonly headingId = input<string | undefined>();
}
