import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { DetalleComponent } from './detalle.component';
import { expectNarrowAdminPage } from '../../admin/operaciones/admin-page-viewport.helper.spec';

describe('DetalleComponent', () => {
  let fixture: ComponentFixture<DetalleComponent>;
  let httpMock: HttpTestingController;
  const base = environment.apiUrl;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DetalleComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: '2' }) } } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(DetalleComponent);
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  function cargarSolicitud(estado = 'EN_REAUDITORIA') {
    httpMock.expectOne(`${base}/auditorias/solicitudes`).flush([
       { id: 2, numero: 'FACE-2', dni: '222', carrera: 'B', estado,
         bloque: 'Turno mañana',
         horarios: [{ materia: 'Matemática', dia_semana: 1,
           hora_inicio: '08:00:00', hora_fin: '10:00:00' }] },
    ]);
    fixture.detectChanges();
    return httpMock.expectOne(`${base}/auditorias/solicitudes/2/documentos`);
  }

  it('abre la vista previa PDF accesible dentro del ancho administrativo angosto', () => {
    cargarSolicitud('EN_AUDITORIA').flush([
      { documento_id: 11, version: 1, estado: 'EN_REVISION', object_key: null, observaciones: [] },
    ]);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const open = Array.from(host.querySelectorAll('button')).find(button => button.textContent?.includes('Ver archivo'))!;
    open.click();
    const request = httpMock.expectOne(`${base}/documentos/11/archivo`);
    expect(request.request.method).toBe('GET');
    request.flush(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    fixture.detectChanges();
    const preview = host.querySelector('iframe[title="Vista previa del documento 11"]') as HTMLIFrameElement;
    expect(preview).toBeTruthy();
    expect(preview.src).toMatch(/^blob:/);
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expectNarrowAdminPage(host, { onViewport: width => {
      const page = host.querySelector('.admin-page') as HTMLElement;
      const rect = preview.getBoundingClientRect();
      expect(preview.ownerDocument.defaultView!.getComputedStyle(preview).visibility).toBe('visible');
      expect(rect.width).withContext(`${width}px PDF width`).toBeGreaterThan(0);
      expect(rect.height).withContext(`${width}px PDF height`).toBeGreaterThan(0);
      expect(rect.left).toBeGreaterThanOrEqual(page.getBoundingClientRect().left - 1);
      expect(rect.right).toBeLessThanOrEqual(page.getBoundingClientRect().right + 1);
      expect(host.querySelector('.vista button')?.textContent).toContain('Cerrar vista previa');
    }});
  });

  it('separa la decisión y mantiene visibles sus controles en un ancho angosto', () => {
    fixture.nativeElement.classList.add('admin-content');
    fixture.nativeElement.style.cssText = 'display:block;width:390px';
    cargarSolicitud('EN_AUDITORIA').flush([
      { documento_id: 11, version: 1, estado: 'EN_REVISION', object_key: null, observaciones: [] },
    ]);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const decision = host.querySelector('.decision') as HTMLElement;
    expect(getComputedStyle(decision).display).toBe('grid');
    expect(decision.querySelector('textarea')).toBeTruthy();
    expect(decision.textContent).toContain('Aprobar');
    expect(decision.textContent).toContain('Observar documento');
    expect(decision.textContent).toContain('Rechazar documento');
    expect(host.textContent).toContain('Ver archivo');
    const approve = decision.querySelector('button') as HTMLButtonElement;
    expect(approve.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    approve.focus();
    expect(document.activeElement).toBe(approve);
    expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth);
  });

  it('en reauditoría solo exige y muestra documentos pendientes', () => {
    cargarSolicitud().flush([
      { documento_id: 21, version: 1, estado: 'APROBADO', object_key: null, observaciones: [] },
      { documento_id: 22, version: 2, estado: 'EN_REVISION', object_key: null,
        observaciones: ['Sigue ilegible'] },
    ]);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    expect(component.pendientes().map(doc => doc.documento_id)).toEqual([22]);
    expect(component.puedeRegistrar()).toBeFalse();
    expect(fixture.nativeElement.querySelector('.admin-page')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('header.admin-page-header h1.admin-page-title'))
      .toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-status-badge')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.admin-panel')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Bloque seleccionado: Turno mañana');
    expect(fixture.nativeElement.textContent).toContain('Matemática');

    component.aprobar(component.pendientes()[0]);
    expect(component.puedeRegistrar()).toBeTrue();
  });

  it('registra un único lote con todas las decisiones y vuelve a pendientes', () => {
    cargarSolicitud('EN_AUDITORIA').flush([
      { documento_id: 11, version: 1, estado: 'EN_REVISION', object_key: null, observaciones: [] },
      { documento_id: 12, version: 2, estado: 'EN_REVISION', object_key: null, observaciones: [] },
    ]);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);

    component.aprobar(component.pendientes()[0]);
    component.setMotivo(component.pendientes()[1], 'Ilegible');
    component.observar(component.pendientes()[1]);
    expect(component.puedeRegistrar()).toBeTrue();

    component.registrar();
    const post = httpMock.expectOne(`${base}/auditorias/solicitudes/2`);
    expect(post.request.method).toBe('POST');
    expect(post.request.body.decisiones).toEqual([
      { documento_id: 11, version: 1, resultado: 'APROBADO' },
      { documento_id: 12, version: 2, resultado: 'OBSERVADO', motivo: 'Ilegible' },
    ]);
    post.flush({});
    expect(router.navigate).toHaveBeenCalledWith(['/admin/auditoria/pendientes']);
  });

  it('muestra un aviso si la solicitud ya no está pendiente', () => {
    httpMock.expectOne(`${base}/auditorias/solicitudes`).flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent)
      .toContain('No se encontró la solicitud o ya no está pendiente de auditoría.');
  });

  it('identifica dos archivos del mismo requisito y exige decisión por cada uno', () => {
    cargarSolicitud('EN_AUDITORIA').flush([
      { documento_id: 11, tipo_documento_id: 3, tipo_nombre: 'DNI', orden: 1,
        version: 1, estado: 'EN_REVISION', object_key: 'frente.pdf', observaciones: [] },
      { documento_id: 12, tipo_documento_id: 3, tipo_nombre: 'DNI', orden: 2,
        version: 1, estado: 'EN_REVISION', object_key: 'dorso.pdf', observaciones: [] },
    ]);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('DNI · Archivo 1');
    expect(text).toContain('DNI · Archivo 2');
    const component = fixture.componentInstance;
    component.aprobar(component.pendientes()[0]);
    expect(component.puedeRegistrar()).toBeFalse();
    component.aprobar(component.pendientes()[1]);
    expect(component.puedeRegistrar()).toBeTrue();
  });
});
