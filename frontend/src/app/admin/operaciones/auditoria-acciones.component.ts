import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminOperationsService, AuditEvent, AuditFilters } from './admin-operations.service';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';

@Component({
  selector: 'app-auditoria-acciones',
  standalone: true,
  imports: [DatePipe, FormsModule, FeedbackStateComponent, PageHeaderComponent],
  styles: [`
    .filters { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)) auto; gap: 12px; align-items: end; }
    .filter-field { display: grid; gap: 4px; min-width: 0; }
    label { margin: 0; font-weight: 700; }
    input { min-width: 0; min-height: 44px; border: 1px solid var(--admin-border); border-radius: 7px; padding: 6px 9px; font: inherit; }
    .table-wrap { min-width: 0; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; min-width: 850px; }
    th, td { padding: 9px 7px; border-bottom: 1px solid var(--admin-border); text-align: left; vertical-align: top; }
    td { overflow-wrap: anywhere; }
    th { color: var(--muted); font-size: .82rem; }
    .pager { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-top: 14px; }
    @media (max-width: 850px) { .filters { grid-template-columns: 1fr 1fr; } }
    @media (max-width: 520px) { .filters { grid-template-columns: 1fr; } }
  `],
  template: `
    <div class="admin-page">
      <app-page-header title="Auditoría de acciones"
        description="Registro de cambios administrativos, con valores anteriores y nuevos cuando están disponibles." />
      <form class="admin-panel filters" (ngSubmit)="cargar()" aria-label="Filtros de auditoría">
        <div class="filter-field"><label for="audit-entity">Entidad</label><input id="audit-entity" [(ngModel)]="filtros.entidad" name="entidad"></div>
        <div class="filter-field"><label for="audit-action">Acción</label><input id="audit-action" [(ngModel)]="filtros.accion" name="accion"></div>
        <div class="filter-field"><label for="audit-actor">Actor</label><input id="audit-actor" type="number" min="1" [(ngModel)]="filtros.actor_usuario_id" name="actor"></div>
        <div class="filter-field"><label for="audit-from">Desde</label><input id="audit-from" type="date" [(ngModel)]="filtros.desde" name="desde"></div>
        <div class="filter-field"><label for="audit-to">Hasta</label><input id="audit-to" type="date" [(ngModel)]="filtros.hasta" name="hasta"></div>
        <button class="button button-primary" type="submit">Aplicar filtros</button>
      </form>
      @if (loading()) { <app-feedback-state kind="loading" message="Cargando auditoría…" /> }
      @if (error()) { <app-feedback-state kind="error" [message]="error()" (retry)="cargar()" /> }
      @if (!loading() && !error()) {
        @if (events().length === 0) {
          <app-feedback-state kind="empty" message="No hay acciones para los filtros seleccionados." />
        } @else {
          <section class="admin-panel" aria-label="Acciones administrativas">
            <div class="table-wrap" role="region" tabindex="0" aria-label="Tabla de acciones administrativas">
            <table class="admin-table">
              <caption>Acciones administrativas registradas</caption>
              <thead><tr><th scope="col">Entidad</th><th scope="col">Acción</th><th scope="col">Actor</th><th scope="col">Fecha</th><th scope="col">Motivo</th><th scope="col">Anterior</th><th scope="col">Nuevo</th></tr></thead>
              <tbody>@for (event of events(); track event.id) {
                <tr><td>{{ event.entidad }} #{{ event.entidad_id }}</td><td>{{ event.accion }}</td>
                  <td>{{ event.actor_usuario_id }}</td><td>{{ event.created_at | date:'short' }}</td>
                  <td>{{ event.motivo || '—' }}</td><td>{{ event.valor_anterior || '—' }}</td><td>{{ event.valor_nuevo || '—' }}</td></tr>
              }</tbody>
            </table>
            </div>
            <div class="pager"><span>{{ total() }} acciones · Página {{ filtros.page || 1 }}</span>
              <span><button type="button" class="button button-ghost" [disabled]="(filtros.page || 1) <= 1" (click)="pagina(-1)">Anterior</button>
              <button type="button" class="button button-ghost" [disabled]="(filtros.page || 1) >= pages()" (click)="pagina(1)">Siguiente</button></span>
            </div>
          </section>
        }
      }
    </div>
  `,
})
export class AuditoriaAccionesComponent implements OnInit {
  private service = inject(AdminOperationsService);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly events = signal<AuditEvent[]>([]);
  readonly total = signal(0);
  readonly pages = signal(0);
  readonly filtros: AuditFilters = { page: 1, page_size: 25 };

  ngOnInit() { this.cargar(); }
  cargar() {
    this.loading.set(true); this.error.set('');
    this.service.auditoria({ ...this.filtros }).subscribe({
      next: response => {
        this.events.set(response.items); this.total.set(response.total); this.pages.set(response.pages); this.loading.set(false);
      },
      error: () => { this.error.set('No se pudo cargar la auditoría.'); this.loading.set(false); },
    });
  }
  pagina(delta: number) { this.filtros.page = Math.max(1, (this.filtros.page || 1) + delta); this.cargar(); }
}
