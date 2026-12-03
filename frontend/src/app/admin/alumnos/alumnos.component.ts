import { Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import {
  AdminAlumnosService, AlumnoFicha, AlumnoSolicitud, CambiosContacto, EventoNotificacion,
} from './admin-alumnos.service';

@Component({
  selector: 'app-admin-alumnos',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, DatePipe],
  styles: [`
    .ficha { display: grid; gap: 14px; }
    .ficha-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .ficha-head h3 { margin: 0; }
    .datos { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px 18px; margin: 0; }
    .datos div { display: grid; gap: 2px; }
    .datos dt { font-size: .78rem; font-weight: 750; letter-spacing: .04em; text-transform: uppercase; color: #4a5568; }
    .datos dd { margin: 0; overflow-wrap: anywhere; }
    .tabla { width: 100%; border-collapse: collapse; }
    .tabla th, .tabla td { padding: 10px 8px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: middle; }
    .tabla th { font-size: .78rem; text-transform: uppercase; letter-spacing: .04em; color: #4a5568; }
    .acciones { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .acciones select { min-height: 44px; }
    .contacto { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); align-items: end; }
    .contacto .botones { display: flex; gap: 8px; grid-column: 1 / -1; }
    .aviso-error { color: #8a0f19; font-weight: 650; }
    .aviso-ok { color: #14532d; font-weight: 650; }
    @media (max-width: 720px) {
      .tabla, .tabla tbody, .tabla tr, .tabla td { display: block; width: 100%; }
      .tabla thead { display: none; }
      .tabla tr { padding: 10px 0; border-bottom: 1px solid var(--line); }
      .tabla td { border: 0; padding: 4px 0; }
    }
  `],
  template: `
    <section class="stack" aria-labelledby="alumnos-title">
      <header>
        <p class="muted">Administración</p>
        <h2 id="alumnos-title">Alumnos</h2>
        <p>Buscá por DNI, nombre, apellido o correo para ver la ficha, sus inscripciones y las últimas notificaciones.</p>
      </header>

      <form [formGroup]="form" role="search" (ngSubmit)="buscar()">
        <label>
          DNI, nombre, apellido o correo
          <input formControlName="q" type="search" autocomplete="off"
                 placeholder="30123456, Pérez o ana@example.com" aria-describedby="busqueda-ayuda">
        </label>
        <p id="busqueda-ayuda" class="muted">Por DNI acepta puntos y busca desde 3 dígitos; por nombre, apellido o correo desde 2 letras.</p>
        <button type="submit" [disabled]="form.invalid || buscando()">
          {{ buscando() ? 'Buscando…' : 'Buscar alumno' }}
        </button>
      </form>

      @if (error()) { <p class="aviso-error" role="alert">{{ error() }}</p> }
      @if (mensaje()) { <p class="aviso-ok" role="status">{{ mensaje() }}</p> }
      @if (buscando()) { <p role="status">Buscando alumnos…</p> }

      @if (resultados(); as fichas) {
        @if (fichas.length === 0) {
          <p role="status">No encontramos alumnos con ese dato.</p>
        }
        @for (ficha of fichas; track ficha.id) {
          <article class="card ficha" [attr.aria-labelledby]="'ficha-' + ficha.id">
            <div class="ficha-head">
              <h3 [id]="'ficha-' + ficha.id">{{ ficha.apellido }}, {{ ficha.nombres }}</h3>
              <span class="muted">DNI {{ ficha.dni }}</span>
            </div>

            <dl class="datos">
              <div><dt>Correo</dt><dd>{{ ficha.email }}</dd></div>
              <div><dt>Celular</dt><dd>{{ ficha.celular || 'Sin registrar' }}</dd></div>
              <div><dt>Domicilio</dt><dd>{{ ficha.domicilio || 'Sin registrar' }}</dd></div>
              <div><dt>Discapacidad</dt><dd>{{ ficha.discapacidad ? 'Sí' : 'No' }}</dd></div>
            </dl>

            <div class="acciones">
              <a class="button button-ghost button-small" routerLink="/admin/auditoria/pendientes">Ver inscripciones</a>
              @if (esAdmin()) {
                <button type="button" class="button button-ghost button-small"
                        (click)="editar(ficha)">Editar contacto</button>
              }
            </div>

            @if (editando() === ficha.id) {
              <form class="contacto" [formGroup]="contacto" (ngSubmit)="guardar(ficha)">
                <label>Correo <input formControlName="email" type="email" autocomplete="email"></label>
                <label>Celular <input formControlName="celular" type="tel" autocomplete="tel"></label>
                <label>Domicilio <input formControlName="domicilio" type="text" autocomplete="street-address"></label>
                <div class="botones">
                  <button type="submit" [disabled]="contacto.invalid || guardando()">
                    {{ guardando() ? 'Guardando…' : 'Guardar cambios' }}
                  </button>
                  <button type="button" class="button button-ghost" (click)="cancelarEdicion()">Cancelar</button>
                </div>
              </form>
            }

            <h4>Solicitudes</h4>
            @if (ficha.solicitudes.length === 0) {
              <p class="muted">Sin solicitudes registradas.</p>
            } @else {
              <table class="tabla">
                <thead>
                  <tr><th>Número</th><th>Carrera</th><th>Estado</th><th>Acciones</th></tr>
                </thead>
                <tbody>
                  @for (sol of ficha.solicitudes; track sol.id) {
                    <tr>
                      <td>{{ sol.numero || ('#' + sol.id) }}<br><span class="muted">{{ sol.convocatoria }} {{ sol.anio }}</span></td>
                      <td>{{ sol.carrera }}</td>
                      <td>{{ sol.estado }}</td>
                      <td>
                        <div class="acciones">
                          <label class="muted">
                            Correo
                            <select #evento
                                    [attr.aria-label]="'Evento a reenviar de la solicitud ' + (sol.numero || sol.id)">
                              <option value="OBSERVADA">Observaciones</option>
                              <option value="APROBADA">Aprobación</option>
                              <option value="RECHAZADA">Rechazo</option>
                            </select>
                          </label>
                          <button type="button" class="button button-small"
                                  [disabled]="reenviando() === sol.id"
                                  (click)="reenviar(sol, evento.value)">
                            {{ reenviando() === sol.id ? 'Reenviando…' : 'Reenviar' }}
                          </button>
                          <button type="button" class="button button-ghost button-small"
                                  [disabled]="descargando() === sol.id"
                                  (click)="constancia(sol)">
                            {{ descargando() === sol.id ? 'Generando…' : 'Constancia' }}
                          </button>
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            }

            <h4>Últimas notificaciones</h4>
            @if (ficha.notificaciones.length === 0) {
              <p class="muted">Todavía no se enviaron correos a este alumno.</p>
            } @else {
              <ul>
                @for (n of ficha.notificaciones; track n.id) {
                  <li>
                    <strong>{{ n.evento }}</strong> · {{ n.destinatario }} ·
                    <span class="muted">{{ n.estado }} · {{ n.created_at | date: 'short' }}</span>
                  </li>
                }
              </ul>
            }
          </article>
        }
      }
    </section>
  `,
})
export class AdminAlumnosComponent {
  private fb = inject(FormBuilder);
  private service = inject(AdminAlumnosService);
  private auth = inject(AuthService);
  private destroyRef = inject(DestroyRef);

