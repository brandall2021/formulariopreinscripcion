export const MAX_IMAGE_SIDE = 2000;
export const IMAGE_QUALITY = 0.85;
const SIN_COMPRIMIR_BAJO_BYTES = 1_200_000;

async function cargarBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file);
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const imagen = new Image();
    imagen.onload = () => { URL.revokeObjectURL(url); resolve(imagen); };
    imagen.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen.')); };
    imagen.src = url;
  });
}

/**
 * Reduce fotos de celular antes de subirlas: limita el lado mayor a 2000 px
 * y reencodea a JPEG. Si el archivo no es imagen, ya es chico o el navegador
 * no puede procesarlo, devuelve el original.
 */
export async function comprimirImagen(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bitmap = await cargarBitmap(file);
    const ancho = bitmap.width;
    const alto = bitmap.height;
    const escala = Math.min(1, MAX_IMAGE_SIDE / Math.max(ancho, alto));
    if (escala === 1 && file.size <= SIN_COMPRIMIR_BAJO_BYTES) return file;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(ancho * escala));
    canvas.height = Math.max(1, Math.round(alto * escala));
    const contexto = canvas.getContext('2d');
    if (!contexto) return file;
    contexto.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if ('close' in bitmap) bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', IMAGE_QUALITY));
    if (!blob || blob.size >= file.size) return file;
    const nombre = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], nombre, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}
