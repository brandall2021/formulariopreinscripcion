import {
  AfterViewInit,
  Component,
  ElementRef,
  ViewChild,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { GoogleIdentityService } from '../core/google-identity.service';
import { FeedbackStateComponent } from '../shared/feedback-state.component';
import { PageHeaderComponent } from '../shared/page-header.component';

@Component({
  selector: 'app-admin-login',
  standalone: true,
  imports: [FeedbackStateComponent, PageHeaderComponent],
  template: `
    <app-page-header title="Acceso administrativo"
      description="Ingresá con la cuenta institucional autorizada por FACE." />
    <section aria-labelledby="google-login-title">
      <h2 id="google-login-title">Ingresar con Google</h2>
      <p>Usá la cuenta autorizada por FACE.</p>
       <div #googleButton data-google-button aria-label="Ingresar con Google"></div>
       @if (googleLoading) { <p role="status">Verificando cuenta…</p> }
     </section>
    @if (error) { <app-feedback-state kind="error" [message]="error" (retry)="initializeGoogle()" /> }
  `,
})
export class AdminLoginComponent implements AfterViewInit {
  @ViewChild('googleButton', { static: true })
  googleButton!: ElementRef<HTMLElement>;
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private google = inject(GoogleIdentityService);
  googleLoading = false;
  error = '';

  async ngAfterViewInit() {
    await this.initializeGoogle();
  }

  async initializeGoogle() {
    this.error = '';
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

  private completeLogin(accessToken: string) {
    this.auth.setToken(accessToken);
    const rol = this.auth.role();
    this.router.navigateByUrl(rol === 'auditor' ? '/admin/auditoria/pendientes' : '/admin/tablero');
  }
}
