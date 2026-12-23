import { Component, OnInit, inject, signal } from '@angular/core';
import { AprobacionAuditoria, AuditoriaService, Carrera, guardarArchivo } from '../auditoria.service';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { ResponsiveTableComponent } from '../../shared/responsive-table.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

const fechaArgentina = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires',
  dateStyle: 'short', timeStyle: 'medium',
});

@Component({
  selector: 'app-auditoria-historial',
  standalone: true,
  imports: [FeedbackStateComponent, PageHeaderComponent, ResponsiveTableComponent, StatusBadgeComponent],
  styles: [`
    .filtros { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); align-items: end; }
    .filtros .acciones { display: flex; flex-wrap: wrap; gap: 8px; grid-column: 1 / -1; }
    app-responsive-table { min-width: 0; }
    .tabla-aprobaciones { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; text-align: left; }
    th, td { padding: 8px; border-bottom: 1px solid var(--line); }
    th { font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
  `],
  template: `
    <div class="admin-page">
      <app-page-header title="Auditoría documental"
        description="Historial de aprobación y rechazo de documentos." />

    <form class="admin-panel filtros" (ngSubmit)="cargar()">
      <label>Resultado
        <select [value]="resultado()" (change)="resultado.set($any($event.target).value)">
          <option value="">Aprobados y rechazados</option>
          <option value="APROBADO">Aprobados</option>
          <option value="RECHAZADO">Rechazados</option>
        </select>
      </label>
      <label>Carrera
        <select [value]="carreraId()" (change)="carreraId.set($any($event.target).value)">
          <option value="">Todas las carreras</option>
          @for (carrera of carreras(); track carrera.id) {
            <option [value]="carrera.id">{{ carrera.nombre }}</option>
          }
        </select>
      </label>
      <label>Desde
        <input type="date" [value]="desde()" (change)="desde.set($any($event.target).value)">
      </label>
      <label>Hasta
        <input type="date" [value]="hasta()" (change)="hasta.set($any($event.target).value)">
      </label>
      <label>Buscar
        <input type="search" [value]="texto()" (input)="texto.set($any($event.target).value)"
               placeholder="Alumno, solicitud, documento o auditor" autocomplete="off">
      </label>
      <div class="acciones admin-toolbar">
        <button type="submit" [disabled]="cargando()">Filtrar</button>
        <button type="button" class="button button-ghost" (click)="limpiar()">Limpiar</button>
        <button type="button" class="button button-ghost" (click)="exportar()"
                [disabled]="!aprobaciones().length || exportando()">
          {{ exportando() ? 'Generando CSV…' : 'Exportar CSV' }}
        </button>
      </div>
      @if (errorFiltros()) { <p role="alert">{{ errorFiltros() }}</p> }
    </form>

    @if (cargando()) {
      <app-feedback-state kind="loading" message="Cargando aprobaciones…" />
    } @else if (error()) {
      <app-feedback-state kind="error" [message]="error()" (retry)="cargar()" />
    } @else if (aprobaciones().length) {
      <p class="muted">{{ aprobaciones().length }} decisiones encontradas.</p>
      <app-responsive-table><div class="tabla-aprobaciones admin-table-wrap">
        <table class="admin-table" aria-label="Historial de aprobación y rechazo de documentos">
          <thead>
            <tr>
              <th scope="col">Solicitud</th>
              <th scope="col">Alumno</th>
              <th scope="col">Documento</th>
              <th scope="col">Resultado y motivo</th>
              <th scope="col">Auditor</th>
              <th scope="col">Fecha y hora (Argentina)</th>
            </tr>
          </thead>
          <tbody>
            @for (fila of aprobaciones(); track fila.auditoria_id + ':' + fila.documento_id) {
              <tr>
                <td>{{ fila.solicitud }}</td>
                <td>{{ fila.alumno }}</td>
                <td>{{ fila.documento }} · v{{ fila.version }}</td>
                <td><app-status-badge [label]="fila.resultado"
                  [variant]="fila.resultado === 'APROBADO' ? 'success' : 'danger'" />
                  {{ fila.motivo ? ' · ' + fila.motivo : '' }}</td>
                <td>{{ fila.auditor }}</td>
                <td><time [attr.datetime]="fila.fecha">{{ formatearFecha(fila.fecha) }}</time></td>
              </tr>
            }
          </tbody>
        </table>
      </div></app-responsive-table>
    } @else {
      <app-feedback-state kind="empty" message="No hay aprobaciones ni rechazos para los filtros elegidos." />
    }
    </div>
  `,
})
export class HistorialComponent implements OnInit {
  private auditoria = inject(AuditoriaService);

  readonly aprobaciones = signal<AprobacionAuditoria[]>([]);
  readonly carreras = signal<Carrera[]>([]);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly errorFiltros = signal('');
  readonly resultado = signal('');
  readonly carreraId = signal('');
  readonly desde = signal('');
  readonly hasta = signal('');
  readonly texto = signal('');
  readonly exportando = signal(false);

  ngOnInit() {
    this.auditoria.carreras().subscribe({
      next: carreras => this.carreras.set(carreras),
      error: () => this.errorFiltros.set('No se pudieron cargar las opciones de carrera.'),
    });
    this.cargar();
  }

  cargar() {
    if (this.cargando()) return;
    const desde = this.desde();
    const hasta = this.hasta();
    if (desde && hasta && desde > hasta) {
      this.errorFiltros.set('La fecha desde debe ser anterior o igual a la fecha hasta.');
      return;
    }
    this.cargando.set(true);
    this.error.set('');
    this.errorFiltros.set('');
    this.auditoria.aprobaciones({ ...this.filtros() }).subscribe({
      next: filas => {
        this.aprobaciones.set(filas);
        this.cargando.set(false);
      },
      error: () => {
        this.error.set('No se pudo cargar el historial de aprobaciones.');
        this.cargando.set(false);
      },
    });
  }

  limpiar() {
    this.resultado.set('');
    this.carreraId.set('');
    this.desde.set('');
    this.hasta.set('');
    this.texto.set('');
    this.cargar();
  }

  exportar() {
    if (this.exportando() || !this.aprobaciones().length) return;
    const { ...filtros } = this.filtros();
    this.exportando.set(true);
    this.errorFiltros.set('');
    this.auditoria.listado({
      resultado: filtros.resultado === 'APROBADO' ? 'APROBADA'
        : filtros.resultado === 'RECHAZADO' ? 'RECHAZADA' : '',
      carrera: filtros.carrera_id,
      desde: filtros.desde,
      hasta: filtros.hasta,
      q: filtros.q,
    }).subscribe({
      next: archivo => {
        guardarArchivo(archivo, 'historial-auditoria.csv');
        this.exportando.set(false);
      },
      error: () => {
        this.exportando.set(false);
        this.errorFiltros.set('No se pudo exportar el CSV. Intentá nuevamente.');
      },
    });
  }

  formatearFecha(fecha: string) {
    return fechaArgentina.format(new Date(fecha));
  }

  private filtros() {
    return {
      resultado: this.resultado(),
      carrera_id: this.carreraId(),
      desde: this.desde(),
      hasta: this.hasta(),
      q: this.texto().trim(),
    };
  }
}
