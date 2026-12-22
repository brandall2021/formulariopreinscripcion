import { Component, input, output } from '@angular/core';

export type ProgressStepState = 'current' | 'completed' | 'locked';

export interface ProgressStep {
  label: string;
  state: ProgressStepState;
  route?: string;
  enabled?: boolean;
}

@Component({
  selector: 'app-progress-stepper',
  standalone: true,
  template: `
    <nav class="progress-stepper" aria-label="Progreso de la preinscripción">
      <ol>
        @for (step of steps(); track step.label; let index = $index) {
          <li role="listitem" [attr.data-state]="step.state">
            <button type="button" [disabled]="!step.enabled" [attr.aria-current]="step.state === 'current' ? 'step' : null"
              [attr.aria-label]="(index + 1) + '. ' + step.label + (step.state === 'locked' ? ', bloqueado' : '')"
              (click)="select(step)" (keydown.enter)="select(step)" (keydown.space)="$event.preventDefault(); select(step)">
              <span class="number" aria-hidden="true">{{ index + 1 }}</span>
              <span>{{ step.label }}</span>
            </button>
          </li>
        }
      </ol>
    </nav>
  `,
  styles: [`
    :host { display: block; }
    ol { display: grid; grid-template-columns: repeat(3, 1fr); gap: .5rem; margin: 0; padding: 0; list-style: none; }
    li { min-width: 0; }
    button { display: flex; align-items: center; gap: .55rem; width: 100%; min-height: 48px; padding: .5rem .75rem;
      border: 0; border-bottom: 3px solid var(--line); color: var(--muted); background: transparent; font: inherit;
      font-weight: 700; text-align: left; cursor: pointer; }
    button:disabled { cursor: not-allowed; opacity: .7; }
    [data-state="current"] button { border-color: var(--blue); color: var(--blue); }
    [data-state="completed"] button { border-color: var(--success); color: var(--ink); }
    .number { display: inline-grid; flex: none; place-items: center; width: 28px; height: 28px; border-radius: 50%;
      color: currentColor; border: 2px solid currentColor; font-size: .85rem; }
    button:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    @media (max-width: 640px) { ol { grid-template-columns: 1fr; gap: 0; } button { min-height: 44px; } }
  `],
})
export class ProgressStepperComponent {
  readonly steps = input.required<ProgressStep[]>();
  readonly stepSelected = output<ProgressStep>();

  select(step: ProgressStep) {
    if (step.enabled) this.stepSelected.emit(step);
  }
}
