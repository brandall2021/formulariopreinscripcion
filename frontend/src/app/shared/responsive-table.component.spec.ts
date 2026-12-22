import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ResponsiveTableComponent } from './responsive-table.component';

@Component({
  standalone: true,
  imports: [ResponsiveTableComponent],
  template: `<app-responsive-table><table><tr><td>Dato</td></tr></table></app-responsive-table>`,
})
class HostComponent {}

describe('ResponsiveTableComponent', () => {
  it('wraps projected table content in a responsive region', async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    const fixture: ComponentFixture<HostComponent> = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const wrapper = fixture.nativeElement.querySelector('.responsive-table');
    expect(wrapper).toBeTruthy();
    expect(wrapper.querySelector('table')).toBeTruthy();
    expect(getComputedStyle(wrapper).overflowX).toBe('auto');
  });
});
