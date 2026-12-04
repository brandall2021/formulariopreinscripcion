import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EventoTimeline, TimelineComponent } from './timeline.component';

describe('TimelineComponent', () => {
  let fixture: ComponentFixture<TimelineComponent>;

  const eventos: EventoTimeline[] = [
    { estado_anterior: null, estado_nuevo: 'RECIBIDA', etiqueta: 'Solicitud recibida',
      descripcion: 'Recibimos la preinscripción.', fecha: '2026-12-01T14:00:00',
      motivo: null, actor: 'Alumno' },
    { estado_anterior: 'RECIBIDA', estado_nuevo: 'PENDIENTE_ALUMNO', etiqueta: 'Corrección pendiente',
      descripcion: 'La solicitud espera la corrección del alumno.', fecha: '2026-12-02T10:30:00',
      motivo: 'La foto está borrosa', actor: 'Equipo de admisión' },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TimelineComponent] }).compileComponents();
    fixture = TestBed.createComponent(TimelineComponent);
    fixture.componentRef.setInput('eventos', eventos);
    fixture.detectChanges();
  });

  it('muestra los eventos en orden con motivo y fecha', () => {
    const items = fixture.nativeElement.querySelectorAll('li.evento');
    expect(items.length).toBe(2);
    expect(items[0].textContent).toContain('Solicitud recibida');
    expect(items[1].textContent).toContain('Corrección pendiente');
    expect(items[1].textContent).toContain('La foto está borrosa');
    expect(items[1].textContent).toContain('2026');
  });

  it('marca el último evento como actual', () => {
    const items = fixture.nativeElement.querySelectorAll('li.evento');
    expect(items[0].classList).not.toContain('actual');
    expect(items[1].classList).toContain('actual');
  });

  it('muestra un mensaje cuando no hay eventos', () => {
    fixture.componentRef.setInput('eventos', []);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Todavía no hay eventos registrados.');
  });
});
