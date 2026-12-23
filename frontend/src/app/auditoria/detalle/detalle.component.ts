import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AuditoriaService, DecisionAuditoria, DocumentoAuditoria, SolicitudAuditoria, documentosPendientes,
} from '../auditoria.service';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

type DecisionLocal = { resultado: 'APROBADO' | 'OBSERVADO' | 'RECHAZADO'; motivo?: string };
type VistaPrevia = { id: number; url: string; pdf: SafeResourceUrl | null };

@Component({
  selector: 'app-auditoria-detalle',
  standalone: true,
  imports: [RouterLink, FeedbackStateComponent, PageHeaderComponent, StatusBadgeComponent],
  styles: [`
    .volver { display: inline-flex; align-items: center; min-height: 44px; margin-bottom: 4px; }
    .vista { display: grid; min-width: 0; gap: 10px; margin-block: 12px; }
    .vista iframe { display: block; width: 100%; height: min(70vh, 720px); border: 1px solid var(--line); }
    .vista img { display: block; max-width: 100%; max-height: 70vh; object-fit: contain; }
    .decision { display: grid; justify-items: start; gap: 10px; margin-block: 12px 24px; padding-top: 12px; border-top: 1px solid var(--line); }
    .decision h3, .decision p, .decision label { margin: 0; }
    .decision label { width: 100%; }
    ul.documentos { list-style: none; padding: 0; display: grid; gap: 14px; }
    ul.documentos > li {
      min-width: 0; border: 1px solid var(--line); border-radius: 10px; padding: 14px;
      overflow-wrap: anywhere;
    }
  `],
  template: `
    <div class="admin-page">
    <a class="volver" routerLink="/admin/auditoria/pendientes">← Volver a pendientes</a>
    <app-page-header title="Auditoría documental"
      description="Revisá los archivos y registrá una decisión para cada documento pendiente." />
    @if (cargando()) {
      <app-feedback-state kind="loading" message="Cargando la solicitud…" />
    } @else if (error()) {
      <app-feedback-state kind="error" [message]="error()" (retry)="cargar()" />
    } @else if (fila(); as solicitud) {
      <section class="admin-panel">
      <p>
        <strong>{{ solicitud.numero || ('Borrador ' + solicitud.id) }}</strong> · DNI {{ solicitud.dni }} ·
         {{ solicitud.carrera }} · <app-status-badge [label]="solicitud.estado"
           [variant]="solicitud.estado === 'RECHAZADA' ? 'danger' : 'info'" />
       </p>
       @if (solicitud.bloque) {
         <h2>Bloque seleccionado: {{ solicitud.bloque }}</h2>
         <ul>
           @for (horario of solicitud.horarios ?? []; track horario.materia + horario.dia_semana) {
             <li>{{ horario.materia }} · día {{ horario.dia_semana }}
               {{ horario.hora_inicio }}–{{ horario.hora_fin }}</li>
           }
         </ul>
       }
      <h2>Documentos presentados</h2>
      @if (documentos(); as docs) {
        @if (pendientes().length) {
          <ul class="documentos">
            @for (doc of pendientes(); track doc.documento_id) {
              <li>
                 <p>{{ doc.tipo_nombre || ('Documento ' + doc.documento_id) }} · Archivo {{ doc.orden || 1 }}
                   · v{{ doc.version }} ({{ doc.estado }})</p>
                @for (motivo of doc.observaciones; track motivo) { <p><em>{{ motivo }}</em></p> }
                <button type="button" (click)="previsualizar(doc)" [disabled]="cargandoArchivo() > 0"
                  [attr.aria-expanded]="vista()?.id === doc.documento_id">
                  {{ cargandoArchivo() === doc.documento_id ? 'Abriendo…' : 'Ver archivo' }}
                </button>
                @if (erroresArchivo()[doc.documento_id]; as mensaje) {
                  <p role="alert">{{ mensaje }}</p>
                }
                @if (vista(); as archivo) {
                  @if (archivo.id === doc.documento_id) {
                    <div class="vista admin-panel admin-panel--quiet">
                      <button type="button" (click)="cerrarVista()">Cerrar vista previa</button>
                      @if (archivo.pdf; as pdf) {
                        <iframe [src]="pdf" [title]="'Vista previa del documento ' + doc.documento_id"></iframe>
                      } @else {
                        <img [src]="archivo.url" [alt]="'Vista previa del documento ' + doc.documento_id">
                      }
                    </div>
                  }
                }
                <div class="decision admin-panel admin-panel--quiet">
                  <h3>Decisión de auditoría</h3>
                  @if (selecciones()[doc.documento_id]; as decision) {
                    <p role="status">Decisión seleccionada: {{ decision.resultado }}</p>
                  }
                  <button type="button" (click)="aprobar(doc)">Aprobar</button>
                  <label>Motivo de observación o rechazo
                    <textarea rows="2" [value]="motivos()[doc.documento_id] || ''"
                      (input)="setMotivo(doc, $any($event.target).value)"></textarea>
                  </label>
                  <button type="button" (click)="observar(doc)"
                    [disabled]="!(motivos()[doc.documento_id] || '').trim()">
                    Observar documento
                  </button>
                  <button type="button" (click)="observar(doc, 'RECHAZADO')"
                    [disabled]="!(motivos()[doc.documento_id] || '').trim()">
                    Rechazar documento
                  </button>
                </div>
              </li>
            }
          </ul>
          @if (tieneRechazos()) {
            <p role="status">Al registrar el rechazo, la solicitud quedará rechazada.</p>
          }
        } @else if (docs.length) {
          <p>No quedan documentos pendientes de revisar en esta reauditoría.</p>
        } @else {
          <p>La solicitud no tiene documentos presentados.</p>
        }
      }
      @if (errorRegistro()) { <p role="alert">{{ errorRegistro() }}</p> }
      <button type="button" [disabled]="registrando() || !puedeRegistrar()" (click)="registrar()">
        {{ registrando() ? 'Registrando…' : 'Registrar auditoría' }}
      </button>
      </section>
    }
    </div>
  `,
})
export class DetalleComponent implements OnInit {
  private auditoria = inject(AuditoriaService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private sanitizer = inject(DomSanitizer);
  private destroyRef = inject(DestroyRef);

  readonly fila = signal<SolicitudAuditoria | null>(null);
  readonly documentos = signal<DocumentoAuditoria[] | null>(null);
  readonly selecciones = signal<Record<number, DecisionLocal>>({});
  readonly motivos = signal<Record<number, string>>({});
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly errorRegistro = signal('');
  readonly registrando = signal(false);
  readonly cargandoArchivo = signal(0);
  readonly erroresArchivo = signal<Record<number, string>>({});
  readonly vista = signal<VistaPrevia | null>(null);

  readonly pendientes = computed(() => {
    const solicitud = this.fila();
    return solicitud ? documentosPendientes(solicitud.estado, this.documentos() ?? []) : [];
  });

  readonly puedeRegistrar = computed(() => {
    const docs = this.pendientes();
    const selecciones = this.selecciones();
    return docs.length > 0 && docs.every(doc => !!selecciones[doc.documento_id]);
  });

  readonly tieneRechazos = computed(() =>
    Object.values(this.selecciones()).some(decision => decision.resultado === 'RECHAZADO'));

  constructor() {
    this.destroyRef.onDestroy(() => this.cerrarVista());
  }

  ngOnInit() { this.cargar(); }

  cargar() {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.cargando.set(true);
    this.error.set('');
    if (!id) {
      this.error.set('La solicitud indicada no es válida.');
      this.cargando.set(false);
      return;
    }
    this.auditoria.solicitudes().subscribe({
      next: filas => {
        const solicitud = filas.find(f => f.id === id) ?? null;
        this.fila.set(solicitud);
        this.cargando.set(false);
        if (!solicitud) {
          this.error.set('No se encontró la solicitud o ya no está pendiente de auditoría.');
          return;
        }
        this.cargarDocumentos(id);
      },
      error: () => {
        this.error.set('No se pudo cargar la solicitud.');
        this.cargando.set(false);
      },
    });
  }

  private cargarDocumentos(id: number) {
    this.auditoria.documentos(id).subscribe({
      next: docs => this.documentos.set(docs),
      error: () => this.error.set('No se pudieron cargar los documentos de la solicitud.'),
    });
  }

  cerrarVista() {
    const actual = this.vista();
    if (actual) URL.revokeObjectURL(actual.url);
    this.vista.set(null);
  }

  previsualizar(doc: DocumentoAuditoria) {
    const id = doc.documento_id;
    this.cerrarVista();
    this.cargandoArchivo.set(id);
    this.erroresArchivo.update(errores => {
      const copia = { ...errores };
      delete copia[id];
      return copia;
    });
    this.auditoria.archivo(id).subscribe({
      next: archivo => {
        this.cargandoArchivo.set(0);
        if (!['application/pdf', 'image/jpeg', 'image/png'].includes(archivo.type)) {
          this.erroresArchivo.update(errores => ({ ...errores, [id]: 'Este formato no admite vista previa.' }));
          return;
        }
        const url = URL.createObjectURL(archivo);
        this.vista.set({ id, url, pdf: archivo.type === 'application/pdf'
          ? this.sanitizer.bypassSecurityTrustResourceUrl(url)
          : null });
      },
      error: ({ status }) => {
        this.cargandoArchivo.set(0);
        this.erroresArchivo.update(errores => ({
          ...errores,
          [id]: status === 404
            ? 'El archivo validado no está disponible.'
            : 'No se pudo abrir el archivo. Intentá nuevamente.',
        }));
      },
    });
  }

  aprobar(doc: DocumentoAuditoria) {
    this.selecciones.update(selecciones => ({
      ...selecciones,
      [doc.documento_id]: { resultado: 'APROBADO' },
    }));
  }

  setMotivo(doc: DocumentoAuditoria, motivo: string) {
    this.motivos.update(motivos => ({ ...motivos, [doc.documento_id]: motivo }));
  }

  observar(doc: DocumentoAuditoria, resultado: 'OBSERVADO' | 'RECHAZADO' = 'OBSERVADO') {
    const motivo = (this.motivos()[doc.documento_id] ?? '').trim();
    if (!motivo) return;
    this.selecciones.update(selecciones => ({
      ...selecciones,
      [doc.documento_id]: { resultado, motivo },
    }));
  }

  registrar() {
    const solicitud = this.fila();
    if (!solicitud || this.registrando() || !this.puedeRegistrar()) return;
    this.registrando.set(true);
    this.errorRegistro.set('');
    const selecciones = this.selecciones();
    const decisiones: DecisionAuditoria[] = this.pendientes().map(doc => ({
      documento_id: doc.documento_id,
      version: doc.version,
      ...selecciones[doc.documento_id],
    }));
    this.auditoria.registrar(solicitud.id, decisiones).subscribe({
      next: () => {
        this.registrando.set(false);
        this.router.navigate(['/admin/auditoria/pendientes']);
      },
      error: ({ error }) => {
        this.registrando.set(false);
        this.errorRegistro.set(typeof error?.detail === 'string'
          ? error.detail : 'No se pudo registrar la auditoría.');
      },
    });
  }
}
