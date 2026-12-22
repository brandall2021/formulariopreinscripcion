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
    expect(clicked).toHaveBeenCalled();
  });

  it('keeps a disabled action at the accessible 44px target', () => {
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.disabled).toBeTrue();
    expect(getComputedStyle(button).minHeight).toBe('44px');
  });
});
