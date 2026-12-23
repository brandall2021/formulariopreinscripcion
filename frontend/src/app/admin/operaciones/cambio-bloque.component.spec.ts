import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AdminConvocatoriasService } from '../convocatorias/admin-convocatorias.service';
import { AdminOperationsService } from './admin-operations.service';
import { CambioBloqueComponent } from './cambio-bloque.component';
import { expectNarrowAdminPage } from './admin-page-viewport.helper.spec';

describe('CambioBloqueComponent', () => {
  let fixture: ComponentFixture<CambioBloqueComponent>;
  beforeEach(async () => {
    const bloques = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', ['listBloques']);
    bloques.listBloques.and.returnValue(of([]));
    const operations = {};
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

  it('keeps the back action and labeled transfer controls', () => {
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('h1').length).toBe(1);
    const back = root.querySelector('a')!;
    expect(back.getAttribute('href')).toBe('/admin/operaciones/alumnos');
    expect(back.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(root.querySelector('label select[name="bloqueNuevoId"]')).toBeTruthy();
    expect(root.querySelector('label textarea[name="motivo"]')).toBeTruthy();
    expect(root.querySelector('button[type="submit"]')).toBeTruthy();
  });

  it('contains the transfer form and back action in narrow viewports', () => {
    fixture.detectChanges();
    expectNarrowAdminPage(fixture.nativeElement, { filters: 'form.form' });
  });

});
