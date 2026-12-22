import { Component } from '@angular/core';

@Component({
  selector: 'app-responsive-table',
  standalone: true,
  template: `<div class="responsive-table" tabindex="0" aria-label="Tabla desplazable"><ng-content /></div>`,
  styles: [`
    .responsive-table { width: 100%; min-width: 0; overflow-x: auto; border: 1px solid var(--line);
      border-radius: var(--radius); background: var(--surface); }
    .responsive-table:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
    .responsive-table :where(table) { width: 100%; border-collapse: collapse; }
  `],
})
export class ResponsiveTableComponent {}
