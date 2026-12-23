import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { PendientesComponent } from './pendientes.component';
import { expectNarrowAdminPage } from '../../admin/operaciones/admin-page-viewport.helper.spec';

describe('PendientesComponent', () => {
  let fixture: ComponentFixture<PendientesComponent>;
  let httpMock: HttpTestingController;
  const base = environment.apiUrl;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PendientesComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(PendientesComponent);
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => httpMock.verify());

  it('muestra solo las solicitudes en auditoría o reauditoría', () => {
    fixture.nativeElement.classList.add('admin-content');
    httpMock.expectOne(`${base}/auditorias/solicitudes`).flush([
      { id: 1, numero: 'FACE-1', dni: '111', carrera: 'A', estado: 'EN_AUDITORIA' },
      { id: 2, numero: 'FACE-2', dni: '222', carrera: 'B', estado: 'EN_REAUDITORIA' },
      { id: 3, numero: 'FACE-3', dni: '333', carrera: 'A', estado: 'FINALIZADA' },
    ]);
    fixture.detectChanges();
    const texto = fixture.nativeElement.textContent;
    expect(texto).toContain('FACE-1');
    expect(texto).toContain('FACE-2');
    expect(texto).not.toContain('FACE-3');
    expect(fixture.nativeElement.querySelector('a[href="/admin/auditoria/1"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.admin-page')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('header.admin-page-header h1.admin-page-title'))
      .toBeTruthy();
    expect(fixture.nativeElement.querySelector('.admin-table-wrap table.admin-table')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-page-header')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-responsive-table')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-status-badge')).toBeTruthy();
    const tabla = fixture.nativeElement.querySelector('table.admin-table') as HTMLElement;
    expect(tabla.classList).toContain('admin-table--stacked');
    expect(getComputedStyle(tabla).minWidth).toBe('0px');
  });

  it('contiene la cola y los datos largos en pantallas estrechas', () => {
    httpMock.expectOne(`${base}/auditorias/solicitudes`).flush([
      { id: 1, numero: 'FACE-1', dni: '111', carrera: 'Carrera'.repeat(24), estado: 'EN_AUDITORIA' },
    ]);
    fixture.detectChanges();
    expectNarrowAdminPage(fixture.nativeElement, { table: 'table' });
  });

  it('avisa cuando no hay solicitudes pendientes', () => {
    httpMock.expectOne(`${base}/auditorias/solicitudes`).flush([
      { id: 3, numero: 'FACE-3', dni: '333', carrera: 'A', estado: 'FINALIZADA' },
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No hay solicitudes pendientes de auditoría.');
    expect(fixture.nativeElement.querySelector('app-feedback-state[kind="empty"]')).toBeTruthy();
  });

  it('permite reintentar cuando falla la carga', () => {
    httpMock.expectOne(`${base}/auditorias/solicitudes`)
      .flush({ detail: 'error' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No se pudieron cargar las solicitudes.');

    const boton: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    boton.click();
    fixture.detectChanges();
    httpMock.expectOne(`${base}/auditorias/solicitudes`).flush([]);
    fixture.detectChanges();
    expect(fixture.componentInstance.filas()).toEqual([]);
  });
});
