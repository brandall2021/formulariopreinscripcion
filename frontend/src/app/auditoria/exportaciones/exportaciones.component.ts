import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Carrera, SolicitudAuditoria, AuditoriaService, guardarArchivo } from '../auditoria.service';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { ResponsiveTableComponent } from '../../shared/responsive-table.component';

@Component({
  selector: 'app-auditoria-exportaciones',
  standalone: true,
  imports: [FeedbackStateComponent, PageHeaderComponent, ResponsiveTableComponent],
  styles: [`
    .acciones { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .buscador { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); align-items: end; }
    .tabla { width: 100%; border-collapse: collapse; }
    .tabla th, .tabla td { padding: 8px; border-bottom: 1px solid var(--line); text-align: left; }
    .tabla th { font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
    .tabla tr:last-child td { border-bottom: 0; }
  `],
  template: `
    <div class="admin-page">
      <app-page-header title="Auditoría documental"
        description="Exportaciones del legajo de un alumno y del listado de solicitudes." />
      @if (loading()) { <app-feedback-state kind="loading" message="Cargando exportaciones…" /> }
       @if (errorCarga()) { <app-feedback-state kind="error" [message]="errorCarga()" (retry)="cargar()" /> }
      @if (errorListado()) { <p role="alert">{{ errorListado() }}</p> }

      @if (!loading() && !initialError()) {
    <section class="admin-panel">
      <h2>Exportar legajo del alumno</h2>
      <p>El ZIP incluye los datos del alumno, sus solicitudes y todas las versiones disponibles de los documentos. El archivo legajo.json identifica las versiones faltantes.</p>
      <div class="buscador">
        <label>Buscar alumno
          <input type="search" [value]="busquedaLegajo()" (input)="busquedaLegajo.set($any($event.target).value)"
                 placeholder="DNI, nombre, apellido o número de solicitud" autocomplete="off">
        </label>
        <label>Carrera
          <select [value]="carreraLegajo()" (change)="carreraLegajo.set($any($event.target).value)">
            <option value="">Todas las carreras</option>
            @for (opcion of carreras(); track opcion.id) {
              <option [value]="opcion.nombre">{{ opcion.nombre }}</option>
            }
          </select>
        </label>
      </div>
      @if (solicitudesFiltradas().length) {
        <app-responsive-table label="Tabla de solicitudes para exportar">
        <table class="tabla admin-table" aria-label="Solicitudes disponibles para exportar el legajo">
          <thead>
             <tr><th scope="col">Solicitud</th><th scope="col">DNI</th><th scope="col">Carrera</th><th scope="col">Bloque y horarios</th><th scope="col">Acción</th></tr>
          </thead>
          <tbody>
            @for (sol of solicitudesFiltradas(); track sol.id) {
              <tr>
                <td>{{ sol.numero || ('Borrador ' + sol.id) }}</td>
                <td>{{ sol.dni }}</td>
                <td>{{ sol.carrera }}</td>
                <td>{{ sol.bloque || 'Sin seleccionar' }}
                  @for (horario of sol.horarios ?? []; track horario.materia + horario.dia_semana) {
                    <div>{{ horario.materia }} · día {{ horario.dia_semana }}
                      {{ horario.hora_inicio }}–{{ horario.hora_fin }}</div>
                  }
                </td>
                <td>
                  <button type="button" class="button button-ghost button-small"
                          [disabled]="exportandoLegajo() === sol.id"
                          (click)="exportarLegajo(sol)">
                    {{ exportandoLegajo() === sol.id ? 'Preparando…' : 'Exportar legajo ZIP' }}
                  </button>
                </td>
              </tr>
            }
          </tbody>
        </table>
        </app-responsive-table>
      } @else {
        <app-feedback-state kind="empty" message="No hay solicitudes que coincidan con la búsqueda." />
      }
      @if (errorLegajo()) { <p role="alert">{{ errorLegajo() }}</p> }
    </section> }

    <section class="admin-panel">
      <h2>Listado de alumnos</h2>
      <p>Exporta el listado de solicitudes con su estado actual y la última resolución de auditoría.</p>
      <div class="grid-2">
        <label>Resultado
          <select [value]="resultado()" (change)="resultado.set($any($event.target).value)">
            <option value="">Todos los estados</option>
            <option value="APROBADA">Aprobadas</option>
            <option value="RECHAZADA">Rechazadas</option>
            <option value="OBSERVADA">Observadas</option>
          </select>
        </label>
        <label>Carrera
          <select [value]="carrera()" (change)="carrera.set($any($event.target).value)">
            <option value="">Todas las carreras</option>
            @for (opcion of carreras(); track opcion.id) {
              <option [value]="opcion.id">{{ opcion.nombre }}</option>
            }
          </select>
        </label>
      </div>
      <div class="acciones admin-toolbar">
        <button type="button" (click)="exportarListado()" [disabled]="exportandoListado()">
          {{ exportandoListado() ? 'Generando listado…' : 'Exportar listado CSV' }}
        </button>
      </div>
      @if (errorListado()) { <p role="alert">{{ errorListado() }}</p> }
    </section>
    </div>
  `,
})
export class ExportacionesComponent implements OnInit {
  private auditoria = inject(AuditoriaService);

