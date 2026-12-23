import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminConvocatoriasService, Convocatoria, ConvocatoriaRequest } from './admin-convocatorias.service';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { ResponsiveTableComponent } from '../../shared/responsive-table.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

@Component({
   selector: 'app-convocatorias', standalone: true, imports: [ReactiveFormsModule, RouterLink, FeedbackStateComponent,
     PageHeaderComponent, ResponsiveTableComponent, StatusBadgeComponent],
  styles: [`
    .actions{display:flex;gap:8px;flex-wrap:wrap}
    .table-actions{display:grid;gap:8px}
    app-responsive-table{min-width:0}
    .form-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%, 210px),1fr));gap:0 16px}
    .form-fields label{min-width:0}
    .error{color:#8a0f19;font-weight:650}.ok{color:#14532d;font-weight:650}
  `],
  template: `
    <section class="stack admin-page" aria-labelledby="conv-title">
        <app-page-header title="Convocatorias" headingId="conv-title"
          description="Gestioná fechas y activación. Solo una convocatoria puede estar activa.">
          <a page-header-actions class="button button-ghost" routerLink="/admin/bloques">
            Administrar bloques y materias
          </a>
        </app-page-header>
       @if (loading()) { <app-feedback-state kind="loading" message="Cargando convocatorias…" /> }
         @if (initialError()) { <app-feedback-state kind="error" [message]="error()" (retry)="cargar()" /> }
         @else if (error()) { <p class="error" role="alert">{{error()}}</p> }
         @if (success()) { <p class="ok" role="status">{{success()}}</p> }
      <form class="admin-panel" [formGroup]="form" (ngSubmit)="guardar()"><h3>{{editing() ? 'Editar convocatoria' : 'Nueva convocatoria'}}</h3>
         <div class="form-fields"><label>Nombre (obligatorio)<input formControlName="nombre"></label><label>Año (obligatorio)<input formControlName="anio" type="number"></label>
         <label>Fecha de apertura<input formControlName="fecha_apertura" type="date"></label>
         <label>Fecha de cierre<input formControlName="fecha_cierre" type="date"></label></div>
        <div class="actions"><button [disabled]="form.invalid || saving()">{{saving() ? 'Guardando…' : (editing() ? 'Actualizar' : 'Crear')}}</button>
          @if(editing()){<button type="button" class="button button-ghost" (click)="cancelarEdicion()">Cancelar</button>}</div>
      </form>
       @if (!loading() && !initialError()) { <app-responsive-table><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Nombre</th><th>Año</th><th>Apertura</th><th>Cierre</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>@for(item of convocatorias();track item.id){<tr><td>{{item.nombre}}</td><td>{{item.anio}}</td><td>{{item.fecha_apertura || '—'}}</td><td>{{item.fecha_cierre || '—'}}</td>
         <td><app-status-badge [label]="item.activa ? 'Activa' : 'Inactiva'"
           [variant]="item.activa ? 'success' : 'neutral'" /></td><td><div class="table-actions"><button type="button" (click)="editar(item)">Editar</button>
         @if(item.activa){<button type="button" (click)="desactivar(item)">Desactivar</button>}@else{<button type="button" (click)="activar(item)">Activar</button>}</div></td></tr>}
       @empty{<tr><td colspan="6">No hay convocatorias.</td></tr>}</tbody></table></div></app-responsive-table> }
    </section>`,
})
export class ConvocatoriasComponent implements OnInit {
  private service = inject(AdminConvocatoriasService);
  private fb = inject(FormBuilder);
   readonly convocatorias = signal<Convocatoria[]>([]);
   readonly loading = signal(true);
   readonly initialError = signal(false);
  readonly error = signal(''); readonly success = signal(''); readonly saving = signal(false);
  readonly editing = signal<Convocatoria | null>(null);
  readonly form = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.maxLength(120)]],
    anio: [new Date().getFullYear(), Validators.required],
    fecha_apertura: [''], fecha_cierre: [''],
  });
  ngOnInit() { this.cargar(); }
  cargar() {
    this.loading.set(true);
    this.initialError.set(false);
    this.error.set('');
    this.service.listConvocatorias().subscribe({
      next: v => { this.convocatorias.set(v); this.loading.set(false); },
      error: e => { this.loading.set(false); this.initialError.set(true); this.mensajeError(e); },
    });
  }
  editar(item: Convocatoria) {
    this.editing.set(item);
    this.form.patchValue({ nombre: item.nombre, anio: item.anio, fecha_apertura: item.fecha_apertura ?? '', fecha_cierre: item.fecha_cierre ?? '' });
  }
  cancelarEdicion() { this.editing.set(null); this.form.reset({ nombre: '', anio: new Date().getFullYear(), fecha_apertura: '', fecha_cierre: '' }); }
  guardar() {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true); this.error.set('');
    const value = this.form.getRawValue();
    const body: ConvocatoriaRequest = { ...value, fecha_apertura: value.fecha_apertura || null, fecha_cierre: value.fecha_cierre || null };
    const request = this.editing() ? this.service.updateConvocatoria(this.editing()!.id, body) : this.service.createConvocatoria(body);
    request.subscribe({ next: () => { this.success.set(this.editing() ? 'Convocatoria actualizada.' : 'Convocatoria creada.'); this.cancelarEdicion(); this.saving.set(false); this.cargar(); }, error: e => { this.saving.set(false); this.mensajeError(e); } });
  }
  activar(item: Convocatoria) { this.confirmar(item, true); }
  desactivar(item: Convocatoria) { this.confirmar(item, false); }
  private confirmar(item: Convocatoria, activar: boolean) {
    const message = activar ? `¿Activar ${item.nombre}? La anterior convocatoria quedará inactiva.` : `¿Desactivar ${item.nombre}?`;
    if (!window.confirm(message)) return;
    const request = activar ? this.service.activateConvocatoria(item.id) : this.service.deactivateConvocatoria(item.id);
    request.subscribe({ next: () => { this.success.set(activar ? 'Convocatoria activada.' : 'Convocatoria desactivada.'); this.cargar(); }, error: e => this.mensajeError(e) });
  }
  mensajeError(response: unknown) {
    const item = response as { status?: number; error?: { detail?: unknown } };
    const detail = item?.error?.detail;
    this.error.set(typeof detail === 'string' ? detail : item?.status === 409 ? 'La operación entra en conflicto con datos históricos.' : item?.status === 422 ? 'Revisá los datos ingresados.' : 'No se pudo completar la operación.');
  }
}
