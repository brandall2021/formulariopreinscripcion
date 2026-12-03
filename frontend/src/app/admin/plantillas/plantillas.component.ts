import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  AdminPlantillasService, PlantillaEmail, VariablePlantilla,
} from './admin-plantillas.service';

const ETIQUETAS: Record<string, string> = {
  OBSERVADA: 'Documentación observada',
  APROBADA: 'Documentación aprobada',
  RECHAZADA: 'Solicitud rechazada',
};

const EJEMPLO: Record<string, string> = {
  alumno_nombre: 'Ana Pérez',
  solicitud_numero: 'FACE-2026-00001',
  url_portal: 'https://inscripciones.face.unt.edu.ar',
  observaciones_lista: '1. DNI frente y dorso: la imagen no es legible',
  rechazos_lista: '- DNI frente y dorso: el documento no corresponde al alumno',
};

@Component({
  selector: 'app-admin-plantillas',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe],
  styles: [`
    .plantilla { display: grid; gap: 14px; }
    .plantilla-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .plantilla-head h3 { margin: 0; }
    .variables { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .variable {
      min-height: 36px; padding: 4px 10px; border-radius: 999px;
      border: 1px solid var(--line); background: #fff; color: var(--navy);
      font-size: .82rem; font-weight: 650; cursor: pointer;
    }
    .variable:hover { border-color: var(--navy); }
    textarea { min-height: 190px; font-family: inherit; line-height: 1.5; }
    .vista-previa { background: #f7f8fa; border: 1px dashed var(--line); border-radius: 8px; padding: 12px; white-space: pre-wrap; }
    .vista-previa strong { display: block; margin-bottom: 6px; }
    .aviso-error { color: #8a0f19; font-weight: 650; }
    .aviso-ok { color: #14532d; font-weight: 650; }
    .meta { font-size: .8rem; }
  `],
  template: `
    <section class="stack" aria-labelledby="plantillas-title">
      <header>
        <p class="muted">Administración</p>
        <h2 id="plantillas-title">Plantillas de correo</h2>
        <p>Editá el asunto y el cuerpo de cada correo automático. Las notificaciones ya enviadas conservan su copia.</p>
      </header>

      @if (cargando()) { <p role="status">Cargando plantillas…</p> }
      @if (errorCarga()) { <p class="aviso-error" role="alert">{{ errorCarga() }}</p> }

      @for (p of plantillas(); track p.evento) {
        <article class="card plantilla" [attr.aria-labelledby]="'plantilla-' + p.evento">
          <div class="plantilla-head">
            <h3 [id]="'plantilla-' + p.evento">{{ etiqueta(p.evento) }}</h3>
            <span class="muted meta">Última edición: {{ p.updated_by }}{{ p.updated_at ? ' · ' + (p.updated_at | date: 'short') : '' }}</span>
          </div>

          <form [formGroup]="form(p.evento)" (ngSubmit)="guardar(p)">
            <label>
              Asunto
              <input formControlName="asunto" type="text" maxlength="200"
                     (focus)="campoActivo[p.evento] = 'asunto'">
            </label>
            <label>
              Cuerpo
              <textarea formControlName="cuerpo" maxlength="5000"
                        (focus)="campoActivo[p.evento] = 'cuerpo'"></textarea>
            </label>

            <div class="variables" aria-label="Variables disponibles">
              <span class="muted">Insertar:</span>
              @for (v of variables(); track v.nombre) {
                <button type="button" class="variable" [title]="v.descripcion"
                        (click)="insertar(p.evento, v.nombre)">{{ '{{' + v.nombre + '}}' }}</button>
              }
            </div>

            <div class="acciones">
              <button type="submit" [disabled]="form(p.evento).invalid || guardando() === p.evento">
                {{ guardando() === p.evento ? 'Guardando…' : 'Guardar plantilla' }}
              </button>
              <button type="button" class="button button-ghost button-small"
                      (click)="alternarVista(p.evento)">
                {{ vista()[p.evento] ? 'Ocultar vista previa' : 'Ver vista previa' }}
              </button>
            </div>
          </form>

          @if (mensajes()[p.evento]) { <p class="aviso-ok" role="status">{{ mensajes()[p.evento] }}</p> }
          @if (errores()[p.evento]) { <p class="aviso-error" role="alert">{{ errores()[p.evento] }}</p> }

          @if (vista()[p.evento]) {
            <div class="vista-previa" [attr.aria-label]="'Vista previa de ' + etiqueta(p.evento)">
              <strong>{{ vistaPrevia(p.evento).asunto }}</strong>
              {{ vistaPrevia(p.evento).cuerpo }}
            </div>
          }
        </article>
      }
    </section>
  `,
})
export class AdminPlantillasComponent implements OnInit {
  private service = inject(AdminPlantillasService);
  private destroyRef = inject(DestroyRef);

