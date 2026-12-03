import { Component, OnInit, inject, signal } from '@angular/core';
import { AprobacionAuditoria, AuditoriaService } from '../auditoria.service';

const fechaArgentina = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires',
  dateStyle: 'short', timeStyle: 'medium',
});

@Component({
  selector: 'app-auditoria-historial',
  standalone: true,
  styles: [`
    .tabla-aprobaciones { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; text-align: left; }
    th, td { padding: 8px; border-bottom: 1px solid var(--line); }
    th { font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
  `],
  template: `
    <h1>Auditoría documental</h1>
    <p class="muted">Historial de aprobación y rechazo de documentos.</p>
    @if (cargando()) {
      <p role="status">Cargando aprobaciones…</p>
    } @else if (error()) {
      <p role="alert">{{ error() }}</p>
      <button type="button" (click)="cargar()">Reintentar</button>
    } @else if (aprobaciones().length) {
      <div class="tabla-aprobaciones">
        <table aria-label="Historial de aprobación y rechazo de documentos">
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
                <td>{{ fila.resultado }}{{ fila.motivo ? ' · ' + fila.motivo : '' }}</td>
                <td>{{ fila.auditor }}</td>
                <td><time [attr.datetime]="fila.fecha">{{ formatearFecha(fila.fecha) }}</time></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      <p>No hay aprobaciones ni rechazos registrados.</p>
    }
  `,
})
export class HistorialComponent implements OnInit {
  private auditoria = inject(AuditoriaService);

  readonly aprobaciones = signal<AprobacionAuditoria[]>([]);
  readonly cargando = signal(true);
  readonly error = signal('');

  ngOnInit() { this.cargar(); }

  cargar() {
    this.cargando.set(true);
    this.error.set('');
    this.auditoria.aprobaciones().subscribe({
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

  formatearFecha(fecha: string) {
    return fechaArgentina.format(new Date(fecha));
  }
}
