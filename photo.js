// Réduit une photo dans le navigateur, avant tout envoi.
export async function reduirePhoto(fichier, cote = 1600) {
  const source = await createImageBitmap(fichier, { imageOrientation: 'from-image' }), k = Math.min(1, cote / Math.max(source.width, source.height));
  const c = document.createElement('canvas');
  c.width = Math.round(source.width * k); c.height = Math.round(source.height * k);
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  source.close();
  return new Promise((ok, non) => c.toBlob((b) => (b ? ok(b) : non(new Error('Image illisible'))), 'image/jpeg', 0.8));
}
