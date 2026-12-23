import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { FeedbackStateComponent } from '../../shared/feedback-state.component';
import { PageHeaderComponent } from '../../shared/page-header.component';

interface PorCarrera {
  carrera: string;
  total: number;
}

interface Resumen {
  total: number;
  notificaciones_enviadas: number;
  notificaciones_fallidas: number;
  por_estado: Record<string, number>;
  por_carrera: PorCarrera[];
}

interface Segmento {
  estado: string;
  etiqueta: string;
  total: number;
  porcentaje: number;
  color: string;
  dasharray: string;
  dashoffset: number;
}

const ETIQUETAS: Record<string, string> = {
  BORRADOR: 'Borrador',
  EN_AUDITORIA: 'En auditoría',
  EN_REAUDITORIA: 'En reauditoría',
  OBSERVADA: 'Observada',
  PENDIENTE_ALUMNO: 'Pendiente del alumno',
  DOCUMENTACION_APROBADA: 'Documentación aprobada',
  FINALIZADA: 'Finalizada',
  RECHAZADA: 'Rechazada',
};

const COLORES: Record<string, string> = {
  BORRADOR: '#8a94a6',
  EN_AUDITORIA: '#1f3763',
  EN_REAUDITORIA: '#3d5a8c',
  OBSERVADA: '#d9a928',
  PENDIENTE_ALUMNO: '#c08e14',
  DOCUMENTACION_APROBADA: '#2f7d5c',
  FINALIZADA: '#14532d',
  RECHAZADA: '#e30613',
};

const CIRCUNFERENCIA = 2 * Math.PI * 40;

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [DecimalPipe, PageHeaderComponent, FeedbackStateComponent],
  styles: [`
    .graficos { display: grid; gap: 18px; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); }
    .torta { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
    .torta svg { width: 180px; height: 180px; flex: none; }
    .leyenda { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
    .leyenda li { display: flex; align-items: center; gap: 8px; }
    .leyenda li span:not(.punto) { min-width: 0; overflow-wrap: anywhere; }
    .punto { width: 12px; height: 12px; border-radius: 50%; flex: none; }
    .admin-kpi-strip {
      display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
      overflow: hidden; border: 1px solid var(--admin-border);
      border-radius: var(--admin-radius); background: var(--admin-panel);
      box-shadow: var(--admin-shadow);
    }
    .admin-kpi {
      min-width: 0; padding: 16px; border-right: 1px solid var(--admin-border);
      border-top: 3px solid transparent;
    }
    .admin-kpi:last-child { border-right: 0; }
    .admin-kpi p { margin: 0 0 4px; }
    .admin-kpi h2 { margin: 0; font-size: clamp(1.4rem, 2.4vw, 2rem); font-variant-numeric: tabular-nums; }
    .admin-kpi .muted { margin-top: 4px; font-size: .88rem; }
    .admin-kpi--total { border-top-color: var(--red); }
    .admin-kpi--alert { border-top-color: var(--gold); }
    .barras { display: grid; gap: 10px; }
    .barra { display: grid; grid-template-columns: minmax(120px, 1fr) 3fr auto; gap: 10px; align-items: center; }
    .barra-nombre { overflow-wrap: anywhere; }
    .barra-pista { background: #e8ebf1; border-radius: 999px; height: 14px; }
    .barra-valor { background: #1f3763; border-radius: 999px; height: 100%; min-width: 4px; }
    .barra-total { font-weight: 700; font-variant-numeric: tabular-nums; }
    @media (max-width: 900px) { .admin-kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 520px) {
      .graficos { grid-template-columns: minmax(0, 1fr); }
      .barra { grid-template-columns: minmax(0, 1fr) auto; }
      .barra-pista { grid-column: 1 / -1; grid-row: 2; }
    }
  `],
  template: `
    <div class="admin-page">
       <app-page-header title="Tablero FACE" description="Una vista rápida del estado de las preinscripciones." />
       @if (loading()) { <app-feedback-state kind="loading" message="Cargando indicadores…" /> }
       @if (error()) {
         <app-feedback-state kind="error" [message]="error()" (retry)="cargar()" />
      }
      @if (!loading() && !error()) {
        <div class="admin-kpi-strip" aria-label="Indicadores de administración">
          <article class="admin-kpi admin-kpi--total">
            <p class="muted">Total</p><h2>{{ resumen().total }}</h2><p class="muted">solicitudes registradas</p>
          </article>
          <article class="admin-kpi">
            <p class="muted">Correos enviados</p><h2>{{ resumen().notificaciones_enviadas }}</h2>
            <p class="muted">notificaciones entregadas</p>
          </article>
          <article class="admin-kpi admin-kpi--alert">
            <p class="muted">Correos fallidos</p><h2>{{ resumen().notificaciones_fallidas }}</h2>
            <p class="muted">requieren atención</p>
          </article>
          <article class="admin-kpi">
            <p class="muted">Carreras con inscripciones</p><h2>{{ resumen().por_carrera.length }}</h2>
            <p class="muted">en el período</p>
          </article>
        </div>

        <div class="graficos">
          <section class="admin-panel" aria-labelledby="grafico-estados">
            <h2 id="grafico-estados">Solicitudes por estado</h2>
            @if (segmentos().length) {
              <div class="torta">
                <svg viewBox="0 0 100 100" role="img" [attr.aria-label]="resumenEstados()">
                  <title>{{ resumenEstados() }}</title>
                  <circle cx="50" cy="50" r="40" fill="none" stroke="#e8ebf1" stroke-width="18" />
                  @for (segmento of segmentos(); track segmento.estado) {
                    <circle cx="50" cy="50" r="40" fill="none" [attr.stroke]="segmento.color"
                            stroke-width="18" [attr.stroke-dasharray]="segmento.dasharray"
                            [attr.stroke-dashoffset]="segmento.dashoffset"
                            transform="rotate(-90 50 50)" />
                  }
                </svg>
                <ul class="leyenda">
                  @for (segmento of segmentos(); track segmento.estado) {
                    <li>
                      <span class="punto" [style.background]="segmento.color" aria-hidden="true"></span>
                      <span>{{ segmento.etiqueta }}: <strong>{{ segmento.total }}</strong>
                        ({{ segmento.porcentaje | number: '1.0-0' }}%)</span>
                    </li>
                  }
                </ul>
              </div>
            } @else {
              <p>No hay solicitudes todavía.</p>
            }
          </section>

          <section class="admin-panel" aria-labelledby="grafico-carreras">
            <h2 id="grafico-carreras">Solicitudes por carrera</h2>
            @if (resumen().por_carrera.length) {
              <div class="barras">
                @for (fila of resumen().por_carrera; track fila.carrera) {
                  <div class="barra">
                    <span class="barra-nombre">{{ fila.carrera }}</span>
                    <span class="barra-pista" role="img"
                          [attr.aria-label]="fila.carrera + ': ' + fila.total + ' solicitudes'">
                      <span class="barra-valor" [style.width.%]="porcentajeCarrera(fila.total)"></span>
                    </span>
                    <span class="barra-total">{{ fila.total }}</span>
                  </div>
                }
              </div>
            } @else {
              <p>No hay carreras con inscripciones.</p>
            }
          </section>
        </div>
      }
    </div>
  `,
})
export class DashboardComponent implements OnInit {
  private api = inject(ApiService);

