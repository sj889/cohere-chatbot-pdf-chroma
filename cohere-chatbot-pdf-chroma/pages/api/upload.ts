import type { NextApiRequest, NextApiResponse } from 'next';
import { mkdir, writeFile } from 'fs/promises';
import { extname, join } from 'path';
import { ingestDocuments } from '@/utils/ingestDocuments';

type UploadRequestFile = {
  dataUrl: string;
  name: string;
  type?: string;
};

type UploadRequestBody = {
  files?: UploadRequestFile[];
};

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '25mb',
    },
  },
};

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function validatePdfFile(file: UploadRequestFile) {
  const extension = extname(file.name).toLowerCase();
  const isPdfMimeType =
    file.type === 'application/pdf' ||
    file.dataUrl.startsWith('data:application/pdf');

  if (extension !== '.pdf' || !isPdfMimeType) {
    throw new Error(`Only PDF files are supported. Invalid file: ${file.name}`);
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const { files = [] } = req.body as UploadRequestBody;

    if (!Array.isArray(files) || files.length === 0) {
      res.status(400).json({ error: 'No PDF files were provided.' });
      return;
    }

    const uploadDirectory = join(process.cwd(), 'docs', 'uploads');
    await mkdir(uploadDirectory, { recursive: true });

    const savedFiles = await Promise.all(
      files.map(async (file, index) => {
        validatePdfFile(file);

        const safeName = `${Date.now()}-${index}-${sanitizeFileName(file.name)}`;
        const filePath = join(uploadDirectory, safeName);
        const base64Payload = file.dataUrl.split(',')[1];

        if (!base64Payload) {
          throw new Error(`Invalid PDF payload for file: ${file.name}`);
        }

        await writeFile(filePath, Buffer.from(base64Payload, 'base64'));
        return filePath;
      }),
    );

    const ingestionResult = await ingestDocuments(join(process.cwd(), 'docs'));

    res.status(200).json({
      message: 'PDF upload and ingestion completed successfully.',
      savedFiles,
      ingestion: ingestionResult,
    });
  } catch (error: any) {
    console.error('upload error', error);
    res.status(500).json({ error: error.message || 'Failed to upload PDFs.' });
  }
}
