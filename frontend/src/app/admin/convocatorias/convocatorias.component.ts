import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminConvocatoriasService, Convocatoria } from './admin-convocatorias.service';

@Component({
  selector: 'app-convocatorias',
  standalone: true,
  imports: [ReactiveFormsModule],
  styles: [`.actions{display:flex;gap:8px;flex-wrap:wrap}.error{color:#8a0f19;font-weight:650}`],
  template: `
    <section class="stack admin-page">
      <header class="admin-page-header"><div><p class="muted">Administración</p><h1 class="admin-page-title">Convocatorias</h1></div></header>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <form class="admin-panel" [formGroup]="form" (ngSubmit)="crear()">
        <h3>Nueva convocatoria</h3><label>Nombre<input formControlName="nombre"></label>
        <label>Año<input formControlName="anio" type="number"></label><button [disabled]="form.invalid">Crear</button>
      </form>
      <div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Nombre</th><th>Año</th><th>Apertura</th><th>Cierre</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>@for (item of convocatorias(); track item.id) { <tr><td>{{item.nombre}}</td><td>{{item.anio}}</td><td>{{item.fecha_apertura || '—'}}</td><td>{{item.fecha_cierre || '—'}}</td><td>{{item.activa ? 'Activa' : 'Inactiva'}}</td><td class="actions">
        @if (!item.activa) { <button type="button" (click)="activar(item)">Activar</button> } @else { <button type="button" (click)="desactivar(item)">Cerrar</button> }
      </td></tr>} @empty {<tr><td colspan="6">No hay convocatorias.</td></tr>}</tbody></table></div>
    </section>`,
})
export class ConvocatoriasComponent implements OnInit {
  private service = inject(AdminConvocatoriasService);
  private fb = inject(FormBuilder);
  readonly convocatorias = signal<Convocatoria[]>([]);
  readonly error = signal('');
  protected readonly form = this.fb.nonNullable.group({ nombre: ['', Validators.required], anio: [new Date().getFullYear(), Validators.required] });
  ngOnInit() { this.cargar(); }
  cargar() { this.service.listConvocatorias().subscribe({ next: v => this.convocatorias.set(v), error: e => this.mensajeError(e) }); }
  crear() { if (this.form.invalid) return; this.service.createConvocatoria(this.form.getRawValue()).subscribe({ next: () => { this.form.reset({ nombre: '', anio: new Date().getFullYear() }); this.cargar(); }, error: e => this.mensajeError(e) }); }
  activar(item: Convocatoria) { if (!window.confirm(`¿Activar ${item.nombre}? La anterior convocatoria quedará inactiva.`)) return; this.service.activateConvocatoria(item.id).subscribe({ next: () => this.cargar(), error: e => this.mensajeError(e) }); }
  desactivar(item: Convocatoria) { if (!window.confirm(`¿Cerrar ${item.nombre}?`)) return; this.service.deactivateConvocatoria(item.id).subscribe({ next: () => this.cargar(), error: e => this.mensajeError(e) }); }
  mensajeError(response: any) { const detail = response?.error?.detail; this.error.set(typeof detail === 'string' ? detail : response?.status === 409 ? 'La operación no puede modificar una relación histórica.' : response?.status === 422 ? 'Los datos de la convocatoria no son válidos.' : 'No se pudo completar la operación.'); }
}