  protected readonly plantillas = signal<PlantillaEmail[]>([]);
  protected readonly variables = signal<VariablePlantilla[]>([]);
  protected readonly cargando = signal(true);
  protected readonly errorCarga = signal('');
  protected readonly guardando = signal<string | null>(null);
  protected readonly mensajes = signal<Record<string, string>>({});
  protected readonly errores = signal<Record<string, string>>({});
  protected readonly vista = signal<Record<string, boolean>>({});
  protected campoActivo: Record<string, 'asunto' | 'cuerpo'> = {};

  private readonly formularios: Record<string, FormGroup> = {};

  ngOnInit() {
    this.service.listar().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ plantillas, variables }) => {
        this.variables.set(variables);
        for (const p of plantillas) {
          this.formularios[p.evento] = new FormGroup({
            asunto: new FormControl(p.asunto, {
              nonNullable: true, validators: [Validators.required, Validators.maxLength(200)],
            }),
            cuerpo: new FormControl(p.cuerpo, {
              nonNullable: true, validators: [Validators.required, Validators.maxLength(5000)],
            }),
          });
        }
        this.plantillas.set(plantillas);
        this.cargando.set(false);
      },
      error: () => {
        this.errorCarga.set('No pudimos cargar las plantillas.');
        this.cargando.set(false);
      },
    });
  }

  etiqueta(evento: string) { return ETIQUETAS[evento] ?? evento; }

  form(evento: string): FormGroup {
    return this.formularios[evento];
  }

  insertar(evento: string, variable: string) {
    const campo = this.campoActivo[evento] ?? 'cuerpo';
    const control = this.form(evento).get(campo) as FormControl<string>;
    control.setValue(`${control.value} {{${variable}}}`.replace(/^\s+/, ''));
    control.markAsDirty();
  }

  alternarVista(evento: string) {
    this.vista.update(v => ({ ...v, [evento]: !v[evento] }));
  }

  vistaPrevia(evento: string): { asunto: string; cuerpo: string } {
    const valores = this.form(evento).getRawValue() as { asunto: string; cuerpo: string };
    const reemplazar = (texto: string) => texto.replace(
      /{{\s*([a-z_]+)\s*}}/g, (original, nombre: string) => EJEMPLO[nombre] ?? original);
    return { asunto: reemplazar(valores.asunto), cuerpo: reemplazar(valores.cuerpo) };
  }

  guardar(p: PlantillaEmail) {
    const form = this.form(p.evento);
    if (form.invalid || this.guardando()) return;
    const valores = form.getRawValue() as { asunto: string; cuerpo: string };
    this.guardando.set(p.evento);
    this.limpiar(p.evento);
    this.service.guardar(p.evento, valores).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (actualizada) => {
        this.plantillas.update(lista =>
          lista.map(item => item.evento === actualizada.evento ? actualizada : item));
        this.guardando.set(null);
        this.mensajes.update(m => ({ ...m, [p.evento]: 'Plantilla guardada.' }));
      },
      error: (err) => {
        this.guardando.set(null);
        this.errores.update(e => ({
          ...e,
          [p.evento]: err?.status === 422
            ? 'Revisá el asunto y el cuerpo: hay variables desconocidas o texto vacío.'
            : 'No pudimos guardar la plantilla.',
        }));
      },
    });
  }

  private limpiar(evento: string) {
    this.mensajes.update(m => ({ ...m, [evento]: '' }));
    this.errores.update(e => ({ ...e, [evento]: '' }));
  }
}
