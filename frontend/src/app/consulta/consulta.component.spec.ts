import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { ConsultaComponent } from './consulta.component';

describe('ConsultaComponent', () => {
  let fixture: ComponentFixture<ConsultaComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ConsultaComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(ConsultaComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function completar(numero = 'FACE-2026-91001', dni = '30123456') {
    const componente = fixture.componentInstance;
    componente.form.setValue({ numero, dni });
  }

  it('no consulta con el formulario incompleto', () => {
    fixture.componentInstance.consultar();
    http.expectNone(r => r.url.includes('/consulta'));
  });

  it('muestra estado, observaciones y recorrido', () => {
    completar();
    fixture.componentInstance.consultar();
    const req = http.expectOne(r => r.url.endsWith('/consulta') && r.method === 'POST');
    expect(req.request.body).toEqual({ numero: 'FACE-2026-91001', dni: '30123456' });
    req.flush({
      numero: 'FACE-2026-91001', estado: 'PENDIENTE_ALUMNO',
      estado_etiqueta: 'Corrección pendiente', carrera: 'Contador Público',
      convocatoria: '2026', anio: 2026, tipo_ingresante: 'nuevo',
      fecha_presentacion: '2026-12-01T14:00:00',
      documentos_observados: [{ nombre: 'DNI', motivo: 'La foto está borrosa' }],
      historial: [{ estado_anterior: null, estado_nuevo: 'RECIBIDA',
        etiqueta: 'Solicitud recibida', descripcion: null,
        fecha: '2026-12-01T14:00:00', motivo: null, actor: 'Alumno' }],
    });
    fixture.detectChanges();
    const texto = fixture.nativeElement.textContent;
    expect(texto).toContain('Corrección pendiente');
    expect(texto).toContain('Contador Público');
    expect(texto).toContain('La foto está borrosa');
    expect(texto).toContain('Solicitud recibida');
    expect(fixture.nativeElement.querySelector('app-status-badge')).toBeTruthy();
  });

  it('expone encabezado, acción visible y feedback de error accesible', () => {
    expect(fixture.nativeElement.querySelector('app-page-header')).toBeTruthy();
    const button = fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(button.textContent).toContain('Consultar');
    expect(button.offsetHeight >= 44 || button.style.minHeight).toBeTruthy();

    completar('FACE-2026-00000');
    fixture.componentInstance.consultar();
    http.expectOne(r => r.url.endsWith('/consulta'))
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeTruthy();
  });

  it('muestra un estado vacío y reintenta la consulta desde el feedback', () => {
    expect(fixture.nativeElement.querySelector('.feedback-state--empty')).toBeTruthy();

    completar();
    fixture.componentInstance.consultar();
    http.expectOne(r => r.url.endsWith('/consulta'))
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('.feedback-state--error button') as HTMLButtonElement).click();
    expect(http.expectOne(r => r.url.endsWith('/consulta')).request.body)
      .toEqual({ numero: 'FACE-2026-91001', dni: '30123456' });
  });

  it('muestra un mensaje claro cuando no encuentra la solicitud', () => {
    completar('FACE-2026-00000');
    fixture.componentInstance.consultar();
    http.expectOne(r => r.url.endsWith('/consulta'))
      .flush({ detail: 'No encontramos una solicitud con esos datos.' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No encontramos una solicitud con esos datos.');
  });
});
