import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiService } from '../../core/api.service';


export interface AdminUser {
  id: number;
  email: string;
  rol: 'admin' | 'auditor' | 'superadmin';
  activo: boolean;
}


@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [ReactiveFormsModule],
  styles: [`
    .users-table { width: 100%; border-collapse: collapse; }
    .users-table th, .users-table td {
      padding: 12px 8px; border-bottom: 1px solid var(--line); text-align: left;
    }
    .actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    @media (max-width: 720px) {
      .users-table, .users-table tbody, .users-table tr, .users-table td {
        display: block; width: 100%;
      }
      .users-table thead { display: none; }
      .users-table tr { padding: 12px 0; border-bottom: 1px solid var(--line); }
      .users-table td { border: 0; padding: 4px 0; }
    }
  `],
  template: `
    <section class="stack" aria-labelledby="users-title">
      <header>
        <p class="muted">Accesos administrativos</p>
        <h2 id="users-title">Usuarios</h2>
        <p>Habilitá cuentas Google y asignales un rol dentro de FACE.</p>
      </header>

      <form [formGroup]="form" (ngSubmit)="crear()">
        <h3>Crear usuario</h3>
        <label>
          Correo de Google
          <input formControlName="email" type="email" autocomplete="email">
        </label>
        <label>
          Rol
          <select formControlName="rol">
            <option value="auditor">Auditor</option>
            <option value="admin">Administrador</option>
          </select>
        </label>
        <button type="submit" [disabled]="form.invalid || creating">
          {{ creating ? 'Creando…' : 'Crear usuario' }}
        </button>
      </form>

      @if (loading) { <p role="status">Cargando usuarios…</p> }
      @if (success) { <p class="success" role="status">{{ success }}</p> }
      @if (error) { <p class="error" role="alert">{{ error }}</p> }

      @if (!loading) {
        <div class="card">
          <table class="users-table">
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
                  <td><span class="status">{{ user.activo ? 'Activo' : 'Inactivo' }}</span></td>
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
        </div>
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
