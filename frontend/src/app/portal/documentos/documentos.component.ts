import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, Observable } from 'rxjs';
import { ArchivoCargado, SolicitudService } from '../solicitud.service';
import { validateDocument } from './document-validation';
import { comprimirImagen } from './imagen';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { ProgressStepperComponent, ProgressStep } from '../../shared/progress-stepper.component';

type RequisitoVista = { tipo_documento_id: number; nombre: string; tamano_maximo_bytes: number };
const MAX_ARCHIVOS_POR_REQUISITO = 3;

@Component({
  selector: 'app-documentos',
  standalone: true,
  imports: [PageHeaderComponent, ProgressStepperComponent],
  styles: [`
    .confirmacion { display: grid; justify-items: start; gap: 12px;
      border-top: 4px solid var(--navy); }
    .confirmacion h2, .confirmacion p { margin: 0; }
    .confirmacion button:disabled { opacity: 1; color: #34445c; background: #e2e8f0; }
    .solo-movil { display: none; }
    .solo-movil input { margin-top: 6px; }
    .archivo { border-top: 1px solid var(--line); padding-block: 12px; }
    .archivo p { margin: 0 0 8px; }
    .archivo button { margin-bottom: 8px; }
    @media (max-width: 680px) {
      .confirmacion button { width: 100%; }
      .solo-movil { display: block; margin-bottom: 8px; }
    }
  `],
  template: `
    <div class="stack">
       <app-page-header [title]="corrigiendo ? 'Corregí tus documentos' : 'Subí tus documentos'"
         description="Se aceptan PDF, JPG y PNG. Subí archivos legibles y en buen estado (sin recortes ni borrosidades)." />
       <app-progress-stepper [steps]="steps" (stepSelected)="navegarPaso($event)" />
       @if (!contextoCargado) {
         <p class="muted" role="status">Verificando el estado de tu solicitud…</p>
       }
       <div class="muted">
         <p class="muted">Desde el celular podés sacar la foto en el momento: la comprimimos automáticamente antes de subirla.</p>
        @if (corrigiendo) {
          <p class="muted">En corrección, solo necesitás subir una nueva versión de los documentos observados. Los aprobados no se vuelven a pedir.</p>
        }
       </div>
      @for (req of requisitos; track req.tipo_documento_id) {
        <section>
          <div style="display:flex;justify-content:space-between;gap:12px;align-items:start">
            <div>
              <h2>{{ req.nombre }}</h2>
              <p class="muted">Hasta 3 archivos · PDF, JPG o PNG · {{ req.tamano_maximo_bytes / 1048576 }} MB cada uno</p>
            </div>
            <span class="status">{{ archivosDe(req.tipo_documento_id).length ? 'Cargado' : 'Pendiente' }}</span>
          </div>
          @for (doc of archivosDe(req.tipo_documento_id); track doc.documento_id) {
            <div class="archivo">
              <p><strong>Archivo {{ doc.orden }}</strong> · versión {{ doc.version }} · {{ doc.estado }}</p>
              @for (motivo of motivosArchivo[doc.documento_id] ?? []; track $index) {
                <p class="error" role="alert">Observación: {{ motivo }}</p>
              }
              <label class="solo-movil" [for]="'doc-cam-' + req.tipo_documento_id + '-' + doc.orden">Tomar foto para reemplazar
                <input [id]="'doc-cam-' + req.tipo_documento_id + '-' + doc.orden" type="file" accept="image/*" capture="environment"
                       [disabled]="ocupado(req.tipo_documento_id)" (change)="subir(req.tipo_documento_id, doc.orden, $event)">
              </label>
              <label [for]="'doc-' + req.tipo_documento_id + '-' + doc.orden">Reemplazar archivo
                <input [id]="'doc-' + req.tipo_documento_id + '-' + doc.orden" type="file" accept=".pdf,.jpg,.jpeg,.png"
                       [disabled]="ocupado(req.tipo_documento_id)" (change)="subir(req.tipo_documento_id, doc.orden, $event)">
              </label>
              @if (!corrigiendo) {
                <button type="button" class="secondary" [disabled]="ocupado(req.tipo_documento_id)"
                        (click)="quitar(doc.documento_id)">Quitar archivo {{ doc.orden }}</button>
              }
            </div>
          }
          @if (archivosDe(req.tipo_documento_id).length < maxArchivos) {
            <label class="solo-movil" [for]="'doc-cam-' + req.tipo_documento_id">Tomar foto
              <input [id]="'doc-cam-' + req.tipo_documento_id" type="file" accept="image/*" capture="environment"
                     [disabled]="ocupado(req.tipo_documento_id)"
                     (change)="subir(req.tipo_documento_id, siguienteOrden(req.tipo_documento_id), $event)">
            </label>
            <label [for]="'doc-' + req.tipo_documento_id">{{ archivosDe(req.tipo_documento_id).length ? 'Agregar otro archivo' : 'Seleccionar archivo' }}
              <input [id]="'doc-' + req.tipo_documento_id" type="file" accept=".pdf,.jpg,.jpeg,.png"
                     [disabled]="ocupado(req.tipo_documento_id)"
                     (change)="subir(req.tipo_documento_id, siguienteOrden(req.tipo_documento_id), $event)">
            </label>
          }
          @if (estados[req.tipo_documento_id]) { <p role="status">{{ estados[req.tipo_documento_id] }}</p> }
          @if (errores[req.tipo_documento_id]) { <p class="error" role="alert">{{ errores[req.tipo_documento_id] }}</p> }
        </section>
      } @empty {
        <p class="card" role="status">
          {{ cargandoRequisitos ? 'Cargando requisitos…' : 'No hay requisitos disponibles.' }}
        </p>
      }
      <section class="confirmacion" aria-labelledby="confirmacion-titulo">
        <h2 id="confirmacion-titulo">{{ corrigiendo ? 'Reenviar documentación' : 'Confirmar preinscripción' }}</h2>
        <p class="muted">{{ corrigiendo ? 'Subí una nueva versión de cada documento observado y reenviá la solicitud. Las versiones anteriores se conservan en el historial.' : 'Cuando confirmes, la solicitud pasará a validación documental. Antes de enviarla, revisá que los archivos sean correctos.' }}</p>
        <p id="confirmacion-progreso" role="status">
          @if (cargandoRequisitos) {
            Cargando los requisitos para confirmar…
          } @else if (requisitos.length) {
            {{ documentosCargados }} de {{ requisitos.length }} documentos {{ corrigiendo ? 'observados con nueva versión' : 'obligatorios cargados' }}.
            @if (documentosCargados < requisitos.length) {
              {{ corrigiendo ? 'Subí las nuevas versiones pendientes para habilitar el botón.' : 'Cargá los archivos pendientes para habilitar el botón.' }}
            } @else {
              Ya podés {{ corrigiendo ? 'reenviar la documentación' : 'confirmar la preinscripción' }}.
            }
          } @else {
            No hay requisitos disponibles para esta solicitud.
          }
        </p>
        <button type="button" aria-describedby="confirmacion-progreso" (click)="confirmar()"
          [disabled]="!puedeConfirmar">
          {{ confirmado ? 'Preinscripción confirmada' : (confirmando ? 'Enviando…' : (corrigiendo ? 'Reenviar documentación' : 'Confirmar preinscripción')) }}
        </button>
        @if (errores[0]) { <p class="error" role="alert">{{ errores[0] }}</p> }
      </section>
      @if (mensaje) { <p class="success" role="status">{{ mensaje }}</p> }
       @if (!corrigiendo && !confirmado) {
         <button type="button" class="secondary" [disabled]="!puedeVolverDatos" (click)="volverDatos()">
          Volver a datos personales
        </button>
      }
    </div>
  `,
})
export class DocumentosComponent {
  private service = inject(SolicitudService);
  private router = inject(Router);
  requisitos: RequisitoVista[] = [];
  readonly maxArchivos = MAX_ARCHIVOS_POR_REQUISITO;
  archivos: ArchivoCargado[] = [];
  motivosArchivo: Partial<Record<number, string[]>> = {};
  observadosIds: number[] = [];
  estados: Record<number, string> = {};
  errores: Record<number, string> = {};
  mensaje = '';
  confirmando = false;
  confirmado = false;
  private route = inject(ActivatedRoute);
  solicitudId = Number(this.route.snapshot.paramMap.get('id') ?? localStorage.getItem('solicitudId'));
  cargandoRequisitos = true;
  corrigiendo = false;
  version = 1;
  motivos: Partial<Record<number, string[]>> = {};
  contextoCargado = false;
  solicitudEsBorrador = false;

