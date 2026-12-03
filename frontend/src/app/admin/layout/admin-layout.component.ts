import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';

interface ItemMenu {
  path: string;
  label: string;
  roles: string[];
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
      display: grid; grid-template-columns: 244px minmax(0, 1fr); gap: 24px;
      align-items: start;
    }
    .admin-sidebar {
      position: sticky; top: 16px; display: grid; gap: 18px;
      background: var(--navy); border-top: 6px solid var(--red);
      border-radius: var(--radius); padding: 18px 14px;
      box-shadow: var(--shadow);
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
      background: rgba(255, 255, 255, .12); border-left-color: var(--gold);
      color: #fff;
    }
    .sidebar-foot {
      display: grid; gap: 8px; padding-top: 14px;
      border-top: 1px solid rgba(255, 255, 255, .18);
    }
    .sidebar-foot .muted { margin: 0; color: #c9d6e6; font-size: .82rem; overflow-wrap: anywhere; }
    .admin-content { min-width: 0; }
    @media (max-width: 900px) {
      .admin-shell { grid-template-columns: 1fr; gap: 14px; }
      .admin-sidebar { position: static; }
      .sidebar-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .menu-toggle {
        display: inline-flex; min-height: 44px; align-items: center;
        background: transparent; border: 1px solid rgba(255, 255, 255, .45);
        color: #fff; font-weight: 700;
      }
      nav { display: none; }
      nav.is-open { display: grid; }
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
          @for (item of itemsVisibles(); track item.path) {
            <a [routerLink]="item.path" routerLinkActive="is-active"
               ariaCurrentWhenActive="page" (click)="menuAbierto.set(false)">{{ item.label }}</a>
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

  private readonly items: ItemMenu[] = [
    { path: '/admin/inscripciones', label: 'Inscripciones', roles: ['admin', 'auditor'] },
    { path: '/admin/alumnos', label: 'Alumnos', roles: ['admin', 'auditor'] },
    { path: '/admin/tablero', label: 'Tablero', roles: ['admin'] },
    { path: '/admin/plantillas', label: 'Plantillas', roles: ['admin'] },
    { path: '/admin/usuarios', label: 'Usuarios', roles: ['admin'] },
  ];

  get email() { return this.auth.claims()?.sub ?? ''; }

  itemsVisibles(): ItemMenu[] {
    const rol = this.auth.role();
    return this.items.filter(item => !!rol && item.roles.includes(rol));
  }

  alternarMenu() { this.menuAbierto.update(abierto => !abierto); }

  salir() {
    this.auth.clear();
    this.router.navigateByUrl('/login');
  }
}
