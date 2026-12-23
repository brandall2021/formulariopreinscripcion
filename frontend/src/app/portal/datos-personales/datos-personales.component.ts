import { Component, inject, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { ActiveConvocatoria, AvailableBlock, Solicitud, SolicitudService } from '../solicitud.service';
import { FormSectionComponent } from '../../shared/form-section.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { ProgressStepperComponent, ProgressStep } from '../../shared/progress-stepper.component';

type SolicitudConDatos = Solicitud & {
  apellido?: string; nombres?: string; dni?: string; email?: string; celular?: string;
  fecha_nacimiento?: string | null; domicilio?: string | null; discapacidad?: boolean;
  tipo_ingresante?: string; acepta_declaracion?: boolean;
};

@Component({
  selector: 'app-datos-personales',
  standalone: true,
  imports: [ReactiveFormsModule, FormSectionComponent, PageHeaderComponent, ProgressStepperComponent],
  styles: [`
    .declaracion { display: flex; align-items: flex-start; gap: 12px; margin-block: 20px; }
    .declaracion input { flex: none; width: 20px; min-height: 20px; margin: 0; }
  `],
  template: `
     <div class="stack">
       <app-page-header title="Comenzá tu preinscripción"
         description="Completá tus datos. Podrás revisar todo antes de confirmar." />
       <app-progress-stepper [steps]="steps" (stepSelected)="navegarPaso($event)" />
       <form [formGroup]="form" (ngSubmit)="guardar()" novalidate>
         <app-form-section>
         <div form-section-heading><h2>Datos personales</h2></div>
         <div form-section-content class="grid-2">
           <label for="apellido">Apellido (obligatorio)
            <input id="apellido" formControlName="apellido" autocomplete="family-name" placeholder="Ej. Pérez" maxlength="100">
            @if (form.controls.apellido.touched && form.controls.apellido.invalid) {
              <small class="error" role="alert">Ingresá tu apellido.</small>
            }
          </label>
           <label for="nombres">Nombres (obligatorio)
            <input id="nombres" formControlName="nombres" autocomplete="given-name" placeholder="Ej. Ana María" maxlength="100">
            @if (form.controls.nombres.touched && form.controls.nombres.invalid) {
              <small class="error" role="alert">Ingresá tus nombres.</small>
            }
          </label>
           <label for="dni">DNI (obligatorio)
            <input id="dni" formControlName="dni" inputmode="numeric" autocomplete="off" placeholder="Ej. 30123456" maxlength="20"
                   aria-describedby="dni-ayuda">
            <small id="dni-ayuda" class="muted">Ingresá solo números, sin puntos ni espacios.</small>
          </label>
           <label for="email">Correo electrónico (obligatorio)
            <input id="email" formControlName="email" type="email" autocomplete="email" readonly aria-describedby="correo-ayuda">
            <small id="correo-ayuda" class="muted">Correo que usaste para recibir el código de ingreso. No se puede modificar desde esta pantalla.</small>
          </label>
           <label for="celular">Celular (obligatorio)
            <input id="celular" formControlName="celular" type="tel" autocomplete="tel" placeholder="Ej. +54 9 381 555 0123" maxlength="30"
                   aria-describedby="celular-ayuda">
            <small id="celular-ayuda" class="muted">Incluí código de país y área para que podamos contactarte si hace falta.</small>
          </label>
           <label for="nacimiento">Fecha de nacimiento (obligatorio)
            <input id="nacimiento" formControlName="fecha_nacimiento" type="date" autocomplete="bday"
                   aria-describedby="nacimiento-ayuda">
            <small id="nacimiento-ayuda" class="muted">Seleccioná tu fecha de nacimiento tal como figura en tu DNI.</small>
          </label>
           <label for="domicilio">Domicilio (obligatorio)
            <input id="domicilio" formControlName="domicilio" autocomplete="street-address"
                   placeholder="Ej. Av. Independencia 1900, San Miguel de Tucumán" maxlength="300"
                   aria-describedby="domicilio-ayuda">
            <small id="domicilio-ayuda" class="muted">Indicá calle, número, ciudad y provincia.</small>
          </label>
          <label for="discapacidad">¿Tenés una discapacidad?
            <select id="discapacidad" formControlName="discapacidad" aria-describedby="discapacidad-ayuda">
              <option [ngValue]="false">No</option>
              <option [ngValue]="true">Sí</option>
            </select>
            <small id="discapacidad-ayuda" class="muted">
              {{ form.controls.discapacidad.value
                ? 'En el próximo paso tendrás que subir el Certificado Único de Discapacidad (CUD).'
                : 'Seleccioná "Sí" solo si necesitás adjuntar el Certificado Único de Discapacidad (CUD).' }}
            </small>
          </label>
           <label for="tipo">Tipo de ingresante (obligatorio)
            <select id="tipo" formControlName="tipo_ingresante" aria-describedby="tipo-ayuda">
              <option value="nuevo">Nuevo ingreso</option>
            </select>
            <small id="tipo-ayuda" class="muted">Seleccioná la modalidad que corresponda a tu inscripción.</small>
          </label>
           <div aria-live="polite">
             <span class="muted">Convocatoria activa</span>
             <p id="convocatoria-activa"><strong>{{ convocatoria?.nombre }}</strong> ({{ convocatoria?.anio }})</p>
         </div>
            <label for="carrera">Carrera (obligatorio)
            <select id="carrera" formControlName="carrera_id" aria-describedby="carrera-ayuda">
              <option [ngValue]="0">Seleccioná una carrera</option>
              @for (carrera of carreras; track carrera.id) {
                <option [ngValue]="carrera.id">{{ carrera.nombre }}</option>
              }
            </select>
            <small id="carrera-ayuda" class="muted">Elegí la carrera a la que querés preinscribirte.</small>
           </label>
           @if (blocksLoading) { <p class="muted" role="status">Cargando bloques disponibles…</p> }
           @if (blocks.length) {
             <fieldset>
               <legend>Elegí un bloque horario (opcional)</legend>
               @for (block of blocks; track block.id) {
                 <label>
                   <input type="radio" name="bloque" [value]="block.id" [disabled]="!puedeEditarBloque"
                          (change)="bloqueId = block.id">
                   <strong>{{ block.nombre }}</strong> · {{ block.disponibles }} cupos disponibles
                   <ul>
                     @for (schedule of block.materias; track $index) {
                       <li>{{ schedule.nombre }} · {{ dia(schedule.dia_semana) }} · {{ schedule.hora_inicio }} a {{ schedule.hora_fin }}</li>
                     }
                   </ul>
                 </label>
               }
             </fieldset>
           }
           @if (bloqueSeleccionado; as selected) {
             <p class="success" role="status">Bloque seleccionado: {{ selected.nombre }}</p>
           }
           @if (solicitudExistente && !puedeEditarBloque) {
             <p class="muted" role="status">La solicitud ya no está en borrador; no se puede cambiar el bloque.</p>
           }
         </div>
         </app-form-section>
        <label class="declaracion">
          <input type="checkbox" formControlName="acepta_declaracion" required aria-describedby="declaracion-ayuda">
           <span>(obligatorio) Declaro que he leído y acepto las reglas y requisitos de preinscripción de FACE UNT y que los documentos que presente son auténticos, válidos y obtenidos legalmente.</span>
        </label>
        <small id="declaracion-ayuda" class="muted">Tenés que aceptar esta declaración antes de guardar y continuar.</small>
        @if (catalogosLoading) { <p class="muted" role="status">Cargando opciones…</p> }
        @if (catalogosError) { <p class="error" role="alert">{{ catalogosError }}</p> }
         @if (solicitudLoadError) {
           <p class="error" role="alert">{{ solicitudLoadError }}</p>
           <button type="button" class="secondary" (click)="reintentarSolicitud()">Volver a intentar</button>
         }
         @if (error) { <p class="error" role="alert">{{ error }}</p> }
        @if (saved) { <p class="success" role="status">Datos guardados. Continuá con la documentación.</p> }
          <button type="submit" [disabled]="form.invalid || loading || solicitudLoading || catalogosLoading || !!catalogosError">
           {{ loading ? 'Guardando…' : 'Guardar y continuar' }}
          </button>
       </form>
    </div>
  `,
})
export class DatosPersonalesComponent implements OnInit {
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private auth = inject(AuthService);
  private service = inject(SolicitudService);
  form = this.fb.nonNullable.group({
    apellido: ['', Validators.required],
    nombres: ['', Validators.required],
    dni: ['', Validators.required],
    email: [this.auth.claims()?.sub ?? '', [Validators.required, Validators.email]],
    celular: ['', Validators.required],
    fecha_nacimiento: ['', Validators.required],
    domicilio: ['', Validators.required],
    discapacidad: [false],
    carrera_id: [0, Validators.min(1)],
    tipo_ingresante: ['nuevo', Validators.required],
    acepta_declaracion: [false, Validators.requiredTrue],
  });
  convocatoria: ActiveConvocatoria | null = null;
  carreras: { id: number; nombre: string; codigo: string }[] = [];
  blocks: AvailableBlock[] = [];
  bloqueId: number | null = null;
  blocksLoading = false;
  catalogosLoading = true;
  catalogosError = '';
  loading = false;
  saved = false;
  error = '';
  solicitudExistente: Solicitud | null = null;
  solicitudLoading = false;
  solicitudLoadError = '';
  private solicitudIdPendiente: number | null = null;
  private restaurandoSolicitud = false;
  get steps(): ProgressStep[] {
    const draft = this.solicitudExistente?.estado === 'BORRADOR';
    return [
      { label: 'Datos personales', state: 'current', enabled: false },
      { label: 'Documentación', state: draft ? 'completed' : 'locked', route: draft ? '/portal/documentos' : undefined, enabled: draft },
      { label: 'Confirmación', state: 'locked', enabled: false },
    ];
  }
  navegarPaso(step: ProgressStep) {
    if (!step.enabled || !step.route) return;
    localStorage.setItem('solicitudId', String(this.solicitudExistente?.id));
    void this.router.navigate([step.route, this.solicitudExistente?.id]);
  }
  mensajeErrorCatalogo(status: number, fallback = 'No se pudieron cargar las opciones.') {
    return status === 401 || status === 403
      ? 'Tu sesión venció. Volvé a ingresar con tu correo.'
      : status === 404 ? 'No hay una convocatoria activa y abierta.' : fallback;
  }
  ngOnInit() {
    let loaded = 0;
    const done = () => { loaded += 1; if (loaded === 2) this.catalogosLoading = false; };
    this.service.getActiveConvocatoria().subscribe({
      next: item => { this.convocatoria = item; if (!item) this.catalogosError = 'No hay una convocatoria activa y abierta.'; done(); },
      error: ({ status }) => {
        this.catalogosError = this.mensajeErrorCatalogo(status, 'No se pudo consultar la convocatoria activa.');
        done();
      },
    });
    this.service.carreras().subscribe({
      next: items => { this.carreras = items; done(); },
      error: () => { this.catalogosError = 'No se pudieron cargar las carreras.'; done(); },
    });
    this.form.controls.carrera_id.valueChanges.subscribe(id => {
      this.blocks = [];
      if (!this.restaurandoSolicitud) this.bloqueId = null;
      if (!id) return;
      this.blocksLoading = true;
      this.service.getAvailableBlocks(id).subscribe({
        next: blocks => { this.blocks = blocks; this.blocksLoading = false; },
        error: ({ status }) => {
          this.blocksLoading = false;
          this.catalogosError = this.mensajeErrorCatalogo(status, 'No se pudieron cargar los bloques disponibles.');
        },
      });
    });
    const solicitudId = Number(localStorage.getItem('solicitudId'));
    if (Number.isSafeInteger(solicitudId) && solicitudId > 0) this.cargarSolicitudExistente(solicitudId);
  }
  cargarSolicitudExistente(solicitudId: number) {
    this.solicitudIdPendiente = solicitudId;
    this.solicitudLoading = true;
    this.solicitudLoadError = '';
    this.service.obtener(solicitudId).subscribe({
        next: solicitud => {
          this.restaurandoSolicitud = true;
           this.solicitudExistente = solicitud;
           this.restaurarDatos(solicitud as SolicitudConDatos);
          if (solicitud.carrera_id) this.form.controls.carrera_id.setValue(solicitud.carrera_id);
          if (solicitud.estado === 'BORRADOR') this.bloqueId = solicitud.bloque_id ?? null;
          this.restaurandoSolicitud = false;
          this.solicitudLoading = false;
        },
        error: ({ status }) => {
          this.solicitudLoading = false;
          if (status === 401 || status === 403) {
            this.catalogosError = 'Tu sesión venció. Volvé a ingresar con tu correo.';
          } else {
            this.solicitudLoadError = 'No pudimos recuperar tu solicitud. No se creó una nueva para evitar duplicados.';
          }
        },
    });
  }
  private restaurarDatos(solicitud: SolicitudConDatos) {
    const datos = {
      apellido: solicitud.apellido,
      nombres: solicitud.nombres,
      dni: solicitud.dni,
      email: solicitud.email,
      celular: solicitud.celular,
      fecha_nacimiento: solicitud.fecha_nacimiento ?? undefined,
      domicilio: solicitud.domicilio ?? undefined,
      discapacidad: solicitud.discapacidad,
      tipo_ingresante: solicitud.tipo_ingresante,
      acepta_declaracion: solicitud.acepta_declaracion,
    };
    this.form.patchValue(Object.fromEntries(
      Object.entries(datos).filter(([, value]) => value !== undefined),
    ) as Partial<typeof datos>);
  }
  reintentarSolicitud() {
    if (this.solicitudIdPendiente) this.cargarSolicitudExistente(this.solicitudIdPendiente);
  }
  get puedeEditarBloque() {
    return !this.solicitudExistente || this.solicitudExistente.estado === 'BORRADOR';
  }
  dia(day: number) {
    return ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][day] ?? `día ${day}`;
  }
  get bloqueSeleccionado() {
    return this.blocks.find(block => block.id === this.bloqueId) ?? null;
  }
  guardar() {
    if (this.loading || this.solicitudLoading || this.solicitudLoadError || this.catalogosLoading || this.catalogosError) return;
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.loading = true; this.error = ''; this.saved = false;
    if (this.solicitudExistente && !this.puedeEditarBloque) {
      this.loading = false;
      this.error = 'La solicitud ya no está en borrador; no se puede cambiar el bloque.';
      return;
    }
    const solicitud$ = this.service.crear(this.form.getRawValue());
    solicitud$.subscribe({
      next: sol => {
        localStorage.setItem('solicitudId', String(sol.id));
        localStorage.setItem('solicitudVersion', String(sol.version ?? 1));
        localStorage.setItem('carreraId', String(this.form.controls.carrera_id.value));
        localStorage.setItem('tipoIngresante', this.form.controls.tipo_ingresante.value);
        const continuar = () => {
          this.loading = false; this.saved = true;
          void this.router.navigate(sol.estado === 'BORRADOR'
            ? ['/portal/documentos', sol.id]
            : ['/portal/seguimiento', sol.id]);
        };
        if (this.bloqueId && sol.estado === 'BORRADOR') {
          this.service.selectBlock(sol.id, this.bloqueId).subscribe({
            next: selected => { localStorage.setItem('solicitudVersion', String(selected.version ?? sol.version ?? 1)); continuar(); },
            error: ({ status, error }) => {
              this.loading = false;
              this.error = status === 409 ? (typeof error?.detail === 'string' ? error.detail : 'El bloque seleccionado ya no tiene cupos disponibles.') :
                status === 401 || status === 403 ? 'Tu sesión venció. Volvé a ingresar con tu correo.' :
                status === 422 ? 'Revisá el bloque seleccionado.' : 'No pudimos guardar el bloque. Intentá nuevamente.';
            },
          });
        } else continuar();
      },
      error: ({ status, error }) => {
        this.loading = false;
        if (status === 401 || status === 403) {
          this.error = 'Tu sesión venció. Volvé a ingresar con tu correo.';
        } else if (status === 409) {
          this.error = typeof error?.detail === 'string'
            ? error.detail
            : 'Ya existe una preinscripción para ese DNI en esta convocatoria.';
        } else if (status === 422) {
          this.error = typeof error?.detail === 'string'
            ? error.detail
             : 'Revisá el correo y la carrera seleccionada.';
        } else {
          this.error = 'No pudimos guardar tus datos. Intentá nuevamente.';
        }
      },
    });
  }
}