  get steps(): ProgressStep[] {
    return [
      { label: 'Datos personales', state: 'completed', route: '/portal/datos',
        enabled: this.contextoCargado && this.solicitudEsBorrador && !this.corrigiendo && !this.confirmado },
      { label: 'Documentación', state: 'current', enabled: false },
      { label: 'Confirmación', state: 'locked', enabled: false },
    ];
  }

  navegarPaso(step: ProgressStep) {
    if (!step.enabled || !step.route) return;
    localStorage.setItem('solicitudId', String(this.solicitudId));
    void this.router.navigate([step.route]);
  }

  constructor() {
    if (!Number.isSafeInteger(this.solicitudId) || this.solicitudId <= 0) {
      this.errorCarga();
      return;
    }
    this.service.contextoCarga(this.solicitudId).subscribe({
       next: contexto => {
         this.contextoCargado = true;
         this.solicitudEsBorrador = contexto.estado === 'BORRADOR';
         if (contexto.estado !== 'BORRADOR' && contexto.estado !== 'PENDIENTE_ALUMNO') {
           this.cargandoRequisitos = false;
           void this.router.navigate(['/portal/seguimiento', this.solicitudId]);
          return;
        }
        this.version = contexto.version;
        this.corrigiendo = contexto.estado === 'PENDIENTE_ALUMNO';
        this.archivos = contexto.archivos ?? [];
        for (const obs of contexto.observaciones) {
          (this.motivos[obs.tipo_documento_id] ??= []).push(obs.motivo);
          (this.motivosArchivo[obs.documento_id] ??= []).push(obs.motivo);
          if (!this.observadosIds.includes(obs.documento_id)) this.observadosIds.push(obs.documento_id);
        }
        forkJoin({
          tipos: this.service.tiposDocumentos(),
          requisitos: this.service.requisitos(contexto.convocatoria_id, contexto.carrera_id, contexto.tipo_ingresante),
        }).subscribe({
          next: ({ tipos, requisitos }) => {
            const porId = new Map(tipos.map(item => [item.id, item]));
            const tiposRequeridos = this.corrigiendo
              ? Object.keys(this.motivos).map(Number)
              : [...new Set(requisitos.filter(req => req.obligatorio).map(req => req.tipo_documento_id))];
            if (!this.corrigiendo && contexto.discapacidad) {
              const cud = tipos.find(tipo => tipo.codigo === 'cud');
              if (!cud) {
                this.errorCarga();
                return;
              }
              if (!tiposRequeridos.includes(cud.id)) tiposRequeridos.push(cud.id);
            }
            this.requisitos = tiposRequeridos.map(id => ({
              tipo_documento_id: id,
              nombre: porId.get(id)?.nombre ?? 'Documento requerido',
              tamano_maximo_bytes: porId.get(id)?.tamano_maximo_bytes ?? 10485760,
            }));
            this.cargandoRequisitos = false;
          },
       error: () => this.errorCarga(),
        });
      },
      error: () => this.errorCarga(),
    });
  }

