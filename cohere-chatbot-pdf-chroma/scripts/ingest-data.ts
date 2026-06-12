import { join } from 'path';
import { ingestDocuments } from '@/utils/ingestDocuments';

export const run = async () => {
  try {
    const result = await ingestDocuments(join(process.cwd(), 'docs'));
    console.log(`Found ${result.pdfPaths.length} PDF file(s):`, result.pdfPaths);
    console.log(`Loaded ${result.documents} document(s)`);
    console.log(`Split into ${result.chunks} chunk(s)`);
  } catch (error) {
    console.log('error', error);
    throw new Error('Failed to ingest your data');
  }
};

(async () => {
  await run();
  console.log('Ingestion of documents complete');
})();
