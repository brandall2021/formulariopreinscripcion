import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminOperationsService, AlumnoOperacionPage, AlumnoOperacionFilters } from './admin-operations.service';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';

@Component({
  selector: 'app-alumnos-operaciones',
  standalone: true,
  imports: [FormsModule, RouterLink, FeedbackStateComponent, PageHeaderComponent],
  template: `
    <div class="admin-page">
      <app-page-header title="Operaciones sobre alumnos"
        description="Buscá solicitudes y abrí la transferencia de bloque con permisos administrativos." />
      <form class="admin-panel filters" (ngSubmit)="cargar()" aria-label="Filtros de solicitudes">
        <label>Buscar <input [(ngModel)]="filtros.q" name="q" placeholder="DNI, nombre o número"></label>
        <label>Estado <input [(ngModel)]="filtros.estado" name="estado" placeholder="RECIBIDA"></label>
        <label>Desde <input type="date" [(ngModel)]="filtros.desde" name="desde"></label>
        <label>Hasta <input type="date" [(ngModel)]="filtros.hasta" name="hasta"></label>
        <button class="button button-primary" type="submit">Aplicar filtros</button>
      </form>
      @if (error()) { <app-feedback-state kind="error" [message]="error()" (retry)="cargar()" /> }
      @if (loading()) { <app-feedback-state kind="loading" message="Cargando solicitudes…" /> }
      @if (!loading() && !error() && page(); as datos) {
        @if (!datos.items.length) {
          <app-feedback-state kind="empty" message="No hay solicitudes para los filtros seleccionados." />
        } @else {
          <div class="admin-panel table-wrap" role="region" tabindex="0" aria-label="Solicitudes de alumnos">
            <table class="admin-table"><thead><tr><th>Alumno</th><th>DNI</th><th>Solicitud</th><th>Estado</th><th>Acción</th></tr></thead>
              <tbody>@for (item of datos.items; track item.solicitud.id) {
                <tr><td>{{ item.apellido }}, {{ item.nombres }}<small>{{ item.email }}</small></td>
                  <td>{{ item.dni }}</td><td>{{ item.solicitud.numero || item.solicitud.id }}</td>
                  <td>{{ item.solicitud.estado }}</td>
                  <td><a class="button button-secondary" [routerLink]="['/admin/operaciones/cambio-bloque', item.solicitud.id]">Cambiar bloque</a></td>
                </tr>
              }</tbody>
            </table>
          </div>
          <nav class="pages" aria-label="Paginación">
            <button class="button button-secondary" [disabled]="datos.page <= 1" (click)="irPagina(datos.page - 1)">Anterior</button>
            <span>Página {{ datos.page }} de {{ datos.pages || 1 }}</span>
            <button class="button button-secondary" [disabled]="datos.page >= datos.pages" (click)="irPagina(datos.page + 1)">Siguiente</button>
          </nav>
        }
      }
    </div>
  `,
  styles: [`
    .filters { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:12px; align-items:end }
    label { display:grid; gap:4px; min-width:0; margin:0; font-weight:700 } input { min-width:0; min-height:44px; padding:6px 8px; font:inherit }
    .table-wrap { min-width:0; overflow-x:auto; }
    table { width:100%; border-collapse:collapse } th,td { padding:10px 8px; border-bottom:1px solid var(--admin-border); text-align:left }
    td { overflow-wrap:anywhere; }
    small { display:block; color:var(--muted) } .pages { display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:12px; margin:0 }
    @media (max-width:800px) { .filters { grid-template-columns:repeat(2,minmax(0,1fr)) } }
    @media (max-width:520px) { .filters { grid-template-columns:minmax(0,1fr) } }
  `],
})
export class AlumnosOperacionesComponent implements OnInit {
  private service = inject(AdminOperationsService);
  readonly page = signal<AlumnoOperacionPage | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly filtros: AlumnoOperacionFilters = { page: 1, page_size: 25 };

  ngOnInit() { this.cargar(); }
  cargar() {
    if (this.filtros.desde && this.filtros.hasta && this.filtros.desde > this.filtros.hasta) {
      this.error.set('La fecha desde debe ser anterior o igual a la fecha hasta.'); return;
    }
    this.loading.set(true); this.error.set('');
    this.service.alumnos(this.filtros).subscribe({
      next: value => { this.page.set(value); this.loading.set(false); },
      error: err => { this.error.set(err?.error?.detail || 'No se pudo cargar la lista.'); this.loading.set(false); },
    });
  }
  irPagina(page: number) { this.filtros.page = page; this.cargar(); }
}
