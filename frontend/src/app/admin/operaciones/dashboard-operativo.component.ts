import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminOperationsService, DashboardData, DashboardFilters } from './admin-operations.service';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';

@Component({
  selector: 'app-dashboard-operativo',
  standalone: true,
  imports: [DatePipe, DecimalPipe, FormsModule, FeedbackStateComponent, PageHeaderComponent],
  styles: [`
    .filters { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)) auto; gap: 12px; align-items: end; }
    label { display: grid; gap: 4px; min-width: 0; margin: 0; font-weight: 700; color: var(--ink); }
    input { min-width: 0; min-height: 44px; border: 1px solid var(--admin-border); border-radius: 7px; padding: 6px 9px; font: inherit; }
    .metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
    .metric { padding: 16px; border-top: 3px solid var(--navy); }
    .metric h2 { margin: 3px 0 0; font-size: 1.8rem; }
    .metric p { margin: 0; }
    .tables { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
    table { width: 100%; border-collapse: collapse; }
    .table-wrap { min-width: 0; overflow-x: auto; }
    td { overflow-wrap: anywhere; }
    th, td { padding: 9px 7px; border-bottom: 1px solid var(--admin-border); text-align: left; }
    th { color: var(--muted); font-size: .82rem; }
    .numeric { text-align: right; font-variant-numeric: tabular-nums; }
    @media (max-width: 850px) { .filters, .metrics, .tables { grid-template-columns: 1fr 1fr; } }
    @media (max-width: 520px) { .filters, .metrics, .tables { grid-template-columns: 1fr; } }
  `],
  template: `
    <div class="admin-page">
      <app-page-header title="Operaciones administrativas"
        description="Indicadores filtrados de solicitudes, cupos, documentación y actividad." />
      <form class="admin-panel filters" (ngSubmit)="cargar()" aria-label="Filtros del tablero">
        <label>Convocatoria <input type="number" min="1" [(ngModel)]="filtros.convocatoria_id" name="convocatoria_id"></label>
        <label>Carrera <input type="number" min="1" [(ngModel)]="filtros.carrera_id" name="carrera_id"></label>
        <label>Bloque <input type="number" min="1" [(ngModel)]="filtros.bloque_id" name="bloque_id"></label>
        <label>Desde <input type="date" [(ngModel)]="filtros.desde" name="desde"></label>
        <label>Hasta <input type="date" [(ngModel)]="filtros.hasta" name="hasta"></label>
        <button class="button button-primary" type="submit">Aplicar filtros</button>
      </form>
      @if (loading()) { <app-feedback-state kind="loading" message="Cargando indicadores…" /> }
      @if (error()) { <app-feedback-state kind="error" [message]="error()" (retry)="cargar()" /> }
      @if (!loading() && !error() && data(); as dashboard) {
        @if (dashboard.total_solicitudes === 0) {
          <app-feedback-state kind="empty" message="No hay solicitudes para los filtros seleccionados." />
        } @else {
          <section class="metrics" aria-label="Métricas principales">
            <article class="admin-panel metric"><p class="muted">Solicitudes</p><h2>{{ dashboard.total_solicitudes | number }}</h2></article>
            <article class="admin-panel metric"><p class="muted">Documentos pendientes</p><h2>{{ dashboard.documentos.pendientes | number }}</h2></article>
            <article class="admin-panel metric"><p class="muted">Documentos observados</p><h2>{{ dashboard.documentos.observados | number }}</h2></article>
          </section>
          <div class="tables">
            <section class="admin-panel"><h2>Solicitudes por estado</h2>
              <div class="table-wrap" role="region" tabindex="0" aria-label="Solicitudes por estado"><table class="admin-table"><thead><tr><th>Estado</th><th class="numeric">Total</th></tr></thead><tbody>
                @for (row of dashboard.solicitudes_por_estado; track row.estado) {
                  <tr><td>{{ row.estado }}</td><td class="numeric">{{ row.total }}</td></tr>
                }
              </tbody></table></div>
            </section>
            <section class="admin-panel"><h2>Alumnos por carrera</h2>
              <div class="table-wrap" role="region" tabindex="0" aria-label="Alumnos por carrera"><table class="admin-table"><thead><tr><th>Carrera</th><th class="numeric">Total</th></tr></thead><tbody>
                @for (row of dashboard.alumnos_por_carrera; track row.carrera) {
                  <tr><td>{{ row.carrera }}</td><td class="numeric">{{ row.total }}</td></tr>
                }
              </tbody></table></div>
            </section>
            <section class="admin-panel"><h2>Ocupación de bloques</h2>
              <div class="table-wrap" role="region" tabindex="0" aria-label="Ocupación de bloques"><table class="admin-table"><thead><tr><th>Bloque</th><th class="numeric">Ocupadas</th><th class="numeric">Disponibles</th></tr></thead><tbody>
                @for (row of dashboard.ocupacion_bloques; track row.id) {
                  <tr><td>{{ row.bloque }}</td><td class="numeric">{{ row.ocupadas }}</td><td class="numeric">{{ row.disponibles }}</td></tr>
                }
              </tbody></table></div>
            </section>
            <section class="admin-panel"><h2>Confirmaciones diarias</h2>
              <div class="table-wrap" role="region" tabindex="0" aria-label="Confirmaciones diarias"><table class="admin-table"><thead><tr><th>Fecha</th><th class="numeric">Total</th></tr></thead><tbody>
                @for (row of dashboard.confirmaciones_diarias; track row.fecha) {
                  <tr><td>{{ row.fecha }}</td><td class="numeric">{{ row.total }}</td></tr>
                }
              </tbody></table></div>
            </section>
            <section class="admin-panel"><h2>Cambios administrativos recientes</h2>
              <div class="table-wrap" role="region" tabindex="0" aria-label="Cambios administrativos recientes"><table class="admin-table"><thead><tr><th>Acción</th><th>Fecha</th><th>Motivo</th></tr></thead><tbody>
                @for (row of dashboard.cambios_administrativos; track row.id) {
                  <tr><td>{{ row.accion }}</td><td>{{ row.created_at | date:'short' }}</td><td>{{ row.motivo || '—' }}</td></tr>
                }
              </tbody></table></div>
            </section>
          </div>
        }
      }
    </div>
  `,
})
export class DashboardOperativoComponent implements OnInit {
  private service = inject(AdminOperationsService);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly data = signal<DashboardData | null>(null);
  readonly filtros: DashboardFilters = {};

  ngOnInit() { this.cargar(); }

  cargar() {
    this.loading.set(true);
    this.error.set('');
    this.service.dashboard({ ...this.filtros }).subscribe({
      next: response => { this.data.set(response); this.loading.set(false); },
      error: () => { this.error.set('No se pudo cargar el tablero operativo.'); this.loading.set(false); },
    });
  }
}
