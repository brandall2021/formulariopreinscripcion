import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AdminUser, AdminUsersComponent } from './admin-users.component';
import { expectNarrowAdminPage } from '../operaciones/admin-page-viewport.helper.spec';


const USERS: AdminUser[] = [
  {
    id: 1,
    email: 'admin@gmail.com',
    rol: 'admin',
    activo: true,
  },
  {
    id: 2,
    email: 'auditoria@gmail.com',
    rol: 'auditor',
    activo: false,
  },
];


describe('AdminUsersComponent', () => {
  let fixture: ComponentFixture<AdminUsersComponent>;
  let component: AdminUsersComponent;
  let api: jasmine.SpyObj<ApiService>;

  beforeEach(async () => {
    api = jasmine.createSpyObj<ApiService>('ApiService', ['get', 'post']);
    api.get.and.returnValue(of(USERS));
    await TestBed.configureTestingModule({
      imports: [AdminUsersComponent],
      providers: [{ provide: ApiService, useValue: api }],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminUsersComponent);
    component = fixture.componentInstance;
  });

  it('distingue visualmente los mensajes de éxito y error', () => {
    fixture.nativeElement.classList.add('admin-content');
    fixture.detectChanges();
    component.success = 'Usuario creado.';
    component.error = 'No se pudo crear el usuario.';
    fixture.detectChanges();
    const success = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    const error = fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement;
    expect(getComputedStyle(success).borderLeftWidth).toBe('4px');
    expect(getComputedStyle(error).borderLeftWidth).toBe('4px');
    expect(getComputedStyle(success).borderLeftColor).not.toBe(getComputedStyle(error).borderLeftColor);
    expect(fixture.nativeElement.textContent).toContain('admin@gmail.com');
    expect(fixture.nativeElement.textContent).toContain('Inactivo');
  });

  it('carga y muestra correo, rol, estado y método de acceso', () => {
    fixture.nativeElement.classList.add('admin-content');
    fixture.detectChanges();

    expect(api.get).toHaveBeenCalledWith('/admin/usuarios');
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('admin@gmail.com');
    expect(text).toContain('auditor');
    expect(text).toContain('Activo');
    expect(text).toContain('Inactivo');
    expect(text).toContain('Google');
    expect(text).not.toContain('contraseña');
    expect(fixture.nativeElement.querySelector('.admin-page')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('header.admin-page-header h1.admin-page-title'))
      .toBeTruthy();
    expect(fixture.nativeElement.querySelector('h1#users-title')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-status-badge')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('form.admin-panel')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.admin-table-wrap table.admin-table')).toBeTruthy();
    expect(getComputedStyle(fixture.nativeElement.querySelector('[data-user-action]')).minHeight)
      .toBe('44px');
    expect(getComputedStyle(fixture.nativeElement.querySelector('.admin-table-wrap')).overflowX)
      .toBe('auto');
  });

  it('envuelve correos extensos en una tabla adaptable a pantallas angostas', () => {
    api.get.and.returnValue(of([{
      id: 4,
      email: `${'cuenta'.repeat(16)}@ejemplo.com`,
      rol: 'auditor',
      activo: true,
    }]));
    fixture.nativeElement.classList.add('admin-content');
    fixture.nativeElement.style.cssText = 'display: block; width: 390px';
    fixture.detectChanges();

    const correo = fixture.nativeElement.querySelector('.admin-table td') as HTMLElement;
    expect(getComputedStyle(correo).overflowWrap).toBe('anywhere');
    expect(fixture.nativeElement.scrollWidth).toBeLessThanOrEqual(
      fixture.nativeElement.clientWidth,
    );
  });

  it('contiene la tabla de usuarios con correo largo en el diseño administrativo angosto', () => {
    api.get.and.returnValue(of([{
      id: 4, email: `${'cuenta'.repeat(16)}@ejemplo.com`, rol: 'auditor', activo: true,
    }]));
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expectNarrowAdminPage(host, { table: 'table', onViewport: width => {
      const scroller = host.querySelector('.admin-table-wrap') as HTMLElement;
      const table = host.querySelector('table') as HTMLTableElement;
      expect(table.getBoundingClientRect().width).withContext(`${width}px table width`).toBeGreaterThanOrEqual(680);
      expect(scroller.scrollWidth).withContext(`${width}px internal overflow`).toBeGreaterThan(scroller.clientWidth);
      expect(scroller.ownerDocument.defaultView!.getComputedStyle(scroller).overflowX).toBe('auto');
      scroller.scrollLeft = scroller.scrollWidth;
      expect(scroller.scrollLeft).withContext(`${width}px internal scroll`).toBeGreaterThan(0);
    }});
  });

  it('exige un correo válido y un rol administrativo', () => {
    fixture.detectChanges();
    component.form.setValue({ email: 'no-es-email', rol: 'auditor' });
    expect(component.form.invalid).toBeTrue();

    component.form.setValue({ email: 'persona@gmail.com', rol: 'auditor' });
    expect(component.form.valid).toBeTrue();
    expect(Array.from(
      fixture.nativeElement.querySelectorAll('select option') as NodeListOf<HTMLOptionElement>,
    ).map(option => option.getAttribute('value'))).toEqual([
      'auditor', 'admin',
    ]);
  });

  it('muestra la cuenta superadmin como tal sin ofrecerla para asignación', () => {
    api.get.and.returnValue(of([
      ...USERS,
      { id: 3, email: 'cpereyra@face.unt.edu.ar', rol: 'superadmin', activo: true },
    ] as AdminUser[]));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Superadministrador');
    const superadminRow = Array.from(
      fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLTableRowElement>,
    ).find(row => row.textContent?.includes('cpereyra@face.unt.edu.ar'));
    expect(superadminRow?.querySelector('[data-user-action]')).toBeNull();
    const values = Array.from(
      fixture.nativeElement.querySelectorAll('select option') as NodeListOf<HTMLOptionElement>,
    ).map(option => option.getAttribute('value'));
    expect(values).toEqual(['auditor', 'admin']);
  });

  it('crea el usuario, lo agrega al listado y limpia el correo', () => {
    const creado: AdminUser = {
      id: 3, email: 'nuevo@gmail.com', rol: 'auditor',
      activo: true,
    };
    api.post.and.returnValue(of(creado));
    fixture.detectChanges();
    component.form.setValue({ email: 'nuevo@gmail.com', rol: 'auditor' });

    component.crear();

    expect(api.post).toHaveBeenCalledWith('/admin/usuarios', {
      email: 'nuevo@gmail.com',
      rol: 'auditor',
    });
    expect(component.usuarios.some(user => user.id === 3)).toBeTrue();
    expect(component.form.controls.email.value).toBe('');
  });

  it('activa y desactiva actualizando únicamente el usuario elegido', () => {
    api.post.and.returnValues(
      of({ ...USERS[0], activo: false }),
      of({ ...USERS[1], activo: true }),
    );
    fixture.detectChanges();

    component.cambiarEstado(USERS[0]);
    component.cambiarEstado(USERS[1]);

    expect(api.post).toHaveBeenCalledWith('/admin/usuarios/1/desactivar', {});
    expect(api.post).toHaveBeenCalledWith('/admin/usuarios/2/activar', {});
    expect(component.usuarios.find(user => user.id === 1)?.activo).toBeFalse();
    expect(component.usuarios.find(user => user.id === 2)?.activo).toBeTrue();
  });

  it('deshabilita solo la operación en curso y muestra errores de API', () => {
    const pendiente = new Subject<AdminUser>();
    api.post.and.returnValue(pendiente);
    fixture.detectChanges();

    component.cambiarEstado(USERS[0]);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const botones = Array.from(
      host.querySelectorAll<HTMLButtonElement>('[data-user-action]'),
    );
    expect(botones[0].disabled).toBeTrue();
    expect(botones[1].disabled).toBeFalse();

    pendiente.error({ status: 409, error: { detail: 'usuario duplicado' } });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('usuario duplicado');

    api.get.and.returnValue(throwError(() => ({ status: 500 })));
    component.cargar();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'No se pudieron cargar los usuarios.',
    );
  });

  it('permite actualizar otro usuario mientras una operación sigue pendiente', () => {
    const primera = new Subject<AdminUser>();
    api.post.and.returnValues(
      primera,
      of({ ...USERS[1], activo: true }),
    );
    fixture.detectChanges();

    component.cambiarEstado(USERS[0]);
    component.cambiarEstado(USERS[1]);

    expect(api.post).toHaveBeenCalledTimes(2);
    expect(api.post).toHaveBeenCalledWith('/admin/usuarios/2/activar', {});
    expect(component.usuarios.find(user => user.id === 2)?.activo).toBeTrue();
  });
});
