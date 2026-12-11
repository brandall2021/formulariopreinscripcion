import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  IconActionButtonComponent,
  IconName,
} from './icon-action-button.component';

const ICONS: IconName[] = [
  'person-add',
  'search',
  'chevron-left',
  'chevron-right',
  'eye',
  'eye-off',
  'edit',
  'person-minus',
  'person-check',
  'trash',
  'mail-forward',
  'file-down',
  'save',
  'close',
  'retry',
];

describe('IconActionButtonComponent', () => {
  let fixture: ComponentFixture<IconActionButtonComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [IconActionButtonComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(IconActionButtonComponent);
    fixture.componentRef.setInput('icon', 'search');
    fixture.componentRef.setInput('label', 'Buscar alumnos');
    fixture.detectChanges();
  });

  it('exposes the action name without rendering visible button text', () => {
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const svg = button.querySelector('svg') as SVGElement;

    expect(button.getAttribute('aria-label')).toBe('Buscar alumnos');
    expect(button.title).toBe('Buscar alumnos');
    expect(button.textContent?.trim()).toBe('');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.querySelector('path')).toBeTruthy();
  });

  it('renders a real SVG for every supported action icon', () => {
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;

    for (const icon of ICONS) {
      fixture.componentRef.setInput('icon', icon);
      fixture.detectChanges();
      expect(button.querySelector('svg')?.getAttribute('data-icon'))
        .withContext(`icon ${icon}`)
        .toBe(icon);
    }
  });

  it('defaults to a non-submit button and keeps the explicit submit type', () => {
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.type).toBe('button');

    fixture.componentRef.setInput('type', 'submit');
    fixture.detectChanges();
    expect(button.type).toBe('submit');
  });

  it('uses a 44 by 44 pixel target and preserves disabled and busy state', () => {
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(getComputedStyle(button).minWidth).toBe('44px');
    expect(getComputedStyle(button).minHeight).toBe('44px');

    fixture.componentRef.setInput('disabled', true);
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();

    expect(button.disabled).toBeTrue();
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Buscar alumnos');
    const clicked = jasmine.createSpy('clicked');
    button.addEventListener('click', clicked);
    button.click();
    expect(clicked).not.toHaveBeenCalled();
  });
});
