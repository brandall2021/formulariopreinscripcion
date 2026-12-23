import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../core/api.service';
import { EventoTimeline, TimelineComponent } from '../shared/timeline/timeline.component';
import { FeedbackStateComponent } from '../shared/feedback-state.component';
import { PageHeaderComponent } from '../shared/page-header.component';
import { StatusBadgeComponent } from '../shared/status-badge.component';

export interface ConsultaResultado {
  numero: string;
  estado: string;
  estado_etiqueta: string;
  carrera: string | null;
  convocatoria: string | null;
  anio: number | null;
  tipo_ingresante: string;
  fecha_presentacion: string | null;
  documentos_observados: { nombre: string; motivo: string }[];
  historial: EventoTimeline[];
}

@Component({
  selector: 'app-consulta',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TimelineComponent, FeedbackStateComponent, PageHeaderComponent, StatusBadgeComponent],
  styles: [`
    :host { display: block; max-width: 820px; margin-inline: auto; }
    .intro { padding: clamp(24px, 5vw, 40px); border-radius: var(--radius);
      background: var(--navy); color: white; }
    .intro h1, .intro p { color: inherit; }
    .form-consulta { display: grid; gap: 12px; grid-template-columns: 1fr 1fr auto; align-items: end; }
    .form-consulta label { display: grid; gap: 6px; font-weight: 600; }
    .resultado { display: grid; gap: 16px; }
    .resultado .card { margin: 0; }
    dl { display: grid; grid-template-columns: minmax(140px, 200px) 1fr; gap: 8px 16px; margin: 0; }
    dt { font-weight: 600; color: var(--muted); }
    dd { margin: 0; overflow-wrap: anywhere; }
    .observaciones { padding-inline-start: 1.25rem; }
    .observaciones li { padding-block: 6px; overflow-wrap: anywhere; }
    @media (max-width: 720px) {
      .form-consulta { grid-template-columns: 1fr; }
      dl { grid-template-columns: 1fr; }
    }
  `],
  template: `
    <div class="stack">
         <app-page-header class="intro" title="Consultá tu preinscripción"
           description="Ingresá el número de solicitud y tu DNI para ver el estado del trámite. No necesitás iniciar sesión." />

      <form class="card form-consulta" [formGroup]="form" (ngSubmit)="consultar()">
        <label for="numero">Número de solicitud (obligatorio)
          <input id="numero" formControlName="numero" autocomplete="off" placeholder="FACE-2026-00001">
        </label>
        <label for="dni">DNI (obligatorio)
          <input id="dni" formControlName="dni" inputmode="numeric" autocomplete="off" placeholder="30123456">
        </label>
        <button type="submit" [disabled]="form.invalid || buscando">
          {{ buscando ? 'Consultando…' : 'Consultar' }}
        </button>
      </form>

       @if (buscando) { <app-feedback-state kind="loading" message="Consultando tu solicitud…" /> }
       @if (error) { <app-feedback-state kind="error" [message]="error" (retry)="consultar()" /> }
       @if (!resultado && !buscando && !error) {
         <app-feedback-state kind="empty" message="Ingresá tu número de solicitud y DNI para consultar el estado." />
       }

      @if (resultado; as data) {
        <section class="resultado" aria-labelledby="resultado-titulo">
          <h2 id="resultado-titulo">Solicitud {{ data.numero }}</h2>
          <article class="card">
             <app-status-badge [label]="data.estado_etiqueta" variant="info" />
            <dl>
              <dt>Carrera</dt><dd>{{ data.carrera || '-' }}</dd>
              <dt>Convocatoria</dt>
              <dd>{{ data.convocatoria || '-' }}{{ data.anio ? ' (' + data.anio + ')' : '' }}</dd>
              @if (data.fecha_presentacion) {
                <dt>Fecha de presentación</dt><dd>{{ fecha(data.fecha_presentacion) }}</dd>
              }
            </dl>
          </article>

          @if (data.documentos_observados.length) {
            <article class="card">
              <h3>Documentación a corregir</h3>
              <ul class="observaciones">
                @for (obs of data.documentos_observados; track $index) {
                  <li><strong>{{ obs.nombre }}</strong>: {{ obs.motivo }}</li>
                }
              </ul>
            </article>
          }

          <article class="card">
            <h3>Recorrido de la solicitud</h3>
            <app-timeline [eventos]="data.historial" />
          </article>

          <p class="muted">
            Para subir documentación o corregir observaciones necesitás
            <a routerLink="/login">ingresar con tu correo</a>.
          </p>
        </section>
      }
    </div>
  `,
})
export class ConsultaComponent {
  private api = inject(ApiService);
  private fb = inject(FormBuilder);
  private formato = new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'medium', timeZone: 'America/Argentina/Buenos_Aires',
  });

  form = this.fb.nonNullable.group({
    numero: ['', [Validators.required, Validators.maxLength(30)]],
    dni: ['', [Validators.required, Validators.pattern(/^[\d.\s]{6,12}$/)]],
  });
  resultado: ConsultaResultado | null = null;
  buscando = false;
  error = '';

  fecha(valor: string): string {
    const fecha = new Date(valor);
    return Number.isNaN(fecha.getTime()) ? valor : this.formato.format(fecha);
  }

  consultar() {
    if (this.form.invalid || this.buscando) return;
    this.buscando = true;
    this.error = '';
    this.resultado = null;
    this.api.post<ConsultaResultado>('/consulta', this.form.getRawValue()).subscribe({
      next: data => { this.resultado = data; this.buscando = false; },
      error: ({ status }) => {
        this.error = status === 404
          ? 'No encontramos una solicitud con esos datos. Revisá el número y el DNI.'
          : 'No pudimos consultar la solicitud. Intentá nuevamente en unos minutos.';
        this.buscando = false;
      },
    });
  }
}
