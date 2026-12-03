import { Component, OnInit, inject, signal } from '@angular/core';
import { Carrera, SolicitudAuditoria, AuditoriaService, guardarArchivo } from '../auditoria.service';

@Component({
  selector: 'app-auditoria-exportaciones',
  standalone: true,
  styles: [`
    .acciones { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  `],
  template: `
    <h1>Auditoría documental</h1>
    <p class="muted">Exportaciones del legajo de un alumno y del listado de solicitudes.</p>
    @if (errorCarga()) { <p role="alert">{{ errorCarga() }}</p> }

    <section class="card">
      <h2>Exportar legajo del alumno</h2>
      <p>El ZIP incluye los datos del alumno, sus solicitudes y todas las versiones disponibles de los documentos. El archivo legajo.json identifica las versiones faltantes.</p>
      <label>Seleccioná una solicitud del alumno
        <select [value]="solicitudSeleccionada()" (change)="solicitudSeleccionada.set($any($event.target).value)">
          <option value="">Seleccioná una solicitud</option>
          @for (sol of solicitudes(); track sol.id) {
            <option [value]="sol.id">{{ sol.numero || ('Borrador ' + sol.id) }} · DNI {{ sol.dni }}</option>
          }
        </select>
      </label>
      <div class="acciones">
        <button type="button" (click)="exportarLegajo()" [disabled]="exportandoLegajo()">
          {{ exportandoLegajo() ? 'Preparando legajo…' : 'Exportar legajo ZIP' }}
        </button>
      </div>
      @if (errorLegajo()) { <p role="alert">{{ errorLegajo() }}</p> }
    </section>

    <section class="card">
      <h2>Listado de alumnos</h2>
      <p>Las fechas filtran por la última resolución de auditoría o rechazo administrativo.</p>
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
        <label>Desde
          <input type="date" [value]="desde()" (change)="desde.set($any($event.target).value)">
        </label>
        <label>Hasta
          <input type="date" [value]="hasta()" (change)="hasta.set($any($event.target).value)">
        </label>
      </div>
      <div class="acciones">
        <button type="button" (click)="exportarListado()" [disabled]="exportandoListado()">
          {{ exportandoListado() ? 'Generando listado…' : 'Exportar listado CSV' }}
        </button>
      </div>
      @if (errorListado()) { <p role="alert">{{ errorListado() }}</p> }
    </section>
  `,
})
export class ExportacionesComponent implements OnInit {
  private auditoria = inject(AuditoriaService);

  readonly solicitudes = signal<SolicitudAuditoria[]>([]);
  readonly carreras = signal<Carrera[]>([]);
  readonly solicitudSeleccionada = signal('');
  readonly resultado = signal('');
  readonly carrera = signal('');
  readonly desde = signal('');
  readonly hasta = signal('');
  readonly exportandoLegajo = signal(false);
  readonly exportandoListado = signal(false);
  readonly errorLegajo = signal('');
  readonly errorListado = signal('');
  readonly errorCarga = signal('');

  ngOnInit() {
    this.auditoria.solicitudes().subscribe({
      next: filas => this.solicitudes.set(filas),
      error: () => this.errorCarga.set('No se pudo cargar el listado de solicitudes.'),
    });
    this.auditoria.carreras().subscribe({
      next: carreras => this.carreras.set(carreras),
      error: () => this.errorListado.set('No se pudieron cargar las opciones de carrera.'),
    });
  }

  exportarLegajo() {
    const solicitud = this.solicitudSeleccionada();
    if (this.exportandoLegajo()) return;
    if (!solicitud) {
      this.errorLegajo.set('Seleccioná una solicitud para exportar el legajo.');
      return;
    }
    this.exportandoLegajo.set(true);
    this.errorLegajo.set('');
    this.auditoria.legajo(Number(solicitud)).subscribe({
      next: archivo => {
        guardarArchivo(archivo, `legajo-solicitud-${solicitud}.zip`);
        this.exportandoLegajo.set(false);
      },
      error: () => {
        this.exportandoLegajo.set(false);
        this.errorLegajo.set('No se pudo exportar el legajo. Intentá nuevamente.');
      },
    });
  }

  exportarListado() {
    if (this.exportandoListado()) return;
    this.errorListado.set('');
    const desde = this.desde();
    const hasta = this.hasta();
    if (desde && hasta && desde > hasta) {
      this.errorListado.set('La fecha desde debe ser anterior o igual a la fecha hasta.');
      return;
    }
    this.exportandoListado.set(true);
    this.auditoria.listado({
      resultado: this.resultado(), carrera: this.carrera(), desde, hasta,
    }).subscribe({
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
