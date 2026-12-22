import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { GoogleIdentityService } from '../core/google-identity.service';
import { AdminLoginComponent } from './admin-login.component';


class FakeGoogleIdentityService {
  callback?: (credential: string) => void;
  element?: HTMLElement;

  renderButton(element: HTMLElement, callback: (credential: string) => void) {
    this.element = element;
    this.callback = callback;
    return Promise.resolve();
  }
}


describe('AdminLoginComponent', () => {
  let fixture: ComponentFixture<AdminLoginComponent>;
  let google: FakeGoogleIdentityService;
  let api: jasmine.SpyObj<ApiService>;
  let auth: jasmine.SpyObj<AuthService>;
  let router: jasmine.SpyObj<Router>;

  beforeEach(async () => {
    api = jasmine.createSpyObj<ApiService>('ApiService', ['post']);
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['setToken', 'role']);
    router = jasmine.createSpyObj<Router>('Router', ['navigateByUrl']);
    google = new FakeGoogleIdentityService();
    await TestBed.configureTestingModule({
      imports: [AdminLoginComponent],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: AuthService, useValue: auth },
        { provide: Router, useValue: router },
        { provide: GoogleIdentityService, useValue: google },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminLoginComponent);
  });

  it('renderiza únicamente el acceso con Google', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    expect(google.element).toBe(
      fixture.nativeElement.querySelector('[data-google-button]'),
    );
    expect(fixture.nativeElement.querySelector('input[type="email"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('input[type="password"]')).toBeNull();
  });

  it('renderiza un encabezado de página y un estado de carga accesible', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('app-page-header')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-google-button]')?.getAttribute('aria-label'))
      .toContain('Google');
  });

  it('intercambia la credencial Google por JWT FACE y navega según rol', async () => {
    api.post.and.returnValue(of({ access_token: 'face-token' }));
    auth.role.and.returnValue('admin');
    fixture.detectChanges();
    await fixture.whenStable();

    google.callback?.('google-id-token');

    expect(api.post).toHaveBeenCalledWith(
      '/auth/google',
      { credential: 'google-id-token' },
    );
    expect(api.post.calls.allArgs().map(args => args[0])).toEqual(['/auth/google']);
    expect(auth.setToken).toHaveBeenCalledWith('face-token');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/admin/tablero');
  });

  it('muestra un error genérico cuando Google no autoriza el acceso', async () => {
    api.post.and.returnValue(throwError(() => ({ status: 401 })));
    fixture.detectChanges();
    await fixture.whenStable();

    google.callback?.('google-id-token');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Acceso no autorizado.');
  });
});
