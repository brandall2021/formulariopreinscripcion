import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StatusBadgeComponent } from './status-badge.component';

describe('StatusBadgeComponent', () => {
  let fixture: ComponentFixture<StatusBadgeComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [StatusBadgeComponent] }).compileComponents();
    fixture = TestBed.createComponent(StatusBadgeComponent);
    fixture.componentRef.setInput('label', 'Activo');
    fixture.componentRef.setInput('variant', 'success');
    fixture.detectChanges();
  });

  it('renders the label and semantic variant class', () => {
    const badge = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    expect(badge.textContent).toContain('Activo');
    expect(badge.classList).toContain('status-badge--success');
  });

  it('renders every semantic variant', () => {
    const badge = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    for (const variant of ['neutral', 'info', 'success', 'warning', 'danger'] as const) {
      fixture.componentRef.setInput('variant', variant);
      fixture.detectChanges();
      expect(badge.classList).toContain(`status-badge--${variant}`);
    }
  });
});
