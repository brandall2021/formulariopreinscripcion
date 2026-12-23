import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormSectionComponent } from './form-section.component';

@Component({
  standalone: true,
  imports: [FormSectionComponent],
  template: `<app-form-section>
    <h2 form-section-heading>Datos</h2>
    <p form-section-description>Información personal</p>
    <input form-section-content aria-label="Nombre" />
  </app-form-section>`,
})
class HostComponent {}

describe('FormSectionComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('projects heading, description, and form content', () => {
    expect(fixture.nativeElement.querySelector('h2').textContent).toContain('Datos');
    expect(fixture.nativeElement.querySelector('p').textContent).toContain('Información personal');
    expect(fixture.nativeElement.querySelector('input')).toBeTruthy();
  });
});
