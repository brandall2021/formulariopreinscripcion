import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConfirmDialogComponent } from './confirm-dialog.component';

describe('ConfirmDialogComponent', () => {
  let fixture: ComponentFixture<ConfirmDialogComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ConfirmDialogComponent] }).compileComponents();
    fixture = TestBed.createComponent(ConfirmDialogComponent);
    fixture.componentRef.setInput('title', 'Eliminar');
    fixture.componentRef.setInput('message', '¿Desea eliminarlo?');
    fixture.componentRef.setInput('confirmLabel', 'Eliminar');
    fixture.detectChanges();
  });

  it('renders an accessible dialog and emits confirm and cancel events', () => {
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]');
    const buttons = fixture.nativeElement.querySelectorAll('button');
    const confirmed = jasmine.createSpy('confirmed');
    const cancelled = jasmine.createSpy('cancelled');
    fixture.componentInstance.confirm.subscribe(confirmed);
    fixture.componentInstance.cancel.subscribe(cancelled);
    buttons[0].click();
    buttons[1].click();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const heading = fixture.nativeElement.querySelector('h2') as HTMLElement;
    const message = fixture.nativeElement.querySelector('p') as HTMLElement;
    expect(dialog.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(dialog.getAttribute('aria-describedby')).toBe(message.id);
    expect(dialog.textContent).toContain('¿Desea eliminarlo?');
    expect(confirmed).toHaveBeenCalled();
    expect(cancelled).toHaveBeenCalled();
  });
});
