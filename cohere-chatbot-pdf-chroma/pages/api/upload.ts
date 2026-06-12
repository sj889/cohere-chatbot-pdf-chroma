import type { NextApiRequest, NextApiResponse } from 'next';
import { copyFile, mkdir } from 'fs/promises';
import { extname, join } from 'path';
import formidable, { File } from 'formidable';
import { ingestDocuments } from '@/utils/ingestDocuments';

type UploadRequestFile = File & {
  originalFilename: string | null;
  mimetype: string | null;
};

export const config = {
  api: {
    bodyParser: false,
  },
};

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function validatePdfFile(name: string, mimeType: string | null) {
  const extension = extname(name).toLowerCase();
  const isPdfMimeType = mimeType === 'application/pdf';

  if (extension !== '.pdf' || !isPdfMimeType) {
    throw new Error(`Only PDF files are supported. Invalid file: ${name}`);
  }
}

async function parseForm(req: NextApiRequest): Promise<UploadRequestFile[]> {
  const form = formidable({ multiples: true, maxFileSize: 200 * 1024 * 1024 });

  return new Promise((resolve, reject) => {
    form.parse(req, (error, fields, files) => {
      if (error) {
        reject(error);
        return;
      }

      const rawFiles = files.files || files.file || [];
      const fileArray = Array.isArray(rawFiles) ? rawFiles : [rawFiles];

      resolve(fileArray as UploadRequestFile[]);
    });
  });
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
    const files = await parseForm(req);

    if (!Array.isArray(files) || files.length === 0) {
      res.status(400).json({ error: 'No PDF files were provided.' });
      return;
    }

    const uploadDirectory = join(process.cwd(), 'docs', 'uploads');
    await mkdir(uploadDirectory, { recursive: true });

    const savedFiles = await Promise.all(
      files.map(async (file, index) => {
        const name = file.originalFilename ?? `upload-${index}.pdf`;
        validatePdfFile(name, file.mimetype);

        const safeName = `${Date.now()}-${index}-${sanitizeFileName(name)}`;
        const filePath = join(uploadDirectory, safeName);
        const sourcePath = file.filepath;

        await copyFile(sourcePath, filePath);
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
