import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import {
  AdminAlumnosService,
  AlumnoFicha,
  AlumnoInput,
  AlumnoPage,
  AlumnoSolicitud,
  EventoNotificacion,
} from './admin-alumnos.service';
import { AlumnoFormComponent } from './alumno-form.component';


@Component({
  selector: 'app-admin-alumnos',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, AlumnoFormComponent],
  styles: [`
    .cabecera, .filtros, .acciones, .paginacion {
      display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    }
    .cabecera { justify-content: space-between; }
    .filtros { display: grid; grid-template-columns: minmax(240px, 1fr) 190px auto; align-items: end; }
    .tabla { width: 100%; border-collapse: collapse; }
    .tabla th, .tabla td { padding: 10px 8px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: middle; }
    .tabla th { font-size: .78rem; text-transform: uppercase; letter-spacing: .04em; color: #4a5568; }
    .detalle { background: #f8fafc; padding: 14px; }
    .datos { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px 18px; }
    .datos dt { font-size: .78rem; font-weight: 750; color: var(--muted); }
    .datos dd { margin: 2px 0 0; overflow-wrap: anywhere; }
    .paginacion { justify-content: center; }
    .aviso-error { color: #8a0f19; font-weight: 650; }
    .aviso-ok { color: #14532d; font-weight: 650; }
    @media (max-width: 760px) {
      .filtros { grid-template-columns: 1fr; }
      .tabla, .tabla tbody, .tabla tr, .tabla td { display: block; width: 100%; }
      .tabla thead { display: none; }
      .tabla tr { padding: 10px 0; border-bottom: 1px solid var(--line); }
      .tabla td { border: 0; padding: 4px 0; }
    }
  `],
  template: `
    <section class="stack" aria-labelledby="alumnos-title">
      <header class="cabecera">
        <div>
          <p class="muted">Administración</p>
          <h2 id="alumnos-title">Alumnos</h2>
          <p>Padrón general de alumnos, inscripciones y comunicaciones.</p>
        </div>
        @if (esAdmin()) {
          <button type="button" (click)="nuevo()">Nuevo alumno</button>
        }
      </header>

      <form class="filtros" [formGroup]="filtros" role="search" (ngSubmit)="buscar()">
        <label>
          DNI, nombre, apellido o correo
          <input formControlName="q" type="search" autocomplete="off"
                 placeholder="Búsqueda opcional">
        </label>
        <label>
          Estado
          <select formControlName="estado">
            <option value="todos">Todos</option>
            <option value="activos">Activos</option>
            <option value="inactivos">Inactivos</option>
          </select>
        </label>
        <button type="submit" [disabled]="cargando()">Buscar</button>
      </form>

      @if (mostrarFormulario()) {
        <app-alumno-form
          [alumno]="alumnoEditando()"
          (guardar)="guardarAlumno($event)"
          (cancelar)="cancelarFormulario()" />
      }

      @if (error()) { <p class="aviso-error" role="alert">{{ error() }}</p> }
      @if (mensaje()) { <p class="aviso-ok" role="status">{{ mensaje() }}</p> }
      @if (cargando()) { <p role="status">Cargando padrón…</p> }

      @if (!cargando() && pagina(); as datos) {
        @if (datos.items.length === 0) {
          <p role="status">No hay alumnos para mostrar.</p>
        } @else {
          <div class="card">
            <table class="tabla">
              <thead>
                <tr><th>Alumno</th><th>DNI</th><th>Correo</th><th>Estado</th><th>Acciones</th></tr>
              </thead>
              <tbody>
                @for (ficha of datos.items; track ficha.id) {
                  <tr>
                    <td><strong>{{ ficha.apellido }}, {{ ficha.nombres }}</strong></td>
                    <td>{{ ficha.dni }}</td>
                    <td>{{ ficha.email }}</td>
                    <td><span class="status">{{ ficha.activo ? 'Activo' : 'Inactivo' }}</span></td>
                    <td>
                      <div class="acciones">
                        <button type="button" class="button-small" (click)="alternarDetalle(ficha.id)">
                          {{ detalleAbierto() === ficha.id ? 'Ocultar detalle' : 'Ver detalle' }}
                        </button>
                        @if (esAdmin()) {
                          <button type="button" class="button button-ghost button-small"
                                  (click)="editar(ficha)">Editar</button>
                          <button type="button" class="button button-ghost button-small"
                                  [disabled]="cambiando() === ficha.id"
                                  (click)="cambiarEstado(ficha)">
                            {{ cambiando() === ficha.id
                              ? 'Guardando…'
                              : (ficha.activo ? 'Desactivar' : 'Reactivar') }}
                          </button>
                        }
                      </div>
                    </td>
                  </tr>
                  @if (detalleAbierto() === ficha.id) {
                    <tr>
                      <td colspan="5">
                        <div class="detalle stack">
                          <dl class="datos">
                            <div><dt>Fecha de nacimiento</dt><dd>{{ ficha.fecha_nacimiento || 'Sin registrar' }}</dd></div>
                            <div><dt>Celular</dt><dd>{{ ficha.celular || 'Sin registrar' }}</dd></div>
                            <div><dt>Domicilio</dt><dd>{{ ficha.domicilio || 'Sin registrar' }}</dd></div>
                            <div><dt>Discapacidad</dt><dd>{{ ficha.discapacidad ? 'Sí' : 'No' }}</dd></div>
                          </dl>
                          <h3>Solicitudes</h3>
                          @if (ficha.solicitudes.length === 0) {
                            <p class="muted">Sin solicitudes registradas.</p>
                          } @else {
                            <table class="tabla">
                              <thead><tr><th>Número</th><th>Carrera</th><th>Estado</th><th>Acciones</th></tr></thead>
                              <tbody>
                                @for (sol of ficha.solicitudes; track sol.id) {
                                  <tr>
                                    <td>{{ sol.numero || ('#' + sol.id) }}</td>
                                    <td>{{ sol.carrera }}</td>
                                    <td>{{ sol.estado }}</td>
                                    <td>
                                      <div class="acciones">
                                        <select #evento [attr.aria-label]="'Evento solicitud ' + sol.id">
                                          <option value="OBSERVADA">Observaciones</option>
                                          <option value="APROBADA">Aprobación</option>
                                          <option value="RECHAZADA">Rechazo</option>
                                        </select>
                                        <button type="button" class="button-small"
                                                [disabled]="reenviando() === sol.id"
                                                (click)="reenviar(sol, evento.value)">Reenviar</button>
                                        <button type="button" class="button button-ghost button-small"
                                                [disabled]="descargando() === sol.id"
                                                (click)="constancia(sol)">Constancia</button>
                                      </div>
                                    </td>
                                  </tr>
                                }
                              </tbody>
                            </table>
                          }
                          <h3>Últimas notificaciones</h3>
                          @if (ficha.notificaciones.length === 0) {
                            <p class="muted">Todavía no se enviaron correos.</p>
                          } @else {
                            <ul>
                              @for (n of ficha.notificaciones; track n.id) {
                                <li><strong>{{ n.evento }}</strong> · {{ n.destinatario }} ·
                                  {{ n.estado }} · {{ n.created_at | date: 'short' }}</li>
                              }
                            </ul>
                          }
                        </div>
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        }
        <nav class="paginacion" aria-label="Paginación del padrón">
          <button type="button" [disabled]="datos.page <= 1" (click)="irPagina(datos.page - 1)">
            Anterior
          </button>
          <span>Página {{ datos.page }} de {{ datos.pages || 1 }}</span>
          <button type="button" [disabled]="datos.page >= datos.pages"
                  (click)="irPagina(datos.page + 1)">Siguiente</button>
        </nav>
      }
    </section>
  `,
})
export class AdminAlumnosComponent implements OnInit {
  private fb = inject(FormBuilder);
  private service = inject(AdminAlumnosService);
  private auth = inject(AuthService);
  private destroyRef = inject(DestroyRef);
  readonly filtros = this.fb.nonNullable.group({
    q: [''],
    estado: ['todos' as 'todos' | 'activos' | 'inactivos'],
  });
  readonly pagina = signal<AlumnoPage | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');
  readonly mostrarFormulario = signal(false);
  readonly alumnoEditando = signal<AlumnoFicha | null>(null);
  readonly detalleAbierto = signal<number | null>(null);
  readonly guardando = signal(false);
  readonly cambiando = signal<number | null>(null);
  readonly reenviando = signal<number | null>(null);
  readonly descargando = signal<number | null>(null);

