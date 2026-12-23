import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AdminConvocatoriasService } from '../convocatorias/admin-convocatorias.service';
import { AdminOperationsService } from './admin-operations.service';
import { CambioBloqueComponent } from './cambio-bloque.component';
import { expectNarrowAdminPage } from './admin-page-viewport.helper.spec';

describe('CambioBloqueComponent', () => {
  let fixture: ComponentFixture<CambioBloqueComponent>;
  let operations: jasmine.SpyObj<AdminOperationsService>;

  beforeEach(async () => {
    const bloques = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', ['listBloques']);
    bloques.listBloques.and.returnValue(of([]));
    operations = jasmine.createSpyObj<AdminOperationsService>('AdminOperationsService', ['transferir']);
    operations.transferir.and.returnValue(of({
      id: 1, solicitud_id: 9, bloque_anterior_id: 1, bloque_nuevo_id: 4,
      motivo: 'Motivo teclado', actor_usuario_id: 1, created_at: '2026-12-23T10:00:00Z',
    }));
    await TestBed.configureTestingModule({
      imports: [CambioBloqueComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: '9' }) } } },
        { provide: AdminOperationsService, useValue: operations },
        { provide: AdminConvocatoriasService, useValue: bloques },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CambioBloqueComponent);
  });

  it('keeps the back action and labeled transfer controls keyboard reachable', () => {
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('h1').length).toBe(1);
    const back = root.querySelector('a')!;
    expect(back.getAttribute('href')).toBe('/admin/operaciones/alumnos');
    expect(back.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(root.querySelector('label select[name="bloqueNuevoId"]')).toBeTruthy();
    expect(root.querySelector('label textarea[name="motivo"]')).toBeTruthy();
    expect(root.querySelector('button[type="submit"]')).toBeTruthy();
    for (const control of [back, root.querySelector('select')!, root.querySelector('textarea')!]) {
      control.focus();
      expect(document.activeElement).toBe(control);
    }
  });

  it('contains the transfer form and back action in narrow viewports', () => {
    fixture.detectChanges();
    expectNarrowAdminPage(fixture.nativeElement, { filters: 'form.form' });
  });

  it('submits the selected block and trimmed reason through the form', () => {
    fixture.detectChanges();
    fixture.componentInstance.bloqueNuevoId = 4;
    fixture.componentInstance.motivo = ' Motivo teclado ';
    fixture.detectChanges();
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    const submit = form.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit.disabled).toBeFalse();
    form.requestSubmit(submit);
    expect(operations.transferir).toHaveBeenCalledOnceWith(9, 4, 'Motivo teclado');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Transferencia realizada.');
  });
});
