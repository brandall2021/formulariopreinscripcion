import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PageHeaderComponent } from './page-header.component';

@Component({
  standalone: true,
  imports: [PageHeaderComponent],
  template: `<app-page-header title="Convocatorias" description="Administración">
    <button page-header-actions type="button">Nueva</button>
  </app-page-header>`,
})
class HostComponent {}

describe('PageHeaderComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('renders its title, optional description, and projected actions', () => {
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Convocatorias');
    expect(fixture.nativeElement.querySelector('p').textContent).toContain('Administración');
    expect(fixture.nativeElement.querySelector('[page-header-actions]').textContent).toContain('Nueva');
  });
});
