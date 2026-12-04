import { Component, Input } from '@angular/core';

export interface EventoTimeline {
  estado_anterior: string | null;
  estado_nuevo: string;
  etiqueta: string;
  descripcion: string | null;
  fecha: string;
  motivo: string | null;
  actor: string;
}

@Component({
  selector: 'app-timeline',
  standalone: true,
  styles: [`
    .timeline { list-style: none; margin: 0; padding: 0; display: grid; gap: 0; }
    .evento { display: grid; grid-template-columns: 24px 1fr; gap: 12px; padding-bottom: 20px; position: relative; }
    .evento:not(:last-child)::before { content: ''; position: absolute; left: 11px; top: 20px; bottom: 0;
      width: 2px; background: var(--line); }
    .punto { width: 12px; height: 12px; margin-top: 5px; border-radius: 50%; background: var(--navy);
      border: 3px solid white; box-shadow: 0 0 0 2px var(--navy); }
    .evento.actual .punto { background: var(--red); box-shadow: 0 0 0 2px var(--red); }
    .contenido p { margin: 0 0 2px; }
    .titulo { font-weight: 650; color: var(--navy); }
    .motivo { border-left: 3px solid var(--gold); padding-left: 10px; margin-top: 6px !important; }
    .fecha { font-size: .85rem; color: var(--muted); }
    .vacio { color: var(--muted); }
  `],
  template: `
    <ol class="timeline">
      @for (evento of eventos; track $index) {
        <li class="evento" [class.actual]="$last">
          <span class="punto" aria-hidden="true"></span>
          <div class="contenido">
            <p class="titulo">{{ evento.etiqueta }}</p>
            @if (evento.descripcion) { <p class="muted">{{ evento.descripcion }}</p> }
            @if (evento.motivo) { <p class="motivo">{{ evento.motivo }}</p> }
            <p class="fecha">{{ fecha(evento.fecha) }}</p>
          </div>
        </li>
      } @empty {
        <li class="vacio">Todavía no hay eventos registrados.</li>
      }
    </ol>
  `,
})
export class TimelineComponent {
  @Input({ required: true }) eventos: EventoTimeline[] = [];

  private formato = new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires',
  });

  fecha(valor: string): string {
    const fecha = new Date(valor);
    return Number.isNaN(fecha.getTime()) ? valor : this.formato.format(fecha);
  }
}