  protected readonly form = this.fb.nonNullable.group({
    q: ['', [Validators.required, Validators.minLength(2)]],
  });
  protected readonly contacto = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    celular: [''],
    domicilio: [''],
  });

  protected readonly resultados = signal<AlumnoFicha[] | null>(null);
  protected readonly buscando = signal(false);
  protected readonly error = signal('');
  protected readonly mensaje = signal('');
  protected readonly editando = signal<number | null>(null);
  protected readonly guardando = signal(false);
  protected readonly reenviando = signal<number | null>(null);
  protected readonly descargando = signal<number | null>(null);

  esAdmin() { return this.auth.role() === 'admin'; }

  buscar() {
    if (this.form.invalid || this.buscando()) return;
    this.buscando.set(true);
    this.error.set('');
    this.mensaje.set('');
    this.resultados.set(null);
    this.service.buscar(this.form.controls.q.value)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (fichas) => { this.resultados.set(fichas); this.buscando.set(false); },
        error: () => { this.error.set('No pudimos buscar alumnos. Reintentá en unos segundos.'); this.buscando.set(false); },
      });
  }

  editar(ficha: AlumnoFicha) {
    this.mensaje.set('');
    this.contacto.reset({
      email: ficha.email,
      celular: ficha.celular ?? '',
      domicilio: ficha.domicilio ?? '',
    });
    this.editando.set(ficha.id);
  }

  cancelarEdicion() { this.editando.set(null); }

  guardar(ficha: AlumnoFicha) {
    if (this.contacto.invalid || this.guardando()) return;
    const cambios: CambiosContacto = this.contacto.getRawValue();
    this.guardando.set(true);
    this.error.set('');
    this.service.actualizar(ficha.id, cambios)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (actualizada) => {
          this.reemplazar(actualizada);
          this.editando.set(null);
          this.guardando.set(false);
          this.mensaje.set('Datos de contacto actualizados.');
        },
        error: (err) => {
          this.guardando.set(false);
          this.error.set(err?.status === 409
            ? 'Ese correo ya está registrado por otro alumno.'
            : 'No pudimos guardar los cambios.');
        },
      });
  }

  reenviar(sol: AlumnoSolicitud, evento: string) {
    if (this.reenviando() !== null) return;
    if (!confirm(`¿Reenviar el correo de ${evento.toLowerCase()} de la solicitud ${sol.numero || sol.id}?`)) return;
    this.reenviando.set(sol.id);
    this.error.set('');
    this.mensaje.set('');
    this.service.reenviar(sol.id, evento as EventoNotificacion)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.reenviando.set(null);
          this.mensaje.set(`Correo reenviado a ${r.destinatario}.`);
        },
        error: (err) => {
          this.reenviando.set(null);
          this.error.set(err?.status === 404
            ? 'No hay un correo previo de ese evento para reenviar.'
            : 'No pudimos reenviar el correo.');
        },
      });
  }

  constancia(sol: AlumnoSolicitud) {
    this.descargando.set(sol.id);
    this.error.set('');
    this.service.descargarConstancia(sol.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          this.guardarBlob(blob, `constancia-${sol.numero || sol.id}.pdf`);
          this.descargando.set(null);
        },
        error: (err) => {
          this.descargando.set(null);
          this.error.set(err?.status === 409
            ? 'La constancia se habilita cuando la documentación está aprobada.'
            : 'No pudimos descargar la constancia.');
        },
      });
  }

  private reemplazar(actualizada: AlumnoFicha) {
    this.resultados.update(fichas =>
      (fichas ?? []).map(ficha => ficha.id === actualizada.id ? actualizada : ficha));
  }

  private guardarBlob(blob: Blob, nombre: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    a.click();
    URL.revokeObjectURL(url);
  }
}