  readonly resumen = signal<Resumen>({
    total: 0, notificaciones_enviadas: 0, notificaciones_fallidas: 0,
    por_estado: {}, por_carrera: [],
  });
  readonly loading = signal(true);
  readonly error = signal('');

  readonly segmentos = computed<Segmento[]>(() => {
    const estados = Object.entries(this.resumen().por_estado)
      .sort((a, b) => b[1] - a[1]);
    const total = estados.reduce((suma, [, cantidad]) => suma + cantidad, 0);
    let acumulado = 0;
    return estados.map(([estado, cantidad]) => {
      const largo = total ? (cantidad / total) * CIRCUNFERENCIA : 0;
      const segmento: Segmento = {
        estado,
        etiqueta: ETIQUETAS[estado] ?? estado,
        total: cantidad,
        porcentaje: total ? (cantidad / total) * 100 : 0,
        color: COLORES[estado] ?? '#6b7280',
        dasharray: `${largo} ${CIRCUNFERENCIA - largo}`,
        dashoffset: -acumulado,
      };
      acumulado += largo;
      return segmento;
    });
  });

  readonly resumenEstados = computed(() =>
    'Distribución por estado: ' + this.segmentos()
      .map(segmento => `${segmento.etiqueta} ${segmento.total} (${segmento.porcentaje.toFixed(0)}%)`)
      .join('; ') + '.');

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.loading.set(true);
    this.error.set('');
    this.api.get<Resumen>('/reportes/resumen').subscribe({
      next: data => {
        this.resumen.set({ ...data, por_carrera: data.por_carrera ?? [] });
        this.loading.set(false);
      },
      error: () => {
        this.error.set('No se pudo cargar el tablero.');
        this.loading.set(false);
      },
    });
  }

  porcentajeCarrera(total: number) {
    const maximo = Math.max(...this.resumen().por_carrera.map(fila => fila.total), 0);
    return maximo ? (total / maximo) * 100 : 0;
  }
}
