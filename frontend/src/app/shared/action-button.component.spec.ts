import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActionButtonComponent } from './action-button.component';

describe('ActionButtonComponent', () => {
  let fixture: ComponentFixture<ActionButtonComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ActionButtonComponent] }).compileComponents();
    fixture = TestBed.createComponent(ActionButtonComponent);
    fixture.componentRef.setInput('label', 'Guardar');
    fixture.componentRef.setInput('icon', 'save');
    fixture.componentRef.setInput('variant', 'primary');
    fixture.detectChanges();
  });

  it('renders its accessible label, icon, variant, and emits clicks', () => {
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const clicked = jasmine.createSpy('clicked');
    fixture.componentInstance.clicked.subscribe(clicked);
    button.click();
    expect(button.getAttribute('aria-label')).toBe('Guardar');
    expect(button.querySelector('[aria-hidden="true"]')?.getAttribute('data-icon')).toBe('save');
    expect(button.classList).toContain('action-button--primary');
    expect(button.classList).toContain('focus-ring');
    expect(clicked).toHaveBeenCalled();
  });

  it('renders every supported visual variant', () => {
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    for (const variant of ['primary', 'secondary', 'danger', 'ghost'] as const) {
      fixture.componentRef.setInput('variant', variant);
      fixture.detectChanges();
      expect(button.classList).toContain(`action-button--${variant}`);
    }
  });

  it('uses icon-specific SVG output', () => {
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    fixture.componentRef.setInput('icon', 'search');
    fixture.detectChanges();
    expect(button.querySelector('svg path')?.getAttribute('d')).toContain('20 20');
    fixture.componentRef.setInput('icon', 'save');
    fixture.detectChanges();
    expect(button.querySelector('svg path')?.getAttribute('d')).toContain('12 12');
  });

  it('keeps a disabled action at the accessible 44px target', () => {
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.disabled).toBeTrue();
    expect(getComputedStyle(button).minHeight).toBe('44px');
  });
});
