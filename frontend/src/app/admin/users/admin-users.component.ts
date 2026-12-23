import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { ResponsiveTableComponent } from '../../shared/responsive-table.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';


export interface AdminUser {
  id: number;
  email: string;
  rol: 'admin' | 'auditor' | 'superadmin';
  activo: boolean;
}


@Component({
  selector: 'app-admin-users',
  standalone: true,
   imports: [ReactiveFormsModule, FeedbackStateComponent, PageHeaderComponent,
     ResponsiveTableComponent, StatusBadgeComponent],
  styles: [`
    app-responsive-table { min-width: 0; }
    .users-table { width: 100%; border-collapse: collapse; }
    .users-table th, .users-table td {
      padding: 12px 8px; border-bottom: 1px solid var(--line); text-align: left;
    }
    .actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .success { border-left: 4px solid #16794c; }
    .error { border-left: 4px solid #b42318; }
  `],
  template: `
    <section class="stack admin-page" aria-labelledby="users-title">
       <app-page-header title="Usuarios" headingId="users-title"
         description="Habilitá cuentas Google y asignales un rol dentro de FACE." />

      <form class="admin-panel" [formGroup]="form" (ngSubmit)="crear()">
        <h3>Crear usuario</h3>
        <label>
           Correo de Google (obligatorio)
          <input formControlName="email" type="email" autocomplete="email">
        </label>
        <label>
           Rol (obligatorio)
          <select formControlName="rol">
            <option value="auditor">Auditor</option>
            <option value="admin">Administrador</option>
          </select>
        </label>
        <button type="submit" [disabled]="form.invalid || creating">
          {{ creating ? 'Creando…' : 'Crear usuario' }}
        </button>
      </form>

       @if (loading) { <app-feedback-state kind="loading" message="Cargando usuarios…" /> }
      @if (success) { <p class="success" role="status">{{ success }}</p> }
      @if (error) { <p class="error" role="alert">{{ error }}</p> }

      @if (!loading) {
         <app-responsive-table><div class="admin-table-wrap">
          <table class="users-table admin-table">
            <thead>
              <tr>
                <th>Correo</th><th>Rol</th><th>Estado</th><th>Acceso</th><th>Acción</th>
              </tr>
            </thead>
            <tbody>
              @for (user of usuarios; track user.id) {
                <tr>
                  <td>{{ user.email }}</td>
                  <td>{{ user.rol === 'admin'
                    ? 'Administrador'
                    : (user.rol === 'superadmin' ? 'Superadministrador' : 'Auditor') }}</td>
                   <td><app-status-badge [label]="user.activo ? 'Activo' : 'Inactivo'"
                     [variant]="user.activo ? 'success' : 'neutral'" /></td>
                  <td>Google</td>
                  <td class="actions">
                    @if (user.rol !== 'superadmin') {
                      <button
                        type="button"
                        class="button-small"
                        data-user-action
                        [disabled]="busyIds.has(user.id)"
                        (click)="cambiarEstado(user)">
                        {{ busyIds.has(user.id)
                          ? 'Guardando…'
                          : (user.activo ? 'Desactivar' : 'Activar') }}
                      </button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5">No hay usuarios administrativos.</td></tr>
              }
            </tbody>
          </table>
         </div></app-responsive-table>
      }
    </section>
  `,
})
export class AdminUsersComponent implements OnInit {
  private api = inject(ApiService);
  private fb = inject(FormBuilder);
  usuarios: AdminUser[] = [];
  loading = true;
  creating = false;
  busyIds = new Set<number>();
  error = '';
  success = '';
  form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    rol: ['auditor' as 'admin' | 'auditor', Validators.required],
  });

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.loading = true;
    this.error = '';
    this.api.get<AdminUser[]>('/admin/usuarios').subscribe({
      next: users => {
        this.usuarios = users;
        this.loading = false;
      },
      error: () => {
        this.error = 'No se pudieron cargar los usuarios.';
        this.loading = false;
      },
    });
  }

  crear() {
    if (this.form.invalid || this.creating) return;
    this.creating = true;
    this.error = '';
    this.success = '';
    this.api.post<AdminUser>('/admin/usuarios', this.form.getRawValue()).subscribe({
      next: user => {
        this.usuarios = [...this.usuarios, user]
          .sort((a, b) => a.email.localeCompare(b.email));
        this.form.controls.email.setValue('');
        this.form.controls.email.markAsPristine();
        this.creating = false;
        this.success = 'Usuario creado.';
      },
      error: response => {
        this.error = this.errorMessage(response, 'No se pudo crear el usuario.');
        this.creating = false;
      },
    });
  }

  cambiarEstado(user: AdminUser) {
    if (this.busyIds.has(user.id)) return;
    this.busyIds.add(user.id);
    this.error = '';
    this.success = '';
    const accion = user.activo ? 'desactivar' : 'activar';
    this.api.post<AdminUser>(`/admin/usuarios/${user.id}/${accion}`, {}).subscribe({
      next: actualizado => {
        this.usuarios = this.usuarios.map(current =>
          current.id === actualizado.id ? actualizado : current
        );
        this.busyIds.delete(user.id);
        this.success = 'Estado actualizado.';
      },
      error: response => {
        this.error = this.errorMessage(response, 'No se pudo actualizar el usuario.');
        this.busyIds.delete(user.id);
      },
    });
  }

  private errorMessage(response: unknown, fallback: string): string {
    const detail = (response as { error?: { detail?: unknown } })?.error?.detail;
    return typeof detail === 'string' ? detail : fallback;
  }
}
