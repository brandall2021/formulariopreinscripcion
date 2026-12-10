import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AdminAlumnosComponent } from './alumnos.component';
import { AlumnoFicha } from './admin-alumnos.service';

function token(rol: 'admin' | 'auditor'): string {
  const payload = btoa(JSON.stringify({ sub: `${rol}@face.unt.edu.ar`, rol }))
    .replace(/=+$/, '');
  return `x.${payload}.y`;
}

const ficha: AlumnoFicha = {
  id: 7,
  apellido: 'Pérez',
  nombres: 'Ana',
  dni: '30123456',
  fecha_nacimiento: '1990-01-01',
  email: 'ana@example.com',
  celular: '+5493815555555',
  domicilio: null,
  discapacidad: false,
  activo: true,
  solicitudes: [{
    id: 11, numero: 'FACE-2026-00011', estado: 'PENDIENTE_ALUMNO',
    tipo_ingresante: 'nuevo', convocatoria: '2026', anio: 2026,
    carrera: 'Contador Público', created_at: '2026-12-01T10:00:00',
  }],
  notificaciones: [{
    id: 3, solicitud_id: 11, evento: 'OBSERVADA', canal: 'email',
    destinatario: 'ana@example.com', estado: 'ENVIADA',
    asunto: 'Observaciones', created_at: '2026-12-02T10:00:00',
  }],
};

function pagina(items: AlumnoFicha[]) {
  return { items, page: 1, page_size: 25, total: items.length, pages: items.length ? 1 : 0 };
}

describe('AdminAlumnosComponent', () => {
  let fixture: ComponentFixture<AdminAlumnosComponent>;
  let http: HttpTestingController;

  async function crear(rol: 'admin' | 'auditor' = 'admin') {
    localStorage.setItem('face_token', token(rol));
    await TestBed.configureTestingModule({
      imports: [AdminAlumnosComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminAlumnosComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  function buscar(texto = '30.123.456') {
    const input = fixture.nativeElement.querySelector('input[formcontrolname="q"]') as HTMLInputElement;
    input.value = texto;
    input.dispatchEvent(new Event('input'));
    fixture.nativeElement.querySelector('form[role="search"]')
      .dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  afterEach(() => {
    localStorage.removeItem('face_token');
    http.verify();
    TestBed.resetTestingModule();
  });

  it('busca por DNI, nombre o correo y muestra ficha, solicitudes y notificaciones', async () => {
    await crear();
    buscar('Pérez');

    const req = http.expectOne(r => r.url.endsWith('/alumnos') && r.params.get('q') === 'Pérez');
    expect(req.request.method).toBe('GET');
    req.flush(pagina([ficha]));
    fixture.detectChanges();

    const texto = fixture.nativeElement.textContent as string;
    expect(texto).toContain('Pérez, Ana');
    expect(texto).toContain('FACE-2026-00011');
    expect(texto).toContain('Contador Público');
    expect(texto).toContain('OBSERVADA');
  });

  it('avisa cuando no encuentra coincidencias', async () => {
    await crear();
    buscar('99999999');

    http.expectOne(r => r.url.endsWith('/alumnos')).flush(pagina([]));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No encontramos alumnos');
  });

  it('permite editar el contacto sólo al admin', async () => {
    await crear('auditor');
    buscar();
    http.expectOne(r => r.url.endsWith('/alumnos')).flush(pagina([ficha]));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Editar contacto');

    TestBed.resetTestingModule();
    await crear('admin');
    buscar();
    http.expectOne(r => r.url.endsWith('/alumnos')).flush(pagina([ficha]));
    fixture.detectChanges();

    const boton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.includes('Editar contacto')) as HTMLButtonElement;
    boton.click();
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector('form.contacto') as HTMLFormElement;
    const email = form.querySelector('input[formcontrolname="email"]') as HTMLInputElement;
    email.value = 'nueva@example.com';
    email.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const patch = http.expectOne(r => r.url.endsWith('/alumnos/7') && r.method === 'PATCH');
    expect(patch.request.body.email).toBe('nueva@example.com');
    patch.flush({ ...ficha, email: 'nueva@example.com' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Datos de contacto actualizados.');
  });

  it('reenvía una notificación de la solicitud elegida', async () => {
    await crear();
    buscar();
    http.expectOne(r => r.url.endsWith('/alumnos')).flush(pagina([ficha]));
    fixture.detectChanges();
    spyOn(window, 'confirm').and.returnValue(true);

    const boton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((b: any) => b.textContent.trim() === 'Reenviar') as HTMLButtonElement;
    boton.click();
    fixture.detectChanges();

    const post = http.expectOne(r => r.url.endsWith('/solicitudes/11/notificaciones/reenviar'));
    expect(post.request.body).toEqual({ evento: 'OBSERVADA' });
    post.flush({ id: 9, destinatario: 'ana@example.com', estado: 'PENDIENTE' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Correo reenviado a ana@example.com.');
  });
});
