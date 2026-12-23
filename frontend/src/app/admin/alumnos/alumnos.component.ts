import { DatePipe } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Component, DestroyRef, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { AuditoriaService, DocumentoAuditoria } from '../../auditoria/auditoria.service';
import { EMPTY, Subscription, catchError, switchMap, takeWhile, timer } from 'rxjs';
import { IconActionButtonComponent } from '../../shared/icon-action-button.component';
import {
  AdminAlumnosService,
  AlumnoFicha,
  AlumnoInput,
  AlumnoPage,
  AlumnoSolicitud,
  EstadoPurga,
  EventoNotificacion,
} from './admin-alumnos.service';
import { AlumnoFormComponent } from './alumno-form.component';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { ResponsiveTableComponent } from '../../shared/responsive-table.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

type VistaPreviaDocumento = {
  id: number;
  url: string;
  pdf: SafeResourceUrl | null;
};


@Component({
  selector: 'app-admin-alumnos',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, AlumnoFormComponent, IconActionButtonComponent,
    FeedbackStateComponent, PageHeaderComponent, ResponsiveTableComponent, StatusBadgeComponent],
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
    .documentos-solicitud {
      display: grid; gap: 10px; margin-top: 10px; padding: 12px;
      border: 1px solid var(--line); border-radius: 8px; background: #fff;
    }
    .documentos-subidos { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
    .documentos-subidos li {
      display: flex; align-items: flex-start; justify-content: space-between;
      flex-wrap: wrap; gap: 8px; padding-block: 8px; border-bottom: 1px solid var(--line);
    }
    .vista-documento { display: grid; gap: 8px; }
    .vista-documento iframe {
      display: block; width: 100%; height: min(70vh, 720px);
      border: 1px solid var(--line);
    }
    .vista-documento img {
      display: block; max-width: 100%; max-height: 70vh; object-fit: contain;
    }
    .datos { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px 18px; }
    .datos dt { font-size: .78rem; font-weight: 750; color: var(--muted); }
    .datos dd { margin: 2px 0 0; overflow-wrap: anywhere; }
    .paginacion { justify-content: center; }
    .aviso-error { color: #8a0f19; font-weight: 650; }
    .aviso-ok { color: #14532d; font-weight: 650; }
    .purga-dialogo {
      width: min(calc(100% - 32px), 540px); max-height: calc(100dvh - 32px); overflow: auto;
      margin: auto;
      padding: clamp(20px, 4vw, 32px); border: 1px solid var(--line);
      border-top: 8px solid var(--red); border-radius: var(--radius);
      background: var(--surface); box-shadow: 0 24px 70px rgba(15, 23, 42, .28);
    }
    .purga-dialogo::backdrop { background: rgba(20, 34, 56, .72); }
    .purga-dialogo h2 { margin-top: 0; color: var(--navy); }
    .purga-advertencia {
      margin: 14px 0; padding: 12px 14px; border-left: 4px solid var(--red);
      background: #fff0ee; color: #7f1d1d; font-weight: 650;
    }
    .purga-acciones { display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
    .purga-estado { padding: 12px 14px; border-left: 4px solid var(--gold); background: #f8fafc; }
    .purga-estado[data-state="COMPLETADA"] { border-left-color: var(--success); }
    .purga-estado[data-state="REINTENTABLE"] { border-left-color: var(--red); }
    @media (max-width: 760px) {
      .filtros { grid-template-columns: 1fr; }
      .tabla, .tabla tbody, .tabla tr, .tabla td { display: block; width: 100%; }
      .tabla thead { display: none; }
      .tabla tr { padding: 10px 0; border-bottom: 1px solid var(--line); }
      .tabla td { border: 0; padding: 4px 0; }
    }
  `],
  template: `
    <section class="stack admin-page" aria-labelledby="alumnos-title">
       <app-page-header title="Alumnos" headingId="alumnos-title"
         description="Padrón general de alumnos, inscripciones y comunicaciones.">
         @if (esAdmin()) {
           <app-icon-action-button icon="person-add" label="Nuevo alumno" variant="primary"
                                   (click)="nuevo()" page-header-actions />
         }
       </app-page-header>

      <form class="filtros admin-panel" [formGroup]="filtros" role="search" (ngSubmit)="buscar()">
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
        <app-icon-action-button icon="search" label="Buscar" type="submit"
                                [disabled]="cargando()" [busy]="cargando()" />
      </form>

      @if (mostrarFormulario()) {
        <app-alumno-form
          [alumno]="alumnoEditando()"
          (guardar)="guardarAlumno($event)"
          (cancelar)="cancelarFormulario()" />
      }

       @if (error()) { <app-feedback-state kind="error" [message]="error()" (retry)="buscar()" /> }
       @if (mensaje()) { <p class="aviso-ok" role="status">{{ mensaje() }}</p> }
       @if (cargando()) { <app-feedback-state kind="loading" message="Cargando padrón…" /> }

      @if (!cargando() && pagina(); as datos) {
        @if (datos.items.length === 0) {
           <app-feedback-state kind="empty" message="No hay alumnos para mostrar." />
         } @else {
           <app-responsive-table><div class="admin-table-wrap">
            <table class="tabla admin-table admin-table--stacked">
              <thead>
                <tr><th>Alumno</th><th>DNI</th><th>Correo</th><th>Estado</th><th>Acciones</th></tr>
              </thead>
              <tbody>
                @for (ficha of datos.items; track ficha.id) {
                  <tr>
                    <td><strong>{{ ficha.apellido }}, {{ ficha.nombres }}</strong></td>
                    <td>{{ ficha.dni }}</td>
                    <td>{{ ficha.email }}</td>
                     <td><app-status-badge [label]="ficha.activo ? 'Activo' : 'Inactivo'"
                       [variant]="ficha.activo ? 'success' : 'neutral'" /></td>
                    <td>
                      <div class="acciones">
                        <app-icon-action-button
                          [icon]="detalleAbierto() === ficha.id ? 'eye-off' : 'eye'"
                          [label]="(detalleAbierto() === ficha.id ? 'Ocultar detalle de ' : 'Ver detalle de ') + ficha.apellido + ', ' + ficha.nombres"
                          [expanded]="detalleAbierto() === ficha.id"
                          (click)="alternarDetalle(ficha.id)" />
                        @if (esAdmin()) {
                          <app-icon-action-button icon="edit"
                            [label]="'Editar ' + ficha.apellido + ', ' + ficha.nombres"
                            (click)="editar(ficha)" />
                          <app-icon-action-button
                            [icon]="ficha.activo ? 'person-minus' : 'person-check'"
                            [label]="(ficha.activo ? 'Desactivar ' : 'Reactivar ') + ficha.apellido + ', ' + ficha.nombres"
                            [disabled]="cambiando() === ficha.id"
                            [busy]="cambiando() === ficha.id"
                            (click)="cambiarEstado(ficha)" />
                        }
                        @if (esSuperadmin()) {
                          <app-icon-action-button icon="trash" variant="danger"
                            [label]="'Eliminar definitivamente a ' + ficha.apellido + ', ' + ficha.nombres"
                            data-purge (click)="abrirPurga(ficha, $event.currentTarget)" />
                         }
                       </div>
                    </td>
                  </tr>
                  @if (detalleAbierto() === ficha.id) {
                    <tr>
                                     <td colspan="5">
                        <div class="detalle stack admin-panel admin-panel--quiet">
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
                            <table class="tabla admin-table admin-table--stacked">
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
                                        <app-icon-action-button icon="mail-forward"
                                          [label]="'Reenviar notificación de solicitud ' + (sol.numero || sol.id)"
                                          [disabled]="reenviando() === sol.id"
                                          [busy]="reenviando() === sol.id"
                                          (click)="reenviar(sol, evento.value)" />
                                        <app-icon-action-button icon="file-down"
                                          [label]="'Descargar constancia de solicitud ' + (sol.numero || sol.id)"
                                          [disabled]="descargando() === sol.id"
                                          [busy]="descargando() === sol.id"
                                          (click)="constancia(sol)" />
                                        <app-icon-action-button
                                          [icon]="solicitudDocumentosAbierta() === sol.id ? 'eye-off' : 'eye'"
                                          [label]="(solicitudDocumentosAbierta() === sol.id ? 'Ocultar archivos de solicitud ' : 'Ver archivos de solicitud ') + (sol.numero || sol.id)"
                                          [expanded]="solicitudDocumentosAbierta() === sol.id"
                                          [busy]="cargandoDocumentos()[sol.id] === true"
                                           (click)="alternarDocumentos(sol.id)" />
                                       </div>
                                    </td>
                                  </tr>
                                  @if (solicitudDocumentosAbierta() === sol.id) {
                                    <tr>
                                      <td colspan="4">
                                        <section class="documentos-solicitud stack" role="region"
                                          [attr.aria-label]="'Archivos de solicitud ' + (sol.numero || sol.id)">
                                          <h4>Archivos subidos</h4>
                                          @if (cargandoDocumentos()[sol.id]) {
                                            <p role="status">Cargando archivos…</p>
                                          } @else if (erroresCargaDocumentos()[sol.id]; as errorDocumentos) {
                                            <p role="alert">{{ errorDocumentos }}</p>
                                            <app-icon-action-button icon="retry"
                                              [label]="'Reintentar carga de archivos de solicitud ' + (sol.numero || sol.id)"
                                              (click)="reintentarCargaDocumentos(sol.id)" />
                                          } @else if (documentosPorSolicitud()[sol.id]; as archivos) {
                                            @if (archivos.length === 0) {
                                              <p class="muted">No hay archivos subidos para esta solicitud.</p>
                                            } @else {
                                              <ul class="documentos-subidos">
                                                @for (doc of archivos; track doc.documento_id) {
                                                  <li>
                                                    <div>
                                                      <strong>{{ doc.tipo_nombre || 'Documento' }}</strong>
                                                      · Archivo {{ doc.orden || 1 }} · v{{ doc.version }} · {{ doc.estado }}
                                                    </div>
                                                    <div class="acciones">
                                                      <app-icon-action-button icon="eye"
                                                        [label]="'Ver archivo ' + (doc.tipo_nombre || 'documento') + ' de solicitud ' + (sol.numero || sol.id) + ', archivo ' + (doc.orden || 1)"
                                                        [disabled]="cargandoArchivo() === doc.documento_id"
                                                        [busy]="cargandoArchivo() === doc.documento_id"
                                                        (click)="previsualizarDocumento(doc)" />
                                                    </div>
                                                    @if (erroresArchivo()[doc.documento_id]; as errorArchivo) {
                                                      <p role="alert">{{ errorArchivo }}</p>
                                                    }
                                                    @if (vistaPrevia(); as vista) {
                                                      @if (vista.id === doc.documento_id) {
                                                        <div class="vista-documento">
                                                          <app-icon-action-button icon="close"
                                                            [label]="'Cerrar vista previa del archivo ' + (doc.tipo_nombre || 'documento') + ' de solicitud ' + (sol.numero || sol.id) + ', archivo ' + (doc.orden || 1)"
                                                            (click)="cerrarVistaPrevia()" />
                                                          @if (vista.pdf; as pdf) {
                                                            <iframe [src]="pdf"
                                                              [title]="'Vista previa del documento ' + doc.documento_id"></iframe>
                                                          } @else {
                                                            <img [src]="vista.url"
                                                              [alt]="'Vista previa del documento ' + doc.documento_id">
                                                          }
                                                        </div>
                                                      }
                                                    }
                                                  </li>
                                                }
                                              </ul>
                                            }
                                          }
                                        </section>
                                      </td>
                                    </tr>
                                  }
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
                                   {{ estadoNotificacion(n.estado) }} · {{ n.created_at | date: 'short' }}</li>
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
           </div></app-responsive-table>
        }
        <nav class="paginacion" aria-label="Paginación del padrón">
          <app-icon-action-button icon="chevron-left" label="Página anterior"
                                  [disabled]="datos.page <= 1" (click)="irPagina(datos.page - 1)" />
          <span>Página {{ datos.page }} de {{ datos.pages || 1 }}</span>
          <app-icon-action-button icon="chevron-right" label="Página siguiente"
                                  [disabled]="datos.page >= datos.pages"
                                  (click)="irPagina(datos.page + 1)" />
        </nav>
      }

      @if (purgaAlumno(); as alumno) {
        <dialog #purgaDialog class="purga-dialogo stack" role="dialog"
                aria-modal="true" aria-labelledby="purga-titulo"
                aria-describedby="purga-aviso" (cancel)="cancelarDialogo($event)">
            <header>
              <h2 id="purga-titulo">Eliminar definitivamente</h2>
              @if (purgaEstado() !== 'COMPLETADA') {
                <p>{{ alumno.apellido }}, {{ alumno.nombres }}</p>
              }
            </header>
            <p id="purga-aviso" class="purga-advertencia">
              Esta acción es permanente y no se puede deshacer. Se eliminarán el alumno,
              sus solicitudes y todos sus documentos.
            </p>

            @if (purgaConsultando()) {
              <p role="status">Comprobando si ya existe una purga para este alumno…</p>
            } @else if (!purgaOperacionId()) {
              @if (purgaAviso()) {
                <p role="alert">{{ purgaAviso() }}</p>
                <div class="purga-acciones">
                  <app-icon-action-button icon="retry" label="Volver a consultar purga"
                    data-purge-check (click)="consultarPurgaActiva()" />
                  <app-icon-action-button icon="close" label="Cerrar diálogo de purga"
                    (click)="cerrarPurga()" />
                </div>
              } @else {
                <label>
                  Escribí el DNI completo para confirmar
                  <input
                    type="text"
                    aria-label="Confirmación del DNI"
                    data-purge-dni
                    autofocus
                    autocomplete="off"
                    autocapitalize="off"
                    [value]="dniConfirmacion()"
                    (input)="dniConfirmacion.set($any($event.target).value)">
                </label>
                <div class="purga-acciones">
                  <app-icon-action-button icon="close" label="Cancelar purga"
                    [disabled]="purgaSolicitando()" (click)="cerrarPurga()" />
                  <app-icon-action-button icon="trash" variant="danger"
                    label="Confirmar eliminación definitiva" data-purge-confirm
                    [disabled]="!puedeConfirmarPurga() || purgaSolicitando()"
                    [busy]="purgaSolicitando()" (click)="confirmarPurga()" />
                </div>
              }
            } @else {
              @if (purgaEstado(); as estado) {
                <p class="purga-estado" role="status" aria-live="polite"
                   [attr.data-state]="estado">{{ mensajeEstadoPurga(estado) }}</p>
              }
              @if (purgaAviso()) { <p role="alert">{{ purgaAviso() }}</p> }
              <div class="purga-acciones">
                @if (purgaEstado() === 'REINTENTABLE' && esSuperadmin()) {
                  <app-icon-action-button icon="retry" label="Reintentar purga"
                    data-purge-retry [disabled]="reintentandoPurga()"
                    [busy]="reintentandoPurga()" (click)="reintentarPurga()" />
                }
                @if (purgaEstado() === 'COMPLETADA' || purgaEstado() === 'REINTENTABLE') {
                  <app-icon-action-button icon="close" label="Cerrar purga"
                    (click)="cerrarPurga()" />
                }
              </div>
            }
        </dialog>
      }
    </section>
  `,
})
export class AdminAlumnosComponent implements OnInit {
  private fb = inject(FormBuilder);
  private service = inject(AdminAlumnosService);
  private auditoria = inject(AuditoriaService);
  private auth = inject(AuthService);
  private sanitizer = inject(DomSanitizer);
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
  readonly solicitudDocumentosAbierta = signal<number | null>(null);
  readonly documentosPorSolicitud = signal<Record<number, DocumentoAuditoria[]>>({});
  readonly cargandoDocumentos = signal<Record<number, boolean>>({});
  readonly erroresCargaDocumentos = signal<Record<number, string>>({});
  readonly cargandoArchivo = signal<number | null>(null);
  readonly erroresArchivo = signal<Record<number, string>>({});
  readonly vistaPrevia = signal<VistaPreviaDocumento | null>(null);
  readonly guardando = signal(false);
  readonly cambiando = signal<number | null>(null);
  readonly reenviando = signal<number | null>(null);
  readonly descargando = signal<number | null>(null);
  readonly purgaAlumno = signal<AlumnoFicha | null>(null);
  readonly dniConfirmacion = signal('');
  readonly purgaOperacionId = signal<string | null>(null);
  readonly purgaEstado = signal<EstadoPurga | null>(null);
  readonly purgaSolicitando = signal(false);
  readonly purgaConsultando = signal(false);
  readonly reintentandoPurga = signal(false);
  readonly purgaAviso = signal('');
  private purgaPolling?: Subscription;
  private elementoQueAbrioPurga: HTMLElement | null = null;
  private purgaDialogNativo?: HTMLDialogElement;

  estadoNotificacion(estado: string): string {
    switch (estado) {
      case 'PENDIENTE': return 'Pendiente de envío';
      case 'FALLIDA': return 'Fallida';
      case 'ENVIADA': return 'Enviada';
      default: return estado;
    }
  }

  constructor() {
    this.destroyRef.onDestroy(() => this.cerrarVistaPrevia());
  }

  @ViewChild('purgaDialog')
  set dialogoPurga(elemento: ElementRef<HTMLDialogElement> | undefined) {
    const dialogo = elemento?.nativeElement;
    if (!dialogo) return;
    this.purgaDialogNativo = dialogo;
    if (!dialogo.open) dialogo.showModal();
  }

  ngOnInit() {
    this.cargar(1);
  }

  esAdmin() { return this.auth.hasRole('admin'); }
  esSuperadmin() { return this.auth.role() === 'superadmin'; }

  abrirPurga(alumno: AlumnoFicha, activador?: EventTarget | null) {
    if (!this.esSuperadmin()) return;
    const activadorElemento = activador instanceof HTMLElement ? activador : null;
    this.elementoQueAbrioPurga = activadorElemento instanceof HTMLButtonElement
      ? activadorElemento
      : activadorElemento?.querySelector<HTMLButtonElement>('button')
        ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    this.purgaAlumno.set(alumno);
    this.dniConfirmacion.set('');
    this.purgaOperacionId.set(null);
    this.purgaEstado.set(null);
    this.purgaAviso.set('');
    this.consultarPurgaActiva();
  }

  consultarPurgaActiva() {
    const alumno = this.purgaAlumno();
    if (!this.esSuperadmin() || !alumno || this.purgaConsultando()) return;
    this.purgaConsultando.set(true);
    this.purgaAviso.set('');
    this.service.estadoPurgaActiva(alumno.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: operacion => {
          this.purgaConsultando.set(false);
          this.purgaOperacionId.set(operacion.operacion_id);
          this.aplicarEstadoPurga(operacion.estado);
          if (operacion.estado === 'PENDIENTE' || operacion.estado === 'PROCESANDO') {
            this.seguirPurga(operacion.operacion_id);
          }
        },
        error: err => {
          this.purgaConsultando.set(false);
          if (err?.status === 404) return;
          this.purgaAviso.set(
            'No pudimos comprobar si ya existe una purga. Consultá de nuevo antes de confirmar.',
          );
        },
      });
  }

  puedeConfirmarPurga(): boolean {
    const alumno = this.purgaAlumno();
    const ingresado = this.normalizarDni(this.dniConfirmacion());
    return !!alumno && !!ingresado && ingresado === this.normalizarDni(alumno.dni);
  }

  confirmarPurga() {
    const alumno = this.purgaAlumno();
    if (!this.esSuperadmin() || !alumno || !this.puedeConfirmarPurga()
      || this.purgaSolicitando()) return;
    this.purgaSolicitando.set(true);
    this.purgaAviso.set('');
    this.error.set('');
    this.service.solicitarPurga(alumno.id, this.dniConfirmacion())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: operacion => {
          this.purgaSolicitando.set(false);
          this.purgaOperacionId.set(operacion.operacion_id);
          this.aplicarEstadoPurga(operacion.estado);
          if (operacion.estado === 'PENDIENTE' || operacion.estado === 'PROCESANDO') {
            this.seguirPurga(operacion.operacion_id);
          }
        },
        error: () => {
          this.purgaSolicitando.set(false);
          this.purgaAviso.set('No pudimos iniciar la purga. Actualizá el padrón e intentá nuevamente.');
        },
      });
  }

  reintentarPurga() {
    const operacionId = this.purgaOperacionId();
    if (!this.esSuperadmin() || !operacionId || this.reintentandoPurga()) return;
    this.reintentandoPurga.set(true);
    this.purgaAviso.set('');
    this.service.reintentarPurga(operacionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: operacion => {
          this.reintentandoPurga.set(false);
          this.aplicarEstadoPurga(operacion.estado);
          if (operacion.estado === 'PENDIENTE' || operacion.estado === 'PROCESANDO') {
            this.seguirPurga(operacion.operacion_id);
          }
        },
        error: () => {
          this.reintentandoPurga.set(false);
          this.purgaAviso.set('No se pudo reintentar. El alumno permanece inactivo; volvé a intentarlo.');
        },
      });
  }

  cerrarPurga() {
    if (this.purgaSolicitando() || this.purgaConsultando() || this.reintentandoPurga()) return;
    const estado = this.purgaEstado();
    if (estado === 'PENDIENTE' || estado === 'PROCESANDO') return;
    this.purgaPolling?.unsubscribe();
    if (this.purgaDialogNativo?.open) this.purgaDialogNativo.close();
    const activador = this.elementoQueAbrioPurga;
    this.elementoQueAbrioPurga = null;
    this.purgaAlumno.set(null);
    this.dniConfirmacion.set('');
    this.purgaOperacionId.set(null);
    this.purgaEstado.set(null);
    this.purgaAviso.set('');
    queueMicrotask(() => {
      if (activador?.isConnected) activador.focus();
      else document.getElementById('alumnos-title')?.focus();
    });
  }

  cancelarDialogo(event: Event) {
    event.preventDefault();
    const estado = this.purgaEstado();
    if (estado === 'PENDIENTE' || estado === 'PROCESANDO'
      || this.purgaSolicitando() || this.purgaConsultando() || this.reintentandoPurga()) return;
    this.cerrarPurga();
  }

  mensajeEstadoPurga(estado: EstadoPurga): string {
    switch (estado) {
      case 'PENDIENTE':
        return 'Purga pendiente. El alumno quedó inactivo mientras se eliminan sus archivos y registros.';
      case 'PROCESANDO':
        return 'Purga en curso. El alumno permanece inactivo hasta que termine la eliminación.';
      case 'REINTENTABLE':
        return 'La purga no se completó. El alumno permanece inactivo y sus datos siguen guardados; podés reintentar.';
      case 'COMPLETADA':
        return 'Purga completada. Se eliminaron el alumno, sus solicitudes y documentos.';
    }
  }

  private normalizarDni(dni: string): string {
    return dni.replace(/\D/g, '');
  }

  private seguirPurga(operacionId: string) {
    this.purgaPolling?.unsubscribe();
    this.purgaPolling = timer(2000, 2000).pipe(
      switchMap(() => this.service.estadoPurga(operacionId).pipe(
        catchError(() => {
          this.purgaAviso.set('No pudimos consultar el estado; seguimos intentando.');
          return EMPTY;
        }),
      )),
      takeWhile(
        estado => estado.estado !== 'COMPLETADA' && estado.estado !== 'REINTENTABLE',
        true,
      ),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(estado => {
      this.purgaAviso.set('');
      this.aplicarEstadoPurga(estado.estado);
    });
  }

  private aplicarEstadoPurga(estado: EstadoPurga) {
    this.purgaEstado.set(estado);
    const alumno = this.purgaAlumno();
    if (!alumno) return;
    if (estado === 'COMPLETADA') {
      this.quitarAlumnoLocal(alumno.id);
      this.mensaje.set('Purga completada. El alumno y sus documentos fueron eliminados.');
      this.purgaPolling?.unsubscribe();
    } else {
      this.actualizarLocal({ ...alumno, activo: false });
      if (estado === 'REINTENTABLE') this.purgaPolling?.unsubscribe();
    }
  }

  private quitarAlumnoLocal(alumnoId: number) {
    this.pagina.update(actual => {
      if (!actual) return actual;
      const items = actual.items.filter(alumno => alumno.id !== alumnoId);
      const total = Math.max(0, actual.total - (actual.items.length - items.length));
      const pages = Math.ceil(total / actual.page_size);
      return {
        ...actual,
        items,
        total,
        pages,
        page: Math.min(actual.page, Math.max(1, pages)),
      };
    });
    if (this.detalleAbierto() === alumnoId) {
      this.detalleAbierto.set(null);
      this.solicitudDocumentosAbierta.set(null);
      this.cerrarVistaPrevia();
    }
  }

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
    const actual = this.detalleAbierto();
    this.detalleAbierto.set(actual === id ? null : id);
    this.solicitudDocumentosAbierta.set(null);
    this.cerrarVistaPrevia();
  }

  alternarDocumentos(solicitudId: number) {
    if (this.solicitudDocumentosAbierta() === solicitudId) {
      this.solicitudDocumentosAbierta.set(null);
      this.cerrarVistaPrevia();
      return;
    }

    this.cerrarVistaPrevia();
    this.solicitudDocumentosAbierta.set(solicitudId);
    if (Object.prototype.hasOwnProperty.call(this.documentosPorSolicitud(), solicitudId)
      || this.cargandoDocumentos()[solicitudId]) return;
    this.cargarDocumentosSolicitud(solicitudId);
  }

  reintentarCargaDocumentos(solicitudId: number) {
    if (this.solicitudDocumentosAbierta() !== solicitudId
      || this.cargandoDocumentos()[solicitudId]) return;
    this.cargarDocumentosSolicitud(solicitudId);
  }

  private cargarDocumentosSolicitud(solicitudId: number) {
    this.erroresCargaDocumentos.update(errores => {
      const copia = { ...errores };
      delete copia[solicitudId];
      return copia;
    });
    this.cargandoDocumentos.update(cargando => ({ ...cargando, [solicitudId]: true }));
    this.auditoria.documentos(solicitudId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: documentos => {
          this.cargandoDocumentos.update(cargando => ({ ...cargando, [solicitudId]: false }));
          this.documentosPorSolicitud.update(actual => ({ ...actual, [solicitudId]: documentos }));
        },
        error: () => {
          this.cargandoDocumentos.update(cargando => ({ ...cargando, [solicitudId]: false }));
          this.erroresCargaDocumentos.update(errores => ({
            ...errores,
            [solicitudId]: 'No se pudieron cargar los archivos de la solicitud.',
          }));
        },
      });
  }

  previsualizarDocumento(doc: DocumentoAuditoria) {
    const id = doc.documento_id;
    this.cerrarVistaPrevia();
    this.erroresArchivo.update(errores => {
      const copia = { ...errores };
      delete copia[id];
      return copia;
    });
    this.cargandoArchivo.set(id);
    this.auditoria.archivo(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: archivo => {
          if (this.cargandoArchivo() !== id) return;
          this.cargandoArchivo.set(null);
          if (!['application/pdf', 'image/jpeg', 'image/png'].includes(archivo.type)) {
            this.erroresArchivo.update(errores => ({
              ...errores,
              [id]: 'Este formato no admite vista previa.',
            }));
            return;
          }
          const url = URL.createObjectURL(archivo);
          this.vistaPrevia.set({
            id,
            url,
            pdf: archivo.type === 'application/pdf'
              ? this.sanitizer.bypassSecurityTrustResourceUrl(url)
              : null,
          });
        },
        error: ({ status }) => {
          if (this.cargandoArchivo() !== id) return;
          this.cargandoArchivo.set(null);
          this.erroresArchivo.update(errores => ({
            ...errores,
            [id]: status === 404
              ? 'El archivo validado no está disponible.'
              : 'No se pudo abrir el archivo. Intentá nuevamente.',
          }));
        },
      });
  }

  cerrarVistaPrevia() {
    const actual = this.vistaPrevia();
    if (actual) URL.revokeObjectURL(actual.url);
    this.vistaPrevia.set(null);
    this.cargandoArchivo.set(null);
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
