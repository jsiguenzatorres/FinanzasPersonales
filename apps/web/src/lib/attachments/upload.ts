import { uploadAttachmentAction, type UploadAttachmentResult } from './actions';
import { compressImageFile } from './compress-image';

/** Sube un archivo desde el navegador, reduciendo antes las fotos grandes. */
export async function uploadAttachment(file: File, entityType: string, entityId: string): Promise<UploadAttachmentResult> {
  const data = new FormData();
  data.append('file', await compressImageFile(file));
  data.append('entity_type', entityType);
  data.append('entity_id', entityId);
  return uploadAttachmentAction(data).catch(() => ({
    ok: false as const,
    error: 'No se pudo subir el archivo. Revisa tu conexión.',
  }));
}
