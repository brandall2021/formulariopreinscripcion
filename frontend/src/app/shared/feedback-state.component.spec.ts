import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FeedbackStateComponent } from './feedback-state.component';

describe('FeedbackStateComponent', () => {
  let fixture: ComponentFixture<FeedbackStateComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [FeedbackStateComponent] }).compileComponents();
    fixture = TestBed.createComponent(FeedbackStateComponent);
    fixture.componentRef.setInput('kind', 'error');
    fixture.componentRef.setInput('message', 'No se pudo cargar');
    fixture.detectChanges();
  });

  it('uses an alert role for errors and emits retry', () => {
    const state = fixture.nativeElement.querySelector('[role="alert"]');
    const retry = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const retried = jasmine.createSpy('retried');
    fixture.componentInstance.retry.subscribe(retried);
    retry.click();
    expect(state.textContent).toContain('No se pudo cargar');
    expect(retried).toHaveBeenCalled();
  });

  it('renders loading and empty as status text', () => {
    fixture.componentRef.setInput('kind', 'loading');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeTruthy();
    fixture.componentRef.setInput('kind', 'empty');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBeTruthy();
  });
});
