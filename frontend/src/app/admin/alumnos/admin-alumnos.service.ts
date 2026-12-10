import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import { ApiService } from '../../core/api.service';

export interface AlumnoSolicitud {
  id: number;
  numero: string | null;
  estado: string;
  tipo_ingresante: string;
  convocatoria: string;
  anio: number;
  carrera: string;
  created_at: string;
}

export interface AlumnoNotificacion {
  id: number;
  solicitud_id: number;
  evento: string;
  canal: string;
  destinatario: string;
  estado: string;
  asunto: string;
  created_at: string;
}

export interface AlumnoFicha {
  id: number;
  apellido: string;
  nombres: string;
  dni: string;
  fecha_nacimiento: string | null;
  email: string;
  celular: string | null;
  domicilio: string | null;
  discapacidad: boolean;
  activo: boolean;
  solicitudes: AlumnoSolicitud[];
  notificaciones: AlumnoNotificacion[];
}

export type CambiosContacto = Partial<Pick<AlumnoFicha, 'email' | 'celular' | 'domicilio'>>;
export type EventoNotificacion = 'OBSERVADA' | 'APROBADA' | 'RECHAZADA';
export type EstadoAlumno = 'todos' | 'activos' | 'inactivos';

export interface AlumnoInput {
  apellido: string;
  nombres: string;
  dni: string;
  fecha_nacimiento: string | null;
  email: string;
  celular: string | null;
  domicilio: string | null;
  discapacidad: boolean;
}

export interface AlumnoPage {
  items: AlumnoFicha[];
  page: number;
  page_size: number;
  total: number;
  pages: number;
}

export interface AlumnoQuery {
  q?: string;
  estado: EstadoAlumno;
  page: number;
  page_size: number;
}

export type EstadoPurga = 'PENDIENTE' | 'PROCESANDO' | 'REINTENTABLE' | 'COMPLETADA';

export interface PurgaAceptada {
  operacion_id: string;
  estado: EstadoPurga;
}

export interface PurgaStatus extends PurgaAceptada {
  intentos: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

@Injectable({ providedIn: 'root' })
export class AdminAlumnosService {
  private api = inject(ApiService);

  listar(query: AlumnoQuery) {
    const params: Record<string, string | number> = {
      estado: query.estado,
      page: query.page,
      page_size: query.page_size,
    };
    if (query.q?.trim()) params['q'] = query.q.trim();
    return this.api.get<AlumnoPage>('/alumnos', params);
  }

  buscar(texto: string) {
    return this.listar({ q: texto, estado: 'todos', page: 1, page_size: 25 })
      .pipe(map(page => page.items));
  }

  crear(data: AlumnoInput) {
    return this.api.post<AlumnoFicha>('/alumnos', data);
  }

  actualizar(alumnoId: number, cambios: CambiosContacto | AlumnoInput) {
    return this.api.patch<AlumnoFicha>(`/alumnos/${alumnoId}`, cambios);
  }

  cambiarEstado(alumnoId: number, activo: boolean) {
    const accion = activo ? 'activar' : 'desactivar';
    return this.api.post<AlumnoFicha>(`/alumnos/${alumnoId}/${accion}`, {});
  }

  reenviar(solicitudId: number, evento: EventoNotificacion) {
    return this.api.post<{ id: number; destinatario: string; estado: string }>(
      `/solicitudes/${solicitudId}/notificaciones/reenviar`, { evento });
  }

  descargarConstancia(solicitudId: number) {
    return this.api.descargar(`/solicitudes/${solicitudId}/constancia`);
  }

  solicitarPurga(alumnoId: number, confirmacionDni: string) {
    return this.api.post<PurgaAceptada>(
      `/admin/alumnos/${alumnoId}/eliminacion`,
      { confirmacion_dni: confirmacionDni },
    );
  }

  estadoPurgaActiva(alumnoId: number) {
    return this.api.get<PurgaAceptada>(
      `/admin/alumnos/${alumnoId}/eliminacion-activa`,
    );
  }

  estadoPurga(operacionId: string) {
    return this.api.get<PurgaStatus>(
      `/admin/alumnos/eliminaciones/${operacionId}`,
    );
  }

  reintentarPurga(operacionId: string) {
    return this.api.post<PurgaAceptada>(
      `/admin/alumnos/eliminaciones/${operacionId}/reintentar`,
      {},
    );
  }
}
