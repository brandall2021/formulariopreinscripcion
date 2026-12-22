import { Component } from '@angular/core';

@Component({
  selector: 'app-form-section',
  standalone: true,
  template: `
    <section class="form-section">
      <div class="form-section__heading"><ng-content select="[form-section-heading]" /></div>
      <div class="form-section__description"><ng-content select="[form-section-description]" /></div>
      <div class="form-section__content"><ng-content select="[form-section-content]" /></div>
      <ng-content />
    </section>
  `,
  styles: [`
    .form-section { display: grid; gap: 1rem; padding: 1.25rem; border: 1px solid var(--line);
      border-radius: var(--radius); background: var(--surface); box-shadow: var(--shadow); }
    .form-section__heading:empty, .form-section__description:empty { display: none; }
    .form-section__heading h2 { margin: 0; }
    .form-section__description { color: var(--muted); }
    .form-section__description p { margin: 0; }
  `],
})
export class FormSectionComponent {}
