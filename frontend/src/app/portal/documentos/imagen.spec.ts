import { comprimirImagen, MAX_IMAGE_SIDE } from './imagen';

function imagenDe(width: number, height: number, nombre = 'foto.png'): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const contexto = canvas.getContext('2d')!;
  const datos = contexto.createImageData(width, height);
  for (let i = 0; i < datos.data.length; i += 4) {
    datos.data[i] = Math.random() * 255;
    datos.data[i + 1] = Math.random() * 255;
    datos.data[i + 2] = Math.random() * 255;
    datos.data[i + 3] = 255;
  }
  contexto.putImageData(datos, 0, 0);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      resolve(new File([blob!], nombre, { type: 'image/png' }));
    }, 'image/png');
  });
}

describe('comprimirImagen', () => {
  it('deja intactos los archivos que no son imágenes', async () => {
    const pdf = new File([new Uint8Array([1, 2, 3])], 'documento.pdf', { type: 'application/pdf' });
    expect(await comprimirImagen(pdf)).toBe(pdf);
  });

  it('reduce el lado mayor de fotos grandes a 2000 px', async () => {
    const original = await imagenDe(3000, 1500, 'grande.png');
    const comprimida = await comprimirImagen(original);
    expect(comprimida.type).toBe('image/jpeg');
    expect(comprimida.name).toBe('grande.jpg');
    expect(comprimida.size).toBeLessThan(original.size);
    const bitmap = await createImageBitmap(comprimida);
    expect(Math.max(bitmap.width, bitmap.height)).toBe(MAX_IMAGE_SIDE);
    bitmap.close();
  });

  it('no agranda imágenes pequeñas', async () => {
    const original = await imagenDe(320, 240, 'chica.png');
    const comprimida = await comprimirImagen(original);
    expect(comprimida).toBe(original);
  });
});
