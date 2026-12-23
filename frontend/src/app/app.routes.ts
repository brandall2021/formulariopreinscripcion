import { Routes } from '@angular/router';
import { roleGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: 'login', loadComponent: () =>
      import('./login/login.component').then(m => m.LoginComponent) },
  { path: 'login/admin', loadComponent: () =>
      import('./login/admin-login.component').then(m => m.AdminLoginComponent) },
  { path: 'consulta', loadComponent: () =>
      import('./consulta/consulta.component').then(m => m.ConsultaComponent) },
  { path: 'portal/datos', canActivate: [roleGuard('alumno')], loadComponent: () =>
      import('./portal/datos-personales/datos-personales.component')
        .then(m => m.DatosPersonalesComponent) },
  { path: 'portal/documentos/:id', canActivate: [roleGuard('alumno')], loadComponent: () =>
      import('./portal/documentos/documentos.component')
        .then(m => m.DocumentosComponent) },
  { path: 'portal/documentos', canActivate: [roleGuard('alumno')], loadComponent: () =>
      import('./portal/documentos/documentos.component')
        .then(m => m.DocumentosComponent) },
  { path: 'portal/seguimiento/:id', canActivate: [roleGuard('alumno')], loadComponent: () =>
      import('./portal/seguimiento/seguimiento.component')
        .then(m => m.SeguimientoComponent) },
  {
    path: 'admin',
    canActivate: [roleGuard('admin', 'auditor')],
    loadComponent: () =>
      import('./admin/layout/admin-layout.component').then(m => m.AdminLayoutComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'auditoria/pendientes' },
      { path: 'inscripciones', pathMatch: 'full', redirectTo: 'auditoria/pendientes' },
      { path: 'auditoria', pathMatch: 'full', redirectTo: 'auditoria/pendientes' },
      { path: 'auditoria/pendientes', canActivate: [roleGuard('admin', 'auditor')], loadComponent: () =>
          import('./auditoria/pendientes/pendientes.component').then(m => m.PendientesComponent) },
      { path: 'auditoria/historial', canActivate: [roleGuard('admin', 'auditor')], loadComponent: () =>
          import('./auditoria/historial/historial.component').then(m => m.HistorialComponent) },
      { path: 'auditoria/exportaciones', canActivate: [roleGuard('admin', 'auditor')], loadComponent: () =>
          import('./auditoria/exportaciones/exportaciones.component').then(m => m.ExportacionesComponent) },
      { path: 'auditoria/:id', canActivate: [roleGuard('admin', 'auditor')], loadComponent: () =>
          import('./auditoria/detalle/detalle.component').then(m => m.DetalleComponent) },
      { path: 'alumnos', canActivate: [roleGuard('admin', 'auditor')], loadComponent: () =>
          import('./admin/alumnos/alumnos.component').then(m => m.AdminAlumnosComponent) },
      { path: 'tablero', canActivate: [roleGuard('admin')], loadComponent: () =>
           import('./admin/dashboard/dashboard.component').then(m => m.DashboardComponent) },
      { path: 'operaciones/dashboard', canActivate: [roleGuard('admin')], loadComponent: () =>
           import('./admin/operaciones/dashboard-operativo.component')
              .then(m => m.DashboardOperativoComponent) },
      { path: 'operaciones/alumnos', canActivate: [roleGuard('admin', 'auditor')], loadComponent: () =>
           import('./admin/operaciones/alumnos-operaciones.component')
             .then(m => m.AlumnosOperacionesComponent) },
      { path: 'operaciones/cambio-bloque/:id', canActivate: [roleGuard('admin')], loadComponent: () =>
           import('./admin/operaciones/cambio-bloque.component')
             .then(m => m.CambioBloqueComponent) },
      { path: 'operaciones/auditoria', canActivate: [roleGuard('admin', 'auditor')], loadComponent: () =>
           import('./admin/operaciones/auditoria-acciones.component')
             .then(m => m.AuditoriaAccionesComponent) },
      { path: 'plantillas', canActivate: [roleGuard('admin')], loadComponent: () =>
          import('./admin/plantillas/plantillas.component').then(m => m.AdminPlantillasComponent) },
      { path: 'usuarios', canActivate: [roleGuard('admin')], loadComponent: () =>
           import('./admin/users/admin-users.component').then(m => m.AdminUsersComponent) },
      { path: 'convocatorias', canActivate: [roleGuard('admin')], loadComponent: () =>
          import('./admin/convocatorias/convocatorias.component').then(m => m.ConvocatoriasComponent) },
      { path: 'bloques', canActivate: [roleGuard('admin')], loadComponent: () =>
          import('./admin/convocatorias/bloque-editor.component').then(m => m.BloqueEditorComponent) },
    ],
  },
  { path: 'auditoria', redirectTo: 'admin/auditoria/pendientes', pathMatch: 'full' },
  { path: '', pathMatch: 'full', redirectTo: 'login' },
];