  ngOnInit() {
    this.cargar(1);
  }

  esAdmin() { return this.auth.role() === 'admin'; }

  cargar(page = 1) {
    this.cargando.set(true);
    this.error.set('');
    this.service.listar({
      q: this.filtros.controls.q.value,
      estado: this.filtros.controls.estado.value,
      page,
      page_size: 25,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => { this.pagina.set(data); this.cargando.set(false); },
      error: () => {
        this.error.set('No pudimos cargar el padrón. Reintentá en unos segundos.');
        this.cargando.set(false);
      },
    });
  }

  buscar() { this.cargar(1); }
  irPagina(page: number) { this.cargar(page); }

  nuevo() {
    this.alumnoEditando.set(null);
    this.mostrarFormulario.set(true);
    this.mensaje.set('');
  }

  editar(alumno: AlumnoFicha) {
    this.alumnoEditando.set(alumno);
    this.mostrarFormulario.set(true);
    this.mensaje.set('');
  }

  cancelarFormulario() {
    this.mostrarFormulario.set(false);
    this.alumnoEditando.set(null);
  }

  guardarAlumno(data: AlumnoInput) {
    if (this.guardando()) return;
    this.guardando.set(true);
    this.error.set('');
    const actual = this.alumnoEditando();
    const operacion = actual
      ? this.service.actualizar(actual.id, data)
      : this.service.crear(data);
    operacion.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: alumno => {
        this.actualizarLocal(alumno, !actual);
        this.guardando.set(false);
        this.cancelarFormulario();
        this.mensaje.set(actual ? 'Alumno actualizado.' : 'Alumno creado.');
        this.cargar(this.pagina()?.page ?? 1);
      },
      error: err => {
        this.guardando.set(false);
        this.error.set(err?.status === 409
          ? 'El correo o DNI ya pertenece a otro alumno.'
          : 'No pudimos guardar el alumno.');
      },
    });
  }

  cambiarEstado(alumno: AlumnoFicha) {
    if (this.cambiando() !== null) return;
    if (alumno.activo && !confirm(`¿Desactivar a ${alumno.apellido}, ${alumno.nombres}?`)) return;
    this.cambiando.set(alumno.id);
    this.error.set('');
    this.service.cambiarEstado(alumno.id, !alumno.activo)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: actualizado => {
          this.actualizarLocal(actualizado);
          this.cambiando.set(null);
          this.mensaje.set(actualizado.activo ? 'Alumno reactivado.' : 'Alumno desactivado.');
          this.cargar(this.pagina()?.page ?? 1);
        },
        error: () => {
          this.cambiando.set(null);
          this.error.set('No pudimos cambiar el estado del alumno.');
        },
      });
  }

  alternarDetalle(id: number) {
    this.detalleAbierto.update(actual => actual === id ? null : id);
  }

  reenviar(sol: AlumnoSolicitud, evento: string) {
    if (this.reenviando() !== null) return;
    if (!confirm(`¿Reenviar el correo de ${evento.toLowerCase()}?`)) return;
    this.reenviando.set(sol.id);
    this.service.reenviar(sol.id, evento as EventoNotificacion)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: resultado => {
          this.reenviando.set(null);
          this.mensaje.set(`Correo reenviado a ${resultado.destinatario}.`);
        },
        error: err => {
          this.reenviando.set(null);
          if (err?.status === 404) {
            const detail = String(err?.error?.detail ?? '').toLowerCase();
            this.error.set(detail.includes('no hay una notificación previa')
              ? 'No hay un correo previo de ese evento para reenviar.'
              : 'La API no reconoce el endpoint de reenvío. Verificá que el backend esté actualizado.');
          } else if (err?.status === 0) {
            this.error.set('No pudimos conectar con la API para reenviar el correo.');
          } else {
            this.error.set('No pudimos reenviar el correo.');
          }
        },
      });
  }

  constancia(sol: AlumnoSolicitud) {
    this.descargando.set(sol.id);
    this.service.descargarConstancia(sol.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: blob => {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `constancia-${sol.numero || sol.id}.pdf`;
          link.click();
          URL.revokeObjectURL(url);
          this.descargando.set(null);
        },
        error: err => {
          this.descargando.set(null);
          this.error.set(err?.status === 409
            ? 'La constancia se habilita cuando la documentación está aprobada.'
            : 'No pudimos descargar la constancia.');
        },
      });
  }

  private actualizarLocal(alumno: AlumnoFicha, agregar = false) {
    this.pagina.update(pagina => {
      if (!pagina) return pagina;
      const existe = pagina.items.some(item => item.id === alumno.id);
      const items = existe
        ? pagina.items.map(item => item.id === alumno.id ? alumno : item)
        : agregar ? [...pagina.items, alumno] : pagina.items;
      return { ...pagina, items, total: pagina.total + (!existe && agregar ? 1 : 0) };
    });
  }
}
