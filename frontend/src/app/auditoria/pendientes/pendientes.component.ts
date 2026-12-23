import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuditoriaService, SolicitudAuditoria } from '../auditoria.service';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { ResponsiveTableComponent } from '../../shared/responsive-table.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

@Component({
  selector: 'app-auditoria-pendientes',
  standalone: true,
  imports: [RouterLink, FeedbackStateComponent, PageHeaderComponent, ResponsiveTableComponent,
    StatusBadgeComponent],
  styles: [`
    .tabla-solicitudes { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; text-align: left; }
    th, td { padding: 10px 8px; border-bottom: 1px solid var(--line); }
    th { font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
    @media (max-width: 720px) {
      thead { display: none; }
      table, tbody, tr, td { display: block; width: 100%; }
      tr { border: 1px solid var(--line); border-radius: 10px; margin-bottom: 10px; padding: 6px 10px; }
      td { display: flex; justify-content: space-between; gap: 12px; border-bottom: 0; padding: 6px 0; }
      td::before { content: attr(data-label); font-weight: 700; color: var(--muted); }
    }
  `],
  template: `
    <div class="admin-page">
      <app-page-header title="Auditoría documental"
        description="Solicitudes en auditoría o reauditoría pendientes de resolución." />
      @if (cargando()) {
        <app-feedback-state kind="loading" message="Cargando solicitudes…" />
      } @else if (error()) {
        <app-feedback-state kind="error" [message]="error()" (retry)="cargar()" />
      } @else if (filas().length) {
        <app-responsive-table><div class="tabla-solicitudes admin-table-wrap">
        <table class="admin-table admin-table--stacked" aria-label="Solicitudes pendientes de auditoría">
          <thead>
            <tr>
              <th scope="col">Solicitud</th>
              <th scope="col">DNI</th>
              <th scope="col">Carrera</th>
              <th scope="col">Estado</th>
              <th scope="col">Acciones</th>
            </tr>
          </thead>
          <tbody>
            @for (fila of filas(); track fila.id) {
              <tr>
                <td data-label="Solicitud">{{ fila.numero }}</td>
                <td data-label="DNI">{{ fila.dni }}</td>
                <td data-label="Carrera">{{ fila.carrera }}</td>
                <td data-label="Estado"><app-status-badge [label]="fila.estado"
                  [variant]="fila.estado === 'EN_AUDITORIA' ? 'info' : 'warning'" /></td>
                <td data-label="Acciones">
                  <a class="button button-small" [routerLink]="['/admin/auditoria', fila.id]">Auditar</a>
                </td>
              </tr>
            }
          </tbody>
        </table>
        </div></app-responsive-table>
      } @else {
        <app-feedback-state kind="empty" message="No hay solicitudes pendientes de auditoría." />
      }
    </div>
  `,
})
export class PendientesComponent implements OnInit {
  private auditoria = inject(AuditoriaService);

  readonly filas = signal<SolicitudAuditoria[]>([]);
  readonly cargando = signal(true);
  readonly error = signal('');

  ngOnInit() { this.cargar(); }

  cargar() {
    this.cargando.set(true);
    this.error.set('');
    this.auditoria.solicitudes().subscribe({
      next: filas => {
        this.filas.set(filas.filter(f => f.estado === 'EN_AUDITORIA' || f.estado === 'EN_REAUDITORIA'));
        this.cargando.set(false);
      },
      error: () => {
        this.error.set('No se pudieron cargar las solicitudes.');
        this.cargando.set(false);
      },
    });
  }
}
