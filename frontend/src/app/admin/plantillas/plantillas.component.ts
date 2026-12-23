import { Component, DestroyRef, OnInit, QueryList, ViewChildren, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  AdminPlantillasService, ContenidoPlantilla, PlantillaEmail, VariablePlantilla,
} from './admin-plantillas.service';
import { EditorCorreoComponent } from './editor-correo.component';
import { textoAHtml } from './texto-a-html';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';

const ETIQUETAS: Record<string, string> = {
  OBSERVADA: 'Documentación observada',
  APROBADA: 'Documentación aprobada',
  RECHAZADA: 'Solicitud rechazada',
};

@Component({
  selector: 'app-admin-plantillas',
  standalone: true,
   imports: [ReactiveFormsModule, DatePipe, EditorCorreoComponent, FeedbackStateComponent,
     PageHeaderComponent],
  styles: [`
    .plantilla {
      display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: 14px;
    }
    .plantilla > * { min-width: 0; }
    .plantilla-head {
      display: flex; min-width: 0; align-items: baseline; justify-content: space-between;
      gap: 10px; flex-wrap: wrap;
    }
    .plantilla-head h3 { margin: 0; }
    .plantilla-head .meta { min-width: 0; overflow-wrap: anywhere; }
    .plantilla form { display: grid; gap: 16px; min-width: 0; }
    .plantilla form > label { margin: 0; }
    .admin-editor { display: block; min-width: 0; }
    .variables { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .acciones { display: flex; flex-wrap: wrap; gap: 8px; }
    .variable {
      min-height: 44px; padding: 4px 10px; border-radius: 999px;
      border: 1px solid var(--line); background: #fff; color: var(--navy);
      font-size: .82rem; font-weight: 650; cursor: pointer;
    }
    .variable:hover { border-color: var(--navy); }
    .vista-previa {
      min-width: 0; background: #f7f8fa; border: 1px dashed var(--line);
      border-radius: 8px; padding: 12px;
    }
    .vista-previa .asunto {
      display: block; min-width: 0; margin-bottom: 6px; overflow-wrap: anywhere;
    }
    .vista-previa .texto { white-space: pre-wrap; overflow-wrap: anywhere; }
    .vista-previa .contenido-html { overflow-wrap: anywhere; }
    .aviso-error { color: #8a0f19; font-weight: 650; }
    .aviso-ok { color: #14532d; font-weight: 650; }
    .meta { font-size: .8rem; }
  `],
  template: `
    <section class="stack admin-page" aria-labelledby="plantillas-title">
       <app-page-header title="Plantillas de correo" headingId="plantillas-title"
         description="Editá el asunto y el cuerpo de cada correo automático. Las notificaciones ya enviadas conservan su copia." />

       @if (cargando()) { <app-feedback-state kind="loading" message="Cargando plantillas…" /> }
        @if (errorCarga()) { <app-feedback-state kind="error" [message]="errorCarga()" (retry)="cargar()" /> }

      @for (p of plantillas(); track p.evento) {
        <article class="admin-panel plantilla" [attr.aria-labelledby]="'plantilla-' + p.evento">
          <div class="plantilla-head">
            <h3 [id]="'plantilla-' + p.evento">{{ etiqueta(p.evento) }}</h3>
            <span class="muted meta">Última edición: {{ p.updated_by }}{{ p.updated_at ? ' · ' + (p.updated_at | date: 'short') : '' }}</span>
          </div>

          <form [formGroup]="form(p.evento)" (ngSubmit)="guardar(p)">
            <label>
               Asunto (obligatorio)
              <input formControlName="asunto" type="text" maxlength="200"
                     (focus)="campoActivo[p.evento] = 'asunto'">
            </label>
             <span>Cuerpo (obligatorio)</span>
            <app-editor-correo #editor class="admin-editor" [html]="htmlInicial(p)"
                               (focusin)="campoActivo[p.evento] = 'cuerpo'"
                               (htmlChange)="actualizarHtml(p.evento, $event)" />
            @if (!htmlValido(p.evento)) {
              <p class="aviso-error" role="alert">El cuerpo debe tener texto y no superar los 5000 caracteres de HTML.</p>
            }

            <div class="variables" aria-label="Variables disponibles">
              <span class="muted">Insertar:</span>
              @for (v of variables(); track v.nombre) {
                <button type="button" class="variable" [title]="v.descripcion"
                        (mousedown)="$event.preventDefault()"
                        (click)="insertar(p.evento, v.nombre, editor)">{{ '{{' + v.nombre + '}}' }}</button>
              }
            </div>

            <div class="acciones">
              <button type="submit" [disabled]="form(p.evento).invalid || !htmlValido(p.evento) || guardando() === p.evento">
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

          @if (vista()[p.evento] || previsualizando() === p.evento) {
            <div class="vista-previa" [attr.aria-label]="'Vista previa de ' + etiqueta(p.evento)">
              @if (previsualizando() === p.evento) { <p role="status">Cargando vista previa…</p> }
              @if (vista()[p.evento] && previas()[p.evento]; as previa) {
                <strong class="asunto">{{ previa.asunto }}</strong>
                @if (previa.cuerpo_html !== null) {
                  <div class="contenido-html" [innerHTML]="previa.cuerpo_html"></div>
                } @else {
                  <div class="texto">{{ previa.cuerpo }}</div>
                }
              }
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
  @ViewChildren(EditorCorreoComponent) private editores!: QueryList<EditorCorreoComponent>;

  protected readonly plantillas = signal<PlantillaEmail[]>([]);
  protected readonly variables = signal<VariablePlantilla[]>([]);
  protected readonly cargando = signal(true);
  protected readonly errorCarga = signal('');
  protected readonly guardando = signal<string | null>(null);
  protected readonly mensajes = signal<Record<string, string>>({});
  protected readonly errores = signal<Record<string, string>>({});
  protected readonly vista = signal<Record<string, boolean>>({});
  protected readonly previas = signal<Record<string, ContenidoPlantilla>>({});
  protected readonly previsualizando = signal<string | null>(null);
  protected campoActivo: Record<string, 'asunto' | 'cuerpo'> = {};

  private readonly formularios: Record<string, FormGroup> = {};
  private readonly htmlEditado: Record<string, string> = {};
  private readonly revision: Record<string, number> = {};

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.cargando.set(true);
    this.errorCarga.set('');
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
          this.formularios[p.evento].get('asunto')!.valueChanges
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => this.invalidarVista(p.evento));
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

  htmlInicial(p: PlantillaEmail): string {
    return p.cuerpo_html ?? textoAHtml(p.cuerpo);
  }

  actualizarHtml(evento: string, html: string): void {
    this.htmlEditado[evento] = html;
    this.invalidarVista(evento);
  }

  private invalidarVista(evento: string): void {
    this.revision[evento] = (this.revision[evento] ?? 0) + 1;
    this.vista.update(v => ({ ...v, [evento]: false }));
    this.previas.update(v => {
      const { [evento]: _, ...resto } = v;
      return resto;
    });
    if (this.previsualizando() === evento) this.previsualizando.set(null);
  }

  htmlValido(evento: string): boolean {
    const plantilla = this.plantillas().find(p => p.evento === evento);
    if (!plantilla) return false;
    const html = this.htmlEditado[evento] ?? this.htmlInicial(plantilla);
    return html.length <= 5000 && !!html.replace(/<[^>]*>/g, '').trim();
  }

  insertar(evento: string, variable: string, editor?: EditorCorreoComponent) {
    const campo = this.campoActivo[evento] ?? 'cuerpo';
    if (campo === 'asunto') {
      const control = this.form(evento).get('asunto') as FormControl<string>;
      control.setValue(`${control.value} {{${variable}}}`.replace(/^\s+/, ''));
      control.markAsDirty();
    } else {
      const posicion = this.plantillas().findIndex(p => p.evento === evento);
      (editor ?? this.editores.get(posicion))?.insertarVariable(`{{${variable}}}`);
    }
  }

  private contenido(p: PlantillaEmail): ContenidoPlantilla {
    const valores = this.form(p.evento).getRawValue() as { asunto: string; cuerpo: string };
    return { ...valores, cuerpo_html: this.htmlEditado[p.evento] ?? this.htmlInicial(p) };
  }

  alternarVista(evento: string) {
    if (this.vista()[evento]) {
      this.vista.update(v => ({ ...v, [evento]: false }));
      return;
    }
    const p = this.plantillas().find(item => item.evento === evento);
    if (!p || this.form(evento).invalid || !this.htmlValido(evento) || this.previsualizando()) return;
    this.limpiar(evento);
    this.previsualizando.set(evento);
    const revision = this.revision[evento] ?? 0;
    this.service.preview(evento, this.contenido(p)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: previa => {
        if ((this.revision[evento] ?? 0) !== revision) return;
        this.previas.update(v => ({ ...v, [evento]: previa }));
        this.vista.update(v => ({ ...v, [evento]: true }));
        this.previsualizando.set(null);
      },
      error: err => {
        if ((this.revision[evento] ?? 0) !== revision) return;
        this.previsualizando.set(null);
        this.errores.update(e => ({ ...e, [evento]: err?.status === 422
          ? 'Revisá el asunto y el cuerpo: hay variables desconocidas o texto vacío.'
          : 'No pudimos mostrar la vista previa.' }));
      },
    });
  }

  guardar(p: PlantillaEmail) {
    const form = this.form(p.evento);
    if (form.invalid || !this.htmlValido(p.evento) || this.guardando()) return;
    const valores = this.contenido(p);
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