  readonly solicitudes = signal<SolicitudAuditoria[]>([]);
  readonly carreras = signal<Carrera[]>([]);
  readonly busquedaLegajo = signal('');
  readonly carreraLegajo = signal('');
  readonly resultado = signal('');
  readonly carrera = signal('');
  readonly exportandoLegajo = signal<number | null>(null);
  readonly exportandoListado = signal(false);
  readonly errorLegajo = signal('');
  readonly errorListado = signal('');
   readonly errorCarga = signal('');
   readonly loading = signal(true);
   readonly initialError = signal(false);
   private initialLoadsPending = 0;

  readonly solicitudesFiltradas = computed(() => {
    const texto = this.busquedaLegajo().trim().toLowerCase();
    const carrera = this.carreraLegajo();
    return this.solicitudes().filter(sol => {
      const coincideCarrera = !carrera || sol.carrera === carrera;
      const coincideTexto = !texto || [sol.numero, sol.dni, sol.carrera, sol.estado]
        .some(valor => (valor || '').toString().toLowerCase().includes(texto));
      return coincideCarrera && coincideTexto;
    });
  });

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.loading.set(true);
    this.initialError.set(false);
    this.errorCarga.set('');
    this.errorListado.set('');
    this.initialLoadsPending = 2;
    this.auditoria.solicitudes().subscribe({
      next: filas => { this.solicitudes.set(filas); this.initialLoadDone(); },
      error: () => { this.initialError.set(true); this.errorCarga.set('No se pudo cargar el listado de solicitudes.'); this.initialLoadDone(); },
    });
    this.auditoria.carreras().subscribe({
      next: carreras => { this.carreras.set(carreras); this.initialLoadDone(); },
      error: () => { this.initialError.set(true); this.errorListado.set('No se pudieron cargar las opciones de carrera.'); this.initialLoadDone(); },
    });
  }

  private initialLoadDone() {
    this.initialLoadsPending -= 1;
    if (!this.initialLoadsPending) this.loading.set(false);
  }

  exportarLegajo(sol: SolicitudAuditoria) {
    if (this.exportandoLegajo() !== null) return;
    this.exportandoLegajo.set(sol.id);
    this.errorLegajo.set('');
    this.auditoria.legajo(sol.id).subscribe({
      next: respuesta => {
        const archivo = respuesta.body;
        if (archivo) {
          const nombre = respuesta.headers.get('Content-Disposition')
            ?.match(/filename="?([^";]+)"?/i)?.[1]
            || `legajo-solicitud-${sol.id}.zip`;
          guardarArchivo(archivo, nombre);
        }
        this.exportandoLegajo.set(null);
      },
      error: () => {
        this.exportandoLegajo.set(null);
        this.errorLegajo.set('No se pudo exportar el legajo. Intentá nuevamente.');
      },
    });
  }

  exportarListado() {
    if (this.exportandoListado()) return;
    this.errorListado.set('');
    this.exportandoListado.set(true);
    this.auditoria.listado({ resultado: this.resultado(), carrera: this.carrera() }).subscribe({
      next: archivo => {
        guardarArchivo(archivo, 'listado-auditoria.csv');
        this.exportandoListado.set(false);
      },
      error: () => {
        this.exportandoListado.set(false);
        this.errorListado.set('No se pudo exportar el listado. Intentá nuevamente.');
      },
    });
  }
}
