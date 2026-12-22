import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';

describe('App shell', () => {
  it('renderiza el outlet sin la portada de Angular', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('router-outlet')).toBeTruthy();
    expect(fixture.nativeElement.textContent).not.toContain('Congratulations');
  });

  it('expone landmarks públicos y un acceso administrativo accesible', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.public-shell')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('header.site-header')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('main.page-shell')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('footer.site-footer')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('a.admin-link')?.getAttribute('aria-label'))
      .toContain('administrativo');
    expect(fixture.nativeElement.querySelector('button.button-small')).toBeNull();
  });
});
