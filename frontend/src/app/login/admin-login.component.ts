import {
  AfterViewInit,
  Component,
  ElementRef,
  ViewChild,
  inject,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { GoogleIdentityService } from '../core/google-identity.service';

@Component({
  selector: 'app-admin-login',
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <h1>Acceso administrativo</h1>
    <section aria-labelledby="google-login-title">
      <h2 id="google-login-title">Ingresar con Google</h2>
      <p>Usá la cuenta autorizada por FACE.</p>
      <div #googleButton data-google-button></div>
      @if (googleLoading) { <p role="status">Verificando cuenta…</p> }
    </section>
    <p class="muted">O ingresá con tu contraseña actual</p>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <label>Email <input formControlName="email" type="email"></label>
      <label>Contraseña <input formControlName="password" type="password"></label>
      <button type="submit" [disabled]="form.invalid || loading">Ingresar</button>
    </form>
    @if (error) { <p class="error">{{ error }}</p> }
  `,
})
export class AdminLoginComponent implements AfterViewInit {
  @ViewChild('googleButton', { static: true })
  googleButton!: ElementRef<HTMLElement>;
  private fb = inject(FormBuilder);
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private google = inject(GoogleIdentityService);
  loading = false;
  googleLoading = false;
  error = '';
  form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  async ngAfterViewInit() {
    try {
      await this.google.renderButton(
        this.googleButton.nativeElement,
        credential => this.loginGoogle(credential),
      );
    } catch {
      this.error = 'No se pudo iniciar el acceso con Google.';
    }
  }

  loginGoogle(credential: string) {
    this.googleLoading = true;
    this.error = '';
    this.api.post<{ access_token: string }>('/auth/google', { credential }).subscribe({
      next: ({ access_token }) => {
        this.googleLoading = false;
        this.completeLogin(access_token);
      },
      error: () => {
        this.googleLoading = false;
        this.error = 'Acceso no autorizado.';
      },
    });
  }

  submit() {
    if (this.form.invalid) return;
    this.loading = true; this.error = '';
    this.api.post<{ access_token: string }>('/auth/admin/login', this.form.getRawValue()).subscribe({
      next: ({ access_token }) => {
        this.loading = false;
        this.completeLogin(access_token);
      },
      error: () => { this.error = 'Credenciales inválidas.'; this.loading = false; },
    });
  }

  private completeLogin(accessToken: string) {
    this.auth.setToken(accessToken);
    const rol = this.auth.role();
    this.router.navigateByUrl(rol === 'auditor' ? '/admin/auditoria/pendientes' : '/admin/tablero');
  }
}
