import { Injectable, inject } from '@angular/core';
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
  solicitudes: AlumnoSolicitud[];
  notificaciones: AlumnoNotificacion[];
}

export type CambiosContacto = Partial<Pick<AlumnoFicha, 'email' | 'celular' | 'domicilio'>>;
export type EventoNotificacion = 'OBSERVADA' | 'APROBADA' | 'RECHAZADA';

@Injectable({ providedIn: 'root' })
export class AdminAlumnosService {
  private api = inject(ApiService);

  buscar(texto: string) {
    return this.api.get<AlumnoFicha[]>('/alumnos', { q: texto });
  }

  actualizar(alumnoId: number, cambios: CambiosContacto) {
    return this.api.patch<AlumnoFicha>(`/alumnos/${alumnoId}`, cambios);
  }

  reenviar(solicitudId: number, evento: EventoNotificacion) {
    return this.api.post<{ id: number; destinatario: string; estado: string }>(
      `/solicitudes/${solicitudId}/notificaciones/reenviar`, { evento });
  }

  descargarConstancia(solicitudId: number) {
    return this.api.descargar(`/solicitudes/${solicitudId}/constancia`);
  }
}
