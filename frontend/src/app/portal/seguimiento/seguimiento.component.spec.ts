import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { SeguimientoComponent } from './seguimiento.component';

describe('SeguimientoComponent', () => {
  let fixture: ComponentFixture<SeguimientoComponent>;
  let http: HttpTestingController;

  const solicitud = { id: 7, numero: 'FACE-2026-00007', estado: 'RECIBIDA', version: 1 };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SeguimientoComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '7' } } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SeguimientoComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/solicitudes/7')).flush(solicitud);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/documentos-observados')).flush([]);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/historial')).flush([
      { estado_anterior: null, estado_nuevo: 'RECIBIDA', etiqueta: 'Solicitud recibida',
        descripcion: null, fecha: '2026-12-01T14:00:00', motivo: null, actor: 'Alumno' },
    ]);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('muestra el recorrido de la solicitud', () => {
    expect(fixture.nativeElement.textContent).toContain('Recorrido de tu solicitud');
    expect(fixture.nativeElement.textContent).toContain('Solicitud recibida');
  });

  it('muestra el estado de carga mientras consulta la solicitud', () => {
    fixture.componentInstance.cargar();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Consultando tu preinscripción');
    http.expectOne(r => r.url.endsWith('/solicitudes/7')).flush(solicitud);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/documentos-observados')).flush([]);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/historial')).flush([]);
  });

  it('muestra eventos públicos en el orden recibido por fecha', () => {
    fixture.componentInstance.cargar();
    http.expectOne(r => r.url.endsWith('/solicitudes/7')).flush(solicitud);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/documentos-observados')).flush([]);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/historial')).flush([
      { id: 1, tipo: 'CREACION_SOLICITUD', estado_anterior: null,
        estado_nuevo: 'CREACION_SOLICITUD', etiqueta: 'Solicitud creada',
        descripcion: 'Se creó la solicitud.', fecha: '2026-12-01T10:00:00',
        motivo: null, actor: 'Sistema' },
      { id: 2, tipo: 'NOTIFICACION', estado_anterior: null,
        estado_nuevo: 'NOTIFICACION', etiqueta: 'Notificación enviada',
        descripcion: 'Se envió una notificación.', fecha: '2026-12-02T10:00:00',
        motivo: null, actor: 'Sistema' },
    ]);
    fixture.detectChanges();

    const texto = fixture.nativeElement.textContent as string;
    expect(texto.indexOf('Solicitud creada')).toBeLessThan(texto.indexOf('Notificación enviada'));
  });

  it('muestra error recuperable cuando falla el historial', () => {
    fixture.componentInstance.cargar();
    http.expectOne(r => r.url.endsWith('/solicitudes/7')).flush(solicitud);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/documentos-observados')).flush([]);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/historial'))
      .flush({ detail: 'fallo' }, { status: 503, statusText: 'Service unavailable' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent)
      .toContain('No pudimos cargar el recorrido de tu solicitud');
  });

  it('muestra un estado vacío cuando todavía no hay eventos', () => {
    fixture.componentInstance.cargar();
    http.expectOne(r => r.url.endsWith('/solicitudes/7')).flush(solicitud);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/documentos-observados')).flush([]);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/historial')).flush([]);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Recorrido de tu solicitud');
    expect(fixture.nativeElement.textContent).toContain('Todavía no hay eventos registrados');
  });

  it('descarga el comprobante cuando la solicitud fue presentada', () => {
    const boton: HTMLButtonElement = [...fixture.nativeElement.querySelectorAll('button')]
      .find((b: HTMLButtonElement) => b.textContent!.includes('comprobante'))!;
    expect(boton).toBeTruthy();
    boton.click();
    const req = http.expectOne(r => r.url.endsWith('/solicitudes/7/comprobante'));
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.descargandoComprobante).toBeFalse();
  });

  it('no ofrece comprobante en borrador', () => {
    fixture.componentInstance.solicitud = { ...solicitud, estado: 'BORRADOR' } as never;
    fixture.detectChanges();
    const textos = [...fixture.nativeElement.querySelectorAll('button')].map((b: HTMLElement) => b.textContent);
    expect(textos.some((t: string | null) => t?.includes('comprobante'))).toBeFalse();
  });

  it('muestra el bloque confirmado y todos sus horarios', () => {
    fixture.componentInstance.cargar();
    http.expectOne(r => r.url.endsWith('/solicitudes/7')).flush({
      ...solicitud, bloque: 'Bloque mañana', bloque_id: 8, horarios: [
        { materia: 'Álgebra', dia_semana: 1, hora_inicio: '08:00:00', hora_fin: '10:00:00' },
        { materia: 'Historia', dia_semana: 3, hora_inicio: '10:00:00', hora_fin: '12:00:00' },
      ],
    });
    http.expectOne(r => r.url.endsWith('/solicitudes/7/documentos-observados')).flush([]);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/historial')).flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Bloque confirmado: Bloque mañana');
    expect(fixture.nativeElement.textContent).toContain('Álgebra');
    expect(fixture.nativeElement.textContent).toContain('Historia');
  });

  it('distingue los archivos de un mismo requisito al descargar', () => {
    fixture.componentInstance.cargar();
    http.expectOne(r => r.url.endsWith('/solicitudes/7')).flush({ ...solicitud, estado: 'DOCUMENTACION_APROBADA' });
    http.expectOne(r => r.url.endsWith('/solicitudes/7/documentos-observados')).flush([]);
    http.expectOne(r => r.url.endsWith('/solicitudes/7/historial')).flush([]);
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/solicitudes/7/detalle-alumno')).flush({
      solicitud: { ...solicitud, estado: 'DOCUMENTACION_APROBADA' },
      alumno: { apellido: 'Paz', nombres: 'Ana', dni: '30123456', email: null, celular: null },
      documentos: [
        { documento_id: 11, tipo_documento_id: 3, orden: 1, nombre: 'DNI', estado: 'APROBADO',
          version_vigente: 1, object_key: 'frente.pdf', mime: 'application/pdf' },
        { documento_id: 12, tipo_documento_id: 3, orden: 2, nombre: 'DNI', estado: 'APROBADO',
          version_vigente: 1, object_key: 'dorso.pdf', mime: 'application/pdf' },
      ],
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Archivo 1');
    expect(fixture.nativeElement.textContent).toContain('Archivo 2');
    const botones = [...fixture.nativeElement.querySelectorAll('button')].filter(
      (button: HTMLButtonElement) => button.textContent!.includes('Descargar archivo'));
    expect(botones.length).toBe(2);
    (botones[1] as HTMLButtonElement).click();
    http.expectOne(r => r.url.endsWith('/documentos/12/download-url')).flush({ url: 'https://example.org/doc', expires_in: 60 });
  });
});
