import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { Solicitud, SolicitudService } from '../portal/solicitud.service';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let api: jasmine.SpyObj<ApiService>;
  let solicitudes: jasmine.SpyObj<SolicitudService>;

  beforeEach(async () => {
    api = jasmine.createSpyObj<ApiService>('ApiService', ['post']);
    solicitudes = jasmine.createSpyObj<SolicitudService>('SolicitudService', ['mia']);
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        { provide: ApiService, useValue: api },
        { provide: SolicitudService, useValue: solicitudes },
        { provide: AuthService, useValue: jasmine.createSpyObj('AuthService', ['setToken']) },
        {
          provide: Router,
          useValue: jasmine.createSpyObj('Router', ['navigate', 'navigateByUrl']),
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
  });

  it('muestra el estado vacío cuando todavía no hay código solicitado', () => {
    expect(fixture.nativeElement.querySelector('.feedback-state--empty')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Todavía no solicitaste un código');
  });

  it('informa visualmente los campos obligatorios', () => {
    expect(fixture.nativeElement.textContent).toContain('Correo electrónico (obligatorio)');
    expect(fixture.nativeElement.textContent).not.toContain('Código (obligatorio)');

    fixture.componentInstance.sent = true;
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Código (obligatorio)');
  });

  it('envía el correo sin alterar el payload del request OTP', () => {
    api.post.and.returnValue(of({}));
    fixture.componentInstance.emailForm.setValue({ email: 'alumna@example.com' });

    fixture.componentInstance.requestOtp();

    expect(api.post).toHaveBeenCalledWith('/auth/request-otp', { email: 'alumna@example.com' });
  });

  it('verifica el código sin alterar el payload de login', () => {
    api.post.and.returnValue(of({ access_token: 'token' }));
    solicitudes.mia.and.returnValue(
      of({ id: 42, numero: null, estado: 'BORRADOR' } satisfies Solicitud),
    );
    fixture.componentInstance.emailForm.setValue({ email: 'alumna@example.com' });
    fixture.componentInstance.codeForm.setValue({ code: '123456' });

    fixture.componentInstance.verifyOtp();

    expect(api.post).toHaveBeenCalledWith('/auth/verify-otp', {
      email: 'alumna@example.com',
      code: '123456',
    });
  });

  it('reintenta el request OTP desde el feedback de error', () => {
    api.post.and.returnValue(throwError(() => new Error('network')));
    fixture.componentInstance.emailForm.setValue({ email: 'alumna@example.com' });
    fixture.componentInstance.requestOtp();
    fixture.detectChanges();

    (
      fixture.nativeElement.querySelector('.feedback-state--error button') as HTMLButtonElement
    ).click();

    expect(api.post).toHaveBeenCalledTimes(2);
    expect(api.post).toHaveBeenCalledWith('/auth/request-otp', { email: 'alumna@example.com' });
  });
});