  private errorCarga() {
    this.cargandoRequisitos = false;
    this.contextoCargado = false;
    this.solicitudEsBorrador = false;
    this.errores[0] = 'No se pudo recuperar la documentación de tu solicitud.';
  }

  get puedeVolverDatos() {
    return this.contextoCargado && this.solicitudEsBorrador && !this.corrigiendo && !this.confirmado;
  }

  volverDatos() {
    if (!this.puedeVolverDatos) return;
    localStorage.setItem('solicitudId', String(this.solicitudId));
    void this.router.navigate(['/portal/datos']);
  }

  ocupado(tipoDocumentoId: number) {
    const estado = this.estados[tipoDocumentoId];
    return this.confirmando || this.confirmado || estado === 'Subiendo…' || estado === 'Optimizando…';
  }

  archivosDe(tipoDocumentoId: number) {
    return this.archivos.filter(a => a.tipo_documento_id === tipoDocumentoId).sort((a, b) => a.orden - b.orden);
  }

  siguienteOrden(tipoDocumentoId: number) {
    const usados = new Set(this.archivosDe(tipoDocumentoId).map(a => a.orden));
    for (let orden = 1; orden <= MAX_ARCHIVOS_POR_REQUISITO; orden++) {
      if (!usados.has(orden)) return orden;
    }
    return MAX_ARCHIVOS_POR_REQUISITO + 1;
  }

