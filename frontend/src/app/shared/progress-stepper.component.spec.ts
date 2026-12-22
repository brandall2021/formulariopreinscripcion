import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ProgressStepperComponent, ProgressStep } from './progress-stepper.component';

@Component({
  standalone: true,
  imports: [ProgressStepperComponent],
  template: `<app-progress-stepper [steps]="steps" (stepSelected)="selected = $event" />`,
})
class HostComponent {
  steps: ProgressStep[] = [
    { label: 'Datos personales', state: 'completed', route: '/portal/datos', enabled: true },
    { label: 'Documentación', state: 'current', route: '/portal/documentos', enabled: true },
    { label: 'Confirmación', state: 'locked', route: '/portal/seguimiento', enabled: false },
  ];
  selected: ProgressStep | undefined;
}

describe('ProgressStepperComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('renders three steps with their semantic states and labels', () => {
    const items = fixture.nativeElement.querySelectorAll('[role="listitem"]');
    expect(items.length).toBe(3);
    expect(items[0].getAttribute('data-state')).toBe('completed');
    expect(items[1].getAttribute('data-state')).toBe('current');
    expect(items[2].getAttribute('data-state')).toBe('locked');
    expect(fixture.nativeElement.textContent).toContain('Datos personales');
    expect(fixture.nativeElement.textContent).toContain('Documentación');
    expect(fixture.nativeElement.textContent).toContain('Confirmación');
  });

  it('emits only when an enabled step is activated by keyboard', () => {
    const buttons = fixture.debugElement.queryAll(By.css('button'));
    buttons[0].nativeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.selected?.label).toBe('Datos personales');

    fixture.componentInstance.selected = undefined;
    buttons[2].nativeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.selected).toBeUndefined();
    expect(buttons[2].nativeElement.disabled).toBeTrue();
  });
});
