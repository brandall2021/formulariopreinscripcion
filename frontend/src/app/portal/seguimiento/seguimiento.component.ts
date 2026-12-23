import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { BlockSubjectSchedule, EventoHistorialPublico, Solicitud, SolicitudService } from '../solicitud.service';
import { TimelineComponent } from '../../shared/timeline/timeline.component';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { ProgressStepperComponent, ProgressStep } from '../../shared/progress-stepper.component';

interface DetalleAlumno {
  solicitud: { id: number; numero: string | null; estado: string; tipo_ingresante: string; convocatoria: string | null; anio: number | null; carrera: string | null };
  alumno: { apellido: string | null; nombres: string | null; dni: string; email: string | null; celular: string | null };
  documentos: { documento_id: number; tipo_documento_id: number; orden: number; nombre: string; estado: string; version_vigente: number | null; object_key: string | null; mime: string | null }[];
}

const estados: Record<string, [string, string, string]> = {
  BORRADOR: ['Borrador', 'Completá la documentación para confirmar tu preinscripción.', 'Todavía no enviaste la solicitud. Cargá los documentos obligatorios y confirmá la preinscripción.'],
  RECIBIDA: ['Recibida', 'Recibimos tu preinscripción. La documentación pasará a validación.', 'No necesitás hacer nada por ahora. Te avisaremos si se requiere alguna corrección.'],
  EN_VALIDACION: ['En validación', 'Estamos verificando los archivos que enviaste.', 'No necesitás hacer nada. Esperá a que finalice la validación documental.'],
  EN_AUDITORIA: ['En revisión', 'El equipo de admisión está revisando tu documentación.', 'No necesitás hacer nada. Revisá esta pantalla más adelante para ver el resultado.'],
  OBSERVADA: ['Con observaciones', 'Revisá los motivos indicados en tu documentación.', 'Corregí solo los documentos observados y reenviá la solicitud.'],
  PENDIENTE_ALUMNO: ['Corrección pendiente', 'Revisá los motivos indicados en tu documentación.', 'Corregí solo los documentos observados y reenviá la solicitud para continuar.'],
  REENVIADA: ['Reenviada', 'Recibimos la documentación corregida.', 'No necesitás hacer nada. Tu documentación corregida quedó en cola para revisión.'],
  EN_REAUDITORIA: ['En nueva revisión', 'Estamos revisando la documentación corregida.', 'No necesitás hacer nada. Revisá esta pantalla más adelante para ver el resultado.'],
  DOCUMENTACION_APROBADA: ['Documentación aprobada', 'El equipo de admisión aprobó tus documentos.', 'No necesitás cargar más documentos. Esperá la finalización del trámite.'],
  FINALIZADA: ['Finalizada', 'El trámite de preinscripción finalizó.', 'El trámite ya no requiere acciones de tu parte.'],
  RECHAZADA: ['Rechazada', 'La solicitud de preinscripción fue rechazada.', 'Si necesitás más información, contactá a la facultad por los canales oficiales.'],
};