  get documentosCargados() {
    if (this.corrigiendo) {
      return this.requisitos.filter(req => this.observadosIds
        .filter(id => this.archivos.some(a => a.documento_id === id && a.tipo_documento_id === req.tipo_documento_id))
        .every(id => this.archivos.some(a => a.documento_id === id && a.estado === 'RECIBIDO'))).length;
    }
    return this.requisitos.filter(req => this.archivosDe(req.tipo_documento_id).length > 0).length;
  }

  async subir(tipoDocumentoId: number, orden: number, event: Event) {
    const entrada = event.target as HTMLInputElement;
    const original = entrada.files?.[0];
    if (!original) return;
    this.errores[tipoDocumentoId] = '';
    this.estados[tipoDocumentoId] = 'Optimizando…';
    let archivo: File = original;
    try {
      archivo = await comprimirImagen(original);
    } finally {
      if (this.estados[tipoDocumentoId] === 'Optimizando…') this.estados[tipoDocumentoId] = '';
    }
    const limite = this.requisitos.find(req => req.tipo_documento_id === tipoDocumentoId)?.tamano_maximo_bytes;
    const validation = validateDocument(archivo, limite);
    if (!validation.valid) {
      this.errores[tipoDocumentoId] = validation.error;
      entrada.value = '';
      return;
    }
    this.estados[tipoDocumentoId] = 'Subiendo…';
    this.service.subirDocumento(this.solicitudId, tipoDocumentoId, archivo, orden).subscribe({
      next: ({ documento_id }) => {
        const anterior = this.archivos.find(a => a.documento_id === documento_id);
        if (anterior) {
          anterior.version++;
          anterior.estado = 'RECIBIDO';
          anterior.mime = archivo.type;
        } else {
          this.archivos = [...this.archivos, { documento_id, tipo_documento_id: tipoDocumentoId,
            orden, version: 1, estado: 'RECIBIDO', nombre: this.requisitos.find(req => req.tipo_documento_id === tipoDocumentoId)?.nombre ?? '',
            mime: archivo.type }];
        }
        this.estados[tipoDocumentoId] = 'Cargado';
        this.mensaje = this.corrigiendo ? 'Nueva versión cargada correctamente.' : 'Documento cargado correctamente.';
        entrada.value = '';
      },
      error: ({ status, error }) => {
        this.estados[tipoDocumentoId] = 'Error';
        this.errores[tipoDocumentoId] = status === 413
          ? 'El archivo supera el tamaño permitido.'
          : typeof error?.detail === 'string'
            ? error.detail
            : 'No se pudo subir el archivo. Intentá nuevamente.';
        entrada.value = '';
      },
    });
  }

  quitar(documentoId: number) {
    const archivo = this.archivos.find(a => a.documento_id === documentoId);
    if (!archivo || this.ocupado(archivo.tipo_documento_id)) return;
    this.estados[archivo.tipo_documento_id] = 'Subiendo…';
    this.service.quitarDocumento(documentoId).subscribe({
      next: () => {
        this.archivos = this.archivos.filter(a => a.documento_id !== documentoId);
        this.estados[archivo.tipo_documento_id] = '';
        this.mensaje = 'Archivo quitado.';
      },
      error: ({ error }) => {
        this.estados[archivo.tipo_documento_id] = '';
        this.errores[archivo.tipo_documento_id] =
          typeof error?.detail === 'string' ? error.detail : 'No se pudo quitar el archivo.';
      },
    });
  }

  get puedeConfirmar() {
    return this.solicitudId > 0 && !this.cargandoRequisitos && this.requisitos.length > 0
      && this.documentosCargados === this.requisitos.length && !this.confirmando && !this.confirmado;
  }

  confirmar() {
    if (!this.puedeConfirmar) return;
    this.confirmando = true;
    delete this.errores[0];
    const enviar: Observable<unknown> = this.corrigiendo
      ? this.service.reenviar(this.solicitudId, this.version)
      : this.service.confirmar(this.solicitudId, this.version);
    enviar.subscribe({
      next: () => {
        this.confirmando = false;
        this.confirmado = true;

        this.router.navigate(['/portal/seguimiento', this.solicitudId]);
      },
      error: ({ error }) => {
        this.confirmando = false;
        this.errores[0] = typeof error?.detail === 'string' ? error.detail : 'No se pudo enviar la documentación. Intentá nuevamente.';
      },
    });
  }
}
