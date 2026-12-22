import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';

interface ItemMenu {
  path: string;
  label: string;
  roles: string[];
  icon: string;
  hijos?: ItemMenu[];
}

interface GrupoMenu {
  label: string;
  items: ItemMenu[];
}

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  styles: [`
    :host { display: block; }
    .skip-link {
      position: absolute; left: -999px; top: 0; z-index: 10;
      background: #fff; color: var(--navy); padding: 10px 14px; border-radius: 8px;
    }
    .skip-link:focus { left: 16px; top: 12px; }
    .admin-shell {
      --admin-gap: 24px; --admin-radius: 12px; --admin-panel: #ffffff;
      --admin-panel-muted: #f3f6fa; --admin-border: #e5e7eb;
      --admin-shadow: 0 2px 8px rgba(31, 55, 99, .07);
      display: grid; grid-template-columns: 244px minmax(0, 1fr); gap: var(--admin-gap);
      align-items: start;
    }
    .admin-sidebar {
      position: sticky; top: 16px; display: grid; gap: 18px;
      background: var(--navy); border-top: 6px solid var(--red);
      border-radius: var(--admin-radius); padding: 18px 14px;
      box-shadow: var(--admin-shadow);
    }
    .eyebrow {
      margin: 0; color: #c9d6e6; font-size: .72rem; font-weight: 750;
      letter-spacing: .08em; text-transform: uppercase;
    }
    .menu-toggle { display: none; }
    nav { display: grid; gap: 4px; }
    nav a {
      display: flex; align-items: center; min-height: 44px;
      padding: 8px 12px; border-left: 3px solid transparent; border-radius: 6px;
      color: #e5f3fb; text-decoration: none; font-weight: 600;
    }
    nav a:hover { background: rgba(255, 255, 255, .08); color: #fff; }
    nav a.is-active {
      background: rgba(255, 255, 255, .12); border-left-color: var(--gold); color: #fff;
    }
    nav a:focus-visible, .menu-toggle:focus-visible, .skip-link:focus-visible {
      outline: 3px solid var(--gold); outline-offset: 2px;
    }
    .nav-group { display: grid; gap: 4px; }
    .nav-group + .nav-group { margin-top: 10px; }
    .nav-group-title {
      margin: 0; padding: 0 12px; color: #c9d6e6; font-size: .7rem;
      font-weight: 750; letter-spacing: .08em; text-transform: uppercase;
    }
    .nav-icon {
      width: 1.25rem; margin-right: 8px; color: var(--gold);
      font-size: 1rem; line-height: 1; text-align: center;
    }
    .submenu {
      display: grid; gap: 2px; margin: 2px 0 8px 12px; padding-left: 10px;
      border-left: 1px solid rgba(255, 255, 255, .22);
    }
    .submenu a { min-height: 44px; padding: 6px 10px; font-size: .88rem; font-weight: 550; }
    .sidebar-foot {
      display: grid; gap: 8px; padding-top: 14px;
      border-top: 1px solid rgba(255, 255, 255, .18);
    }
    .sidebar-foot .muted { margin: 0; color: #c9d6e6; font-size: .82rem; overflow-wrap: anywhere; }
    .admin-content {
      min-width: 0; display: grid; gap: var(--admin-gap); align-content: start;
    }
    @media (max-width: 900px) {
      .admin-shell { grid-template-columns: 1fr; gap: 14px; }
      .admin-sidebar { position: static; }
      .sidebar-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .menu-toggle {
        display: inline-flex; min-height: 44px; align-items: center;
        background: transparent; border: 1px solid rgba(255, 255, 255, .45);
        color: #fff; font-weight: 700;
      }
      nav { display: none; width: 100%; }
      nav.is-open { display: grid; }
      .admin-content { width: 100%; }
    }
  `],
  template: `
    <a class="skip-link" href="#admin-content">Saltar al contenido</a>
    <div class="admin-shell">
      <aside class="admin-sidebar">
        <div class="sidebar-head">
          <p class="eyebrow">Administración FACE</p>
          <button type="button" class="menu-toggle" aria-controls="admin-nav"
                  [attr.aria-expanded]="menuAbierto()" (click)="alternarMenu()">
            {{ menuAbierto() ? 'Cerrar menú' : 'Menú' }}
          </button>
        </div>
        <nav id="admin-nav" aria-label="Administración" [class.is-open]="menuAbierto()">
          @for (grupo of gruposVisibles(); track grupo.label) {
            <section class="nav-group" [attr.data-nav-group]="grupo.label">
              <h2 class="nav-group-title">{{ grupo.label }}</h2>
              @for (item of grupo.items; track item.path) {
                <a [routerLink]="item.path" routerLinkActive="is-active"
                   ariaCurrentWhenActive="page" (click)="cerrarMenu()">
                  <span class="nav-icon" data-nav-icon aria-hidden="true">{{ item.icon }}</span>
                  <span>{{ item.label }}</span>
                </a>
                @if (hijosVisibles(item); as hijos) {
                  @if (hijos.length) {
                    <div class="submenu">
                      @for (hijo of hijos; track hijo.path) {
                        <a [routerLink]="hijo.path" routerLinkActive="is-active"
                           ariaCurrentWhenActive="page" (click)="cerrarMenu()">
                          <span class="nav-icon" data-nav-icon aria-hidden="true">{{ hijo.icon }}</span>
                          <span>{{ hijo.label }}</span>
                        </a>
                      }
                    </div>
                  }
                }
              }
            </section>
          }
        </nav>
        <div class="sidebar-foot">
          <p class="muted">{{ email }}</p>
          <button type="button" class="button button-ghost button-small" (click)="salir()">Salir</button>
        </div>
      </aside>
      <main id="admin-content" class="admin-content" tabindex="-1">
        <router-outlet />
      </main>
    </div>
  `,
})
export class AdminLayoutComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  protected readonly menuAbierto = signal(false);

  private readonly grupos: GrupoMenu[] = [
    { label: 'Inicio', items: [
      { path: '/admin/tablero', label: 'Tablero', roles: ['admin'], icon: '⌂' },
    ]},
    { label: 'Gestión académica', items: [
      {
        path: '/admin/convocatorias', label: 'Convocatorias y bloques', roles: ['admin'], icon: '▦',
        hijos: [{ path: '/admin/bloques', label: 'Bloques', roles: ['admin'], icon: '▪' }],
      },
      { path: '/admin/alumnos', label: 'Alumnos', roles: ['admin', 'auditor'], icon: '♙' },
    ]},
    { label: 'Auditoría documental', items: [
      {
        path: '/admin/auditoria', label: 'Auditoría documental', roles: ['admin', 'auditor'], icon: '✓',
        hijos: [
          { path: '/admin/auditoria/pendientes', label: 'Pendientes', roles: ['admin', 'auditor'], icon: '◷' },
          { path: '/admin/auditoria/historial', label: 'Historial', roles: ['admin', 'auditor'], icon: '↺' },
          { path: '/admin/auditoria/exportaciones', label: 'Exportaciones', roles: ['admin', 'auditor'], icon: '⇩' },
        ],
      },
    ]},
    { label: 'Configuración', items: [
      { path: '/admin/plantillas', label: 'Plantillas', roles: ['admin'], icon: '▤' },
      { path: '/admin/usuarios', label: 'Usuarios', roles: ['admin'], icon: '♙' },
    ]},
  ];

  get email() { return this.auth.claims()?.sub ?? ''; }

  itemsVisibles(): ItemMenu[] { return this.gruposVisibles().flatMap(grupo => grupo.items); }

  gruposVisibles(): GrupoMenu[] {
    const rol = this.auth.role();
    return this.grupos
      .map(grupo => ({ ...grupo, items: grupo.items.filter(item => this.tieneRol(item.roles, rol)) }))
      .filter(grupo => grupo.items.length > 0);
  }

  hijosVisibles(item: ItemMenu): ItemMenu[] {
    const rol = this.auth.role();
    return (item.hijos ?? []).filter(hijo => this.tieneRol(hijo.roles, rol));
  }

  private tieneRol(roles: string[], rol: string | null): boolean {
    return !!rol && (roles.includes(rol) || (rol === 'superadmin' && roles.includes('admin')));
  }

  alternarMenu() { this.menuAbierto.update(abierto => !abierto); }
  cerrarMenu() { this.menuAbierto.set(false); }

  salir() {
    this.auth.clear();
    this.router.navigateByUrl('/login');
  }
}
