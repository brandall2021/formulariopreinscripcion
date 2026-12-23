import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AdminLayoutComponent } from './admin-layout.component';

function token(rol: 'admin' | 'auditor' | 'superadmin'): string {
  const payload = btoa(JSON.stringify({ sub: `${rol}@face.unt.edu.ar`, rol }))
    .replace(/=+$/, '');
  return `x.${payload}.y`;
}

describe('AdminLayoutComponent', () => {
  let fixture: ComponentFixture<AdminLayoutComponent>;

  async function crear(rol: 'admin' | 'auditor' | 'superadmin') {
    localStorage.setItem('face_token', token(rol));
    await TestBed.configureTestingModule({
      imports: [AdminLayoutComponent],
       providers: [provideRouter([{ path: 'admin/tablero', children: [] }])],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminLayoutComponent);
    fixture.detectChanges();
  }

  afterEach(() => {
    localStorage.removeItem('face_token');
    TestBed.resetTestingModule();
  });

  it('muestra el menú completo al admin y marca el correo de la sesión', async () => {
    await crear('admin');
    const nav = fixture.nativeElement.querySelector('nav[aria-label="Administración"]');
    expect(nav).toBeTruthy();
    const texto = nav.textContent as string;
    expect(texto).toContain('Auditoría documental');
    expect(texto).toContain('Pendientes');
    expect(texto).toContain('Historial');
    expect(texto).toContain('Exportaciones');
    expect(texto).toContain('Tablero');
    expect(texto).toContain('Usuarios');
    const grupos = Array.from(
      nav.querySelectorAll('[data-nav-group]') as NodeListOf<HTMLElement>,
    );
    expect(grupos.map(grupo => grupo.dataset['navGroup'])).toEqual([
      'Inicio', 'Gestión académica', 'Auditoría documental', 'Configuración',
    ]);
    const labels = (grupo: HTMLElement) =>
      Array.from(grupo.querySelectorAll<HTMLAnchorElement>('a span:last-child'))
        .map(label => label.textContent?.trim());
    expect(labels(grupos[0])).toEqual([
      'Tablero', 'Operaciones', 'Alumnos y transferencias', 'Auditoría de acciones',
    ]);
    expect(labels(grupos[1])).toEqual(['Convocatorias y bloques', 'Bloques y materias', 'Alumnos']);
    expect(nav.querySelector('a[href="/admin/bloques"]')?.textContent).toContain('Bloques');
    expect(labels(grupos[2])).toEqual(['Pendientes', 'Historial', 'Exportaciones']);
    expect(labels(grupos[3])).toEqual(['Plantillas', 'Usuarios']);
    expect(nav.querySelector('a[href="/admin/auditoria"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('admin@face.unt.edu.ar');
  });

  it('limita el menú del auditor a las secciones permitidas', async () => {
    await crear('auditor');
    const nav = fixture.nativeElement.querySelector('nav[aria-label="Administración"]');
    const texto = nav.textContent as string;
    expect(texto).toContain('Auditoría documental');
    expect(texto).toContain('Pendientes');
    expect(texto).toContain('Alumnos');
    expect(texto).not.toContain('Tablero');
    expect(texto).not.toContain('Usuarios');
  });

  it('muestra al superadmin todas las secciones administrativas', async () => {
    await crear('superadmin');
    const texto = fixture.nativeElement.querySelector('nav').textContent as string;
    expect(texto).toContain('Auditoría documental');
    expect(texto).toContain('Alumnos');
    expect(texto).toContain('Tablero');
    expect(texto).toContain('Plantillas');
    expect(texto).toContain('Usuarios');
  });

  it('usa tokens y estructura visual propios de administración', async () => {
    await crear('admin');
    const shell = fixture.nativeElement.querySelector('.admin-shell') as HTMLElement;
    const content = fixture.nativeElement.querySelector('#admin-content') as HTMLElement;
    const sidebar = fixture.nativeElement.querySelector('.admin-sidebar') as HTMLElement;
    const navLink = fixture.nativeElement.querySelector('nav a') as HTMLAnchorElement;
    const logout = fixture.nativeElement.querySelector('.sidebar-foot .button-small') as HTMLButtonElement;

    expect(getComputedStyle(shell).getPropertyValue('--admin-gap').trim()).toBe('24px');
    expect(getComputedStyle(shell).getPropertyValue('--admin-radius').trim()).toBe('12px');
    expect(content.classList).toContain('admin-content');
    expect(getComputedStyle(sidebar).borderRadius).toBe('12px');
    expect(getComputedStyle(navLink).minHeight).toBe('44px');
    expect(getComputedStyle(logout).minHeight).toBe('44px');
    expect(getComputedStyle(document.documentElement).getPropertyValue('--focus').trim())
      .toBe('#005a9c');
    expect(getComputedStyle(shell).getPropertyValue('--admin-focus').trim()).toBe('#005a9c');
    expect(getComputedStyle(navLink).color).toBe('rgb(23, 32, 51)');
  });

  it('conserva texto claro sobre el botón azul de salir fuera del contenido', async () => {
    await crear('admin');
    const logout = fixture.nativeElement.querySelector('.sidebar-foot button') as HTMLButtonElement;
    expect(logout.textContent).toContain('Salir');
    expect(logout.closest('.admin-content')).toBeNull();
    const style = getComputedStyle(logout);
    expect(style.color).toBe('rgb(255, 255, 255)');
    expect(style.backgroundColor).toBe('rgb(31, 55, 99)');
    expect(style.borderTopWidth).toBe('0px');
  });

  it('permite plegar el menú en pantallas chicas', async () => {
    await crear('admin');
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('.menu-toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelector('#admin-nav').classList).toContain('is-open');
    expect(toggle.getAttribute('aria-controls')).toBe('admin-nav');
    const activeLink: HTMLAnchorElement = fixture.nativeElement.querySelector('a[href="/admin/tablero"]');
    activeLink.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('expone iconos con nombres accesibles y navegación con foco visible', async () => {
    await crear('admin');
    const icons = fixture.nativeElement.querySelectorAll('[data-nav-icon]');
    expect(icons.length).toBeGreaterThan(0);
    icons.forEach((icon: HTMLElement) => expect(icon.getAttribute('aria-hidden')).toBe('true'));
    const links = fixture.nativeElement.querySelectorAll('nav a');
    expect(links.length).toBeGreaterThan(0);
    links.forEach((link: HTMLAnchorElement) => expect(link.getAttribute('aria-current')).toBeNull());
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('.menu-toggle');
    toggle.focus();
    expect(document.activeElement).toBe(toggle);
  });

  it('marca la ruta activa con aria-current page después de navegar', async () => {
    await crear('admin');
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/admin/tablero');
    fixture.detectChanges();

    const activeLink: HTMLAnchorElement = fixture.nativeElement.querySelector(
      'a[href="/admin/tablero"]',
    );
    expect(activeLink.classList).toContain('is-active');
    expect(activeLink.getAttribute('aria-current')).toBe('page');
  });
});
