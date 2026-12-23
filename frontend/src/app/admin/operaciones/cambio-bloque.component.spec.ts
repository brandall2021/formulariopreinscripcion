import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AdminConvocatoriasService } from '../convocatorias/admin-convocatorias.service';
import { AdminOperationsService } from './admin-operations.service';
import { CambioBloqueComponent } from './cambio-bloque.component';

describe('CambioBloqueComponent', () => {
  let fixture: ComponentFixture<CambioBloqueComponent>;

  beforeEach(async () => {
    const bloques = jasmine.createSpyObj<AdminConvocatoriasService>('AdminConvocatoriasService', ['listBloques']);
    bloques.listBloques.and.returnValue(of([]));
    await TestBed.configureTestingModule({
      imports: [CambioBloqueComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: '9' }) } } },
        { provide: AdminOperationsService, useValue: {} },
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
});