@Component({
  selector: 'app-seguimiento',
  standalone: true,
  imports: [RouterLink, TimelineComponent, FeedbackStateComponent, PageHeaderComponent, ProgressStepperComponent],
  styles: [`
    :host { display: block; max-width: 800px; margin-inline: auto; }
    .tracking-header { padding: clamp(24px, 5vw, 48px); border-radius: var(--radius);
      background: var(--navy); color: white; }
    .tracking-header h1 { color: inherit; }
    .tracking-header p { margin: 0 0 8px; color: #dcebf6; }
    .state h2 { margin-top: 12px; font-size: 1.45rem; }
    .observations { padding-inline-start: 1.25rem; }
    .observations li { padding-block: 8px; overflow-wrap: anywhere; }
    .button { text-decoration: none; }
    .actions { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 12px; }
    .secondary { background: white; color: var(--navy); border: 1px solid var(--navy); }
    .secondary:hover { background: #eef4fa; }
    @media (max-width: 640px) { .actions button { width: 100%; } }
    .doc-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
    .doc-item { display: flex; justify-content: space-between; gap: 12px; align-items: center; padding: 12px; border: 1px solid var(--line); border-radius: var(--radius); }
    .doc-meta { min-width: 0; }
    .doc-meta strong, .doc-meta span { display: block; overflow-wrap: anywhere; }
    dl { display: grid; grid-template-columns: minmax(140px, 220px) 1fr; gap: 8px 16px; margin: 0; }
    dt { font-weight: 600; color: var(--muted); }
    dd { margin: 0; overflow-wrap: anywhere; }
    @media (max-width: 640px) { dl { grid-template-columns: 1fr; } .doc-item { flex-direction: column; align-items: stretch; } }
  `],
  template: `
    <div class="stack">
       <app-page-header title="Mi preinscripción"
         description="Consultá el estado y el recorrido de tu solicitud.">
         <span page-header-actions>
           @if (solicitud?.numero; as numero) { Solicitud <strong>{{ numero }}</strong> }
         </span>
       </app-page-header>
       <app-progress-stepper [steps]="steps" (stepSelected)="navegarPaso($event)" />
       <header class="tracking-header">
         <p>Estado de tu trámite</p>
         <h1>Seguimiento</h1>
         @if (solicitud?.numero; as numero) { <p>Solicitud <strong>{{ numero }}</strong></p> }
       </header>
       @if (cargando) {
         <app-feedback-state kind="loading" message="Consultando tu preinscripción…" />
       } @else if (error) {
         <div class="card">
           <app-feedback-state kind="error" [message]="error" (retry)="cargar()" />
          @if (idValido) {
            <p class="muted">Podés volver a intentar la consulta. Si el problema continúa, esperá unos minutos e ingresá de nuevo.</p>
            <button type="button" (click)="cargar()">Volver a intentar</button>
          }
        </div>
      } @else if (solicitud) {
        <section class="state" aria-labelledby="estado-titulo">
          <span class="status">Estado de la solicitud</span>
          <h2 id="estado-titulo">{{ estado[0] }}</h2>
          <p>{{ estado[1] }}</p>
          <p class="muted">{{ ayudaEstado }}</p>
          @if (solicitud.estado === 'BORRADOR' || solicitud.estado === 'PENDIENTE_ALUMNO') {
            <p class="muted">Usá el botón de abajo para continuar con el trámite desde donde quedó.</p>
            <a class="button" [routerLink]="['/portal/documentos', solicitud.id]">
              {{ solicitud.estado === 'BORRADOR' ? 'Continuar con la documentación' : 'Corregir documentos' }}
            </a>
          }
          @if (solicitud.estado !== 'BORRADOR') {
            <div class="actions">
              <button type="button" class="secondary" (click)="descargarComprobante()" [disabled]="descargandoComprobante">
                {{ descargandoComprobante ? 'Generando comprobante…' : 'Descargar comprobante (PDF)' }}
              </button>
            </div>
          }
        </section>
        @if (solicitud.bloque) {
          <section class="card" aria-labelledby="bloque-titulo">
            <h2 id="bloque-titulo">Bloque confirmado: {{ solicitud.bloque }}</h2>
            <ul>
              @for (schedule of solicitud.horarios ?? []; track $index) {
                <li>{{ schedule.materia ?? schedule.nombre }} · {{ dia(schedule.dia_semana) }} · {{ schedule.hora_inicio }} a {{ schedule.hora_fin }}</li>
              }
            </ul>
          </section>
        }
        <section aria-labelledby="recorrido-titulo" class="card">
          <h2 id="recorrido-titulo">Recorrido de tu solicitud</h2>
          @if (errorHistorial) {
            <app-feedback-state kind="error" [message]="errorHistorial" (retry)="cargar()" />
          } @else {
            <app-timeline [eventos]="historial" />
          }
        </section>
        @if (observados.length) {
          <section aria-labelledby="observaciones-titulo">
            <h2 id="observaciones-titulo">Observaciones de documentos</h2>
            <p class="muted">Revisá cada observación, corregí el documento indicado y volvé a enviarlo desde “Corregir documentos”.</p>
            <ul class="observations">
              @for (obs of observados; track $index) {
                <li><strong>Documento {{ obs.documento_id }}</strong> · {{ obs.motivo }}</li>
              }
            </ul>
          </section>
        }
        @if (puedeVerConstancia) {
          <section aria-labelledby="constancia-titulo" class="card stack">
            <h2 id="constancia-titulo">Constancia y documentación</h2>
            <p class="muted">Tu documentación fue aprobada. Podés revisar tus datos, descargar los archivos que subiste y bajar tu constancia con QR de seguimiento.</p>
            @if (detalle) {
              <dl>
                <dt>Solicitud</dt><dd>{{ detalle.solicitud.numero || solicitud.id }}</dd>
                <dt>Apellido y nombres</dt><dd>{{ detalle.alumno.apellido }}, {{ detalle.alumno.nombres }}</dd>
                <dt>DNI</dt><dd>{{ detalle.alumno.dni }}</dd>
                <dt>Email</dt><dd>{{ detalle.alumno.email || '-' }}</dd>
                <dt>Carrera</dt><dd>{{ detalle.solicitud.carrera || '-' }}</dd>
                <dt>Convocatoria</dt><dd>{{ detalle.solicitud.convocatoria || '-' }} {{ detalle.solicitud.anio ? '(' + detalle.solicitud.anio + ')' : '' }}</dd>
              </dl>
              <div class="actions">
                <button type="button" (click)="descargarConstancia()" [disabled]="descargandoConstancia">
                  {{ descargandoConstancia ? 'Generando constancia…' : 'Descargar constancia (PDF)' }}
                </button>
              </div>
              <h3>Archivos subidos</h3>
               @for (grupo of documentosAgrupados; track grupo.tipo_documento_id) {
                 <h4>{{ grupo.nombre }}</h4>
                 <ul class="doc-list">
                   @for (doc of grupo.archivos; track doc.documento_id) {
                     <li class="doc-item">
                       <div class="doc-meta">
                         <strong>Archivo {{ doc.orden }}</strong>
                         <span class="muted">{{ doc.estado }}{{ doc.version_vigente ? ' · versión ' + doc.version_vigente : '' }}</span>
                       </div>
                       @if (doc.object_key) {
                         <button type="button" class="secondary" (click)="descargarArchivo(doc.documento_id, doc.nombre)"
                                 [disabled]="descargandoDocId === doc.documento_id">
                           {{ descargandoDocId === doc.documento_id ? 'Descargando…' : 'Descargar archivo' }}
                         </button>
                       }
                     </li>
                   }
                 </ul>
               }
            } @else {
              <p class="muted" role="status">Cargando constancia y archivos…</p>
            }
            @if (errorConstancia) { <p class="error" role="alert">{{ errorConstancia }}</p> }
          </section>
        }
      }
    </div>
  `,
})
export class SeguimientoComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private service = inject(SolicitudService);
  private destroyRef = inject(DestroyRef);
  private id = Number(this.route.snapshot.paramMap.get('id'));
  idValido = Number.isSafeInteger(this.id) && this.id > 0;
  solicitud: Solicitud | null = null;
  observados: { documento_id: number; motivo: string }[] = [];
  detalle: DetalleAlumno | null = null;
   historial: EventoHistorialPublico[] = [];
  cargando = false;
  error = '';
  errorHistorial = '';
  descargandoConstancia = false;
  descargandoComprobante = false;
  descargandoDocId: number | null = null;
  errorConstancia = '';

  get steps(): ProgressStep[] {
    const estado = this.solicitud?.estado;
    const draft = estado === 'BORRADOR';
    const editable = draft || estado === 'PENDIENTE_ALUMNO';
    return [
      { label: 'Datos personales', state: draft ? 'completed' : 'locked', route: '/portal/datos', enabled: draft },
      { label: 'Documentación', state: editable ? 'completed' : 'locked', route: editable ? '/portal/documentos' : undefined, enabled: editable },
      { label: 'Confirmación/seguimiento', state: 'current', enabled: false },
    ];
  }

  navegarPaso(step: ProgressStep) {
    if (!step.enabled || !step.route) return;
    void this.router.navigate([step.route, this.id]);
  }

  get estado() {
    const [titulo, descripcion] = estados[this.solicitud?.estado ?? ''] ?? ['Estado sin detalle', 'Volvé a consultar más tarde.'];
    return [titulo, descripcion] as const;
  }

  get ayudaEstado() {
    return estados[this.solicitud?.estado ?? '']?.[2] ?? 'Si no ves cambios, volvé a consultar más tarde.';
  }

  get puedeVerConstancia() {
    return this.solicitud?.estado === 'DOCUMENTACION_APROBADA' || this.solicitud?.estado === 'FINALIZADA';
  }

  get documentosAgrupados() {
    const grupos = new Map<number, { tipo_documento_id: number; nombre: string; archivos: DetalleAlumno['documentos'] }>();
    for (const doc of this.detalle?.documentos ?? []) {
      if (!grupos.has(doc.tipo_documento_id)) {
        grupos.set(doc.tipo_documento_id, { tipo_documento_id: doc.tipo_documento_id, nombre: doc.nombre, archivos: [] });
      }
      grupos.get(doc.tipo_documento_id)!.archivos.push(doc);
    }
    return [...grupos.values()];
  }
  dia(day: number) {
    return ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][day] ?? `día ${day}`;
  }

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    if (!this.idValido) {
      this.error = 'El enlace de seguimiento tiene un número de solicitud inválido.';
      return;
    }
    this.cargando = true;
    this.error = '';
    this.errorHistorial = '';
    this.errorConstancia = '';
    forkJoin({
      solicitud: this.service.obtener(this.id),
      observados: this.service.observados(this.id),
      historial: this.service.historial(this.id).pipe(
        catchError(() => {
          this.errorHistorial = 'No pudimos cargar el recorrido de tu solicitud.';
          return of([]);
        }),
      ),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ solicitud, observados, historial }) => {
        this.solicitud = solicitud;
        this.observados = observados;
        this.historial = historial;
        this.cargando = false;
        if (this.puedeVerConstancia) this.cargarDetalle();
      },
      error: ({ status }) => {
        this.error = status === 404
          ? 'No encontramos la solicitud.'
          : 'No pudimos consultar la solicitud. Intentá nuevamente.';
        this.cargando = false;
      },
    });
  }

  private cargarDetalle() {
    this.service.detalleAlumno(this.id).pipe(
      takeUntilDestroyed(this.destroyRef),
      catchError(() => { this.errorConstancia = 'No pudimos cargar la constancia y los archivos.'; return of(null); }),
    ).subscribe((detalle) => { this.detalle = detalle; });
  }

  descargarConstancia() {
    if (!this.solicitud) return;
    this.descargandoConstancia = true;
    this.errorConstancia = '';
    this.service.descargarConstancia(this.solicitud.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (blob) => { this.guardarBlob(blob, `constancia-${this.solicitud?.numero || this.solicitud?.id}.pdf`); this.descargandoConstancia = false; },
      error: () => { this.errorConstancia = 'No pudimos descargar la constancia.'; this.descargandoConstancia = false; },
    });
  }

  descargarComprobante() {
    if (!this.solicitud) return;
    this.descargandoComprobante = true;
    this.errorConstancia = '';
    this.service.descargarComprobante(this.solicitud.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (blob) => {
        this.guardarBlob(blob, `comprobante-${this.solicitud?.numero || this.solicitud?.id}.pdf`);
        this.descargandoComprobante = false;
      },
      error: () => {
        this.errorConstancia = 'No pudimos descargar el comprobante.';
        this.descargandoComprobante = false;
      },
    });
  }

  descargarArchivo(documentoId: number, nombre: string) {
    this.descargandoDocId = documentoId;
    this.errorConstancia = '';
    this.service.downloadUrlDocumento(documentoId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ url }) => { window.open(url, '_blank', 'noopener'); this.descargandoDocId = null; },
      error: () => { this.errorConstancia = `No pudimos descargar "${nombre}".`; this.descargandoDocId = null; },
    });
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
