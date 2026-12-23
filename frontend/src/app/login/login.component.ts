import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../core/api.service';
import { SolicitudService } from '../portal/solicitud.service';
import { AuthService } from '../core/auth.service';
import { FeedbackStateComponent } from '../shared/feedback-state.component';
import { PageHeaderComponent } from '../shared/page-header.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, FeedbackStateComponent, PageHeaderComponent],
  styles: [`
    .intro { background: white; border-bottom: 1px solid var(--line); }
    .intro-inner, .login-content { width: min(100%, 1152px); margin-inline: auto;
      padding-inline: clamp(16px, 3vw, 24px); }
    .intro-inner { padding-block: clamp(32px, 5vw, 48px); }
    .intro p { margin: 0; }
    .institution { color: #bd0814; font-size: .875rem; font-weight: 650; }
    h1 { margin-block: 12px; }
    .login-content { display: grid; gap: 16px; padding-top: 32px; }
    form { max-width: 560px; }
  `],
  template: `
     <app-page-header class="intro" title="Formulario de preinscripción"
       description="Ingresá tu correo para iniciar o continuar el trámite.">
       <span page-header-actions class="institution">Facultad de Ciencias Económicas - UNT</span>
     </app-page-header>
    <div class="login-content">

    <form [formGroup]="emailForm" (ngSubmit)="requestOtp()">
      <h2>Ingreso por correo</h2>
       <label for="email">Correo electrónico (obligatorio)
        <input id="email" formControlName="email" type="email" autocomplete="email"
               aria-describedby="email-ayuda">
        <small id="email-ayuda" class="muted">Usá el correo donde querés recibir las notificaciones del trámite.</small>
      </label>
      <button type="submit" [disabled]="emailForm.invalid || loading">Enviar código</button>
      <p class="muted">Te enviaremos un código de 6 dígitos. Puede tardar unos minutos; si no llega, revisá el correo no deseado.</p>
    </form>

    @if (sent) {
      <form [formGroup]="codeForm" (ngSubmit)="verifyOtp()">
         <label for="codigo">Código (obligatorio)
          <input id="codigo" formControlName="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"
                 aria-describedby="codigo-ayuda">
          <small id="codigo-ayuda" class="muted">Ingresá el código de 6 dígitos que recibiste por correo.</small>
        </label>
        <button type="submit" [disabled]="codeForm.invalid || loading">Ingresar</button>
      </form>
     }
     @if (loading) { <app-feedback-state kind="loading" message="Procesando tu solicitud…" /> }
     @if (error) { <app-feedback-state kind="error" [message]="error" (retry)="retryLogin()" /> }
     @if (!sent && !loading && !error) {
       <app-feedback-state kind="empty" message="Todavía no solicitaste un código de acceso." />
     }
    <p class="muted">
      ¿Ya te preinscribiste? <a routerLink="/consulta">Consultá el estado sin ingresar</a>
      con tu número de solicitud y DNI.
    </p>
    </div>
  `,
})
export class LoginComponent {
  private fb = inject(FormBuilder);
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private solicitudes = inject(SolicitudService);
  private router = inject(Router);
  loading = false;
  sent = false;
  error = '';

  emailForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });
  codeForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  requestOtp() {
    if (this.emailForm.invalid) return;
    this.loading = true; this.error = '';
    this.api.post('/auth/request-otp', this.emailForm.getRawValue()).subscribe({
      next: () => { this.sent = true; this.loading = false; },
      error: () => { this.error = 'No se pudo enviar el código.'; this.loading = false; },
    });
  }

  verifyOtp() {
    if (this.emailForm.invalid || this.codeForm.invalid) return;
    this.loading = true; this.error = '';
    const payload = { ...this.emailForm.getRawValue(), ...this.codeForm.getRawValue() };
    this.api.post<{ access_token: string }>('/auth/verify-otp', payload).subscribe({
      next: ({ access_token }) => {
        this.auth.setToken(access_token);
        this.abrirSolicitud();
      },
      error: () => { this.error = 'Código inválido o vencido.'; this.loading = false; },
    });
  }

  retryLogin() {
    if (this.sent) this.verifyOtp();
    else this.requestOtp();
  }

  private abrirSolicitud() {
    this.solicitudes.mia().subscribe({
      next: sol => {
        this.loading = false;
        void this.router.navigate(sol.estado === 'BORRADOR' || sol.estado === 'PENDIENTE_ALUMNO'
          ? ['/portal/documentos', sol.id]
          : ['/portal/seguimiento', sol.id]);
      },
      error: ({ status }) => {
        this.loading = false;
        if (status === 404) void this.router.navigateByUrl('/portal/datos');
        else this.error = 'No pudimos recuperar tu solicitud. Volvé a intentar.';
      },
    });
  }
}
