import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AdminOperationsService } from './admin-operations.service';
import { AdminConvocatoriasService, Bloque } from '../convocatorias/admin-convocatorias.service';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';

@Component({
  selector: 'app-cambio-bloque',
  standalone: true,
  imports: [FormsModule, RouterLink, FeedbackStateComponent, PageHeaderComponent],
  template: `
    <div class="admin-page">
      <app-page-header title="Cambio de bloque" description="La transferencia valida cupo, convocatoria, carrera y motivo antes de confirmar." />
      <a class="button button-ghost volver" routerLink="/admin/operaciones/alumnos">← Volver a operaciones</a>
      @if (loading()) { <app-feedback-state kind="loading" message="Cargando bloques…" /> }
      @if (error()) { <app-feedback-state kind="error" [message]="error()" (retry)="cargar()" /> }
      @if (!loading() && !error()) {
        <form class="admin-panel form" (ngSubmit)="guardar()">
          <label>Bloque destino
            <select [ngModel]="bloqueNuevoId" (ngModelChange)="seleccionarBloque($event)"
              name="bloqueNuevoId" required>
              <option [ngValue]="null">Seleccioná un bloque</option>
              @for (bloque of bloques(); track bloque.id) {
                <option [ngValue]="bloque.id">{{ bloque.nombre }} · cupo inicial {{ bloque.cupo_inicial }}</option>
              }
            </select>
          </label>
          @if (capacidad() !== null) {
            <p [class.alerta]="capacidad() === 0">
              {{ capacidad() === 0 ? 'El bloque no tiene cupo disponible.' : 'Cupos disponibles: ' + capacidad() }}
            </p>
          }
          <label>Motivo <textarea [(ngModel)]="motivo" name="motivo" required minlength="1" rows="4"></textarea></label>
          @if (aviso()) { <p role="alert">{{ aviso() }}</p> }
          <button class="button button-primary" type="submit"
            [disabled]="guardando() || !bloqueNuevoId || !motivo.trim() || capacidad() === 0">
            {{ guardando() ? 'Guardando…' : 'Confirmar transferencia' }}
          </button>
        </form>
      }
    </div>
  `,
  styles: [`
    .volver { justify-self:start; }
    .form { width:100%; max-width:620px; display:grid; gap:16px; margin:0 } label { display:grid; gap:5px; min-width:0; margin:0; font-weight:700 }
    select,textarea { min-width:0; max-width:100%; font:inherit; padding:9px; border:1px solid var(--admin-border); border-radius:6px }
    .alerta { color:#8a0f19; font-weight:650 }
  `],
})
export class CambioBloqueComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private service = inject(AdminOperationsService);
  private bloquesService = inject(AdminConvocatoriasService);
  readonly bloques = signal<Bloque[]>([]);
  readonly loading = signal(true);
  readonly guardando = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly capacidad = signal<number | null>(null);
  readonly solicitudId = Number(this.route.snapshot.paramMap.get('id'));
  bloqueNuevoId: number | null = null;
  motivo = '';
  ngOnInit() { this.cargar(); }
  cargar() {
    this.loading.set(true); this.error.set('');
    this.bloquesService.listBloques().subscribe({
      next: value => { this.bloques.set(value); this.loading.set(false); },
      error: () => { this.error.set('No se pudieron cargar los bloques.'); this.loading.set(false); },
    });
  }
  seleccionarBloque(id: number | null) {
    this.bloqueNuevoId = id;
    this.capacidad.set(null);
    if (id) this.bloquesService.occupancy(id).subscribe({
      next: value => this.capacidad.set(value.disponibles),
      error: () => this.capacidad.set(null),
    });
  }
  guardar() {
    if (!this.bloqueNuevoId || !this.motivo.trim()) { this.aviso.set('Seleccioná un bloque y escribí un motivo.'); return; }
    this.guardando.set(true); this.aviso.set('');
    this.service.transferir(this.solicitudId, this.bloqueNuevoId, this.motivo.trim()).subscribe({
      next: () => { this.aviso.set('Transferencia realizada.'); this.guardando.set(false); },
      error: err => { this.aviso.set(err?.error?.detail || 'No se pudo realizar la transferencia.'); this.guardando.set(false); },
    });
  }
}
