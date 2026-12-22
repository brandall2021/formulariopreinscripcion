import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { ConfirmDialogComponent } from './confirm-dialog.component';

@Component({
  standalone: true,
  imports: [ConfirmDialogComponent],
  template: `
    <app-confirm-dialog title="Primero" message="Mensaje primero" />
    <app-confirm-dialog title="Segundo" message="Mensaje segundo" />
  `,
})
class TwoDialogsHostComponent {}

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

  it('assigns unique heading and message IDs to multiple dialog instances', async () => {
    await TestBed.configureTestingModule({ imports: [TwoDialogsHostComponent] }).compileComponents();
    const hostFixture = TestBed.createComponent(TwoDialogsHostComponent);
    hostFixture.detectChanges();

    const dialogs = Array.from(hostFixture.nativeElement.querySelectorAll('[role="dialog"]')) as HTMLElement[];
    const titleIds = dialogs.map((dialog) => dialog.getAttribute('aria-labelledby'));
    const messageIds = dialogs.map((dialog) => dialog.getAttribute('aria-describedby'));
    expect(new Set(titleIds).size).toBe(2);
    expect(new Set(messageIds).size).toBe(2);
    expect(new Set([...titleIds, ...messageIds]).size).toBe(4);
    dialogs.forEach((dialog) => {
      expect(dialog.querySelector(`#${dialog.getAttribute('aria-labelledby')}`)).toBeTruthy();
      expect(dialog.querySelector(`#${dialog.getAttribute('aria-describedby')}`)).toBeTruthy();
    });
  });
});
