import { existsSync, mkdirSync, readdirSync } from 'fs';
import { extname, join } from 'path';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { CohereEmbeddings } from '@langchain/cohere';
import { Chroma } from '@langchain/community/vectorstores/chroma';
import { ChromaClient } from 'chromadb';
import { COLLECTION_NAME, CHROMA_URL } from '@/config/chroma';
import { COHERE_API_KEY } from '@/config/cohere';
import { CustomPDFLoader } from '@/utils/customPDFLoader';

export type IngestionResult = {
  chunks: number;
  documents: number;
  pdfPaths: string[];
};

function getPdfPaths(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }

  const entries = readdirSync(dir, { withFileTypes: true });

  return entries.flatMap((entry) => {
    const fullPath = join(dir, entry.name);

    if (entry.isDirectory()) {
      return getPdfPaths(fullPath);
    }

    if (entry.isFile() && extname(entry.name).toLowerCase() === '.pdf') {
      return [fullPath];
    }

    return [];
  });
}

export async function ingestDocuments(
  docsDirectory = join(process.cwd(), 'docs'),
): Promise<IngestionResult> {
  mkdirSync(docsDirectory, { recursive: true });

  const pdfPaths = getPdfPaths(docsDirectory);

  if (pdfPaths.length === 0) {
    throw new Error('No PDF files were found to ingest.');
  }

  const rawDocs = (
    await Promise.all(
      pdfPaths.map(async (pdfPath) => {
        const loader = new CustomPDFLoader(pdfPath);
        return loader.load();
      }),
    )
  ).flat();

  const textSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1000,
    chunkOverlap: 200,
  });

  const docs = await textSplitter.splitDocuments(rawDocs);

  const embeddings = new CohereEmbeddings({
    model: 'embed-english-v3.0',
    apiKey: COHERE_API_KEY,
    batchSize: 48,
  });

  const client = new ChromaClient({ path: CHROMA_URL });

  try {
    await client.deleteCollection({ name: COLLECTION_NAME });
    console.log(`Deleted existing collection: ${COLLECTION_NAME}`);
  } catch {
    console.log(`Collection ${COLLECTION_NAME} did not exist yet. Creating a fresh one.`);
  }

  const totalBatches = Math.ceil(docs.length / 100);

  for (let index = 0; index < docs.length; index += 100) {
    const batch = docs.slice(index, index + 100);

    await Chroma.fromDocuments(batch, embeddings, {
      collectionName: COLLECTION_NAME,
      url: CHROMA_URL,
    });

    console.log(`Ingested batch ${Math.floor(index / 100) + 1} of ${totalBatches}`);
  }

  return {
    chunks: docs.length,
    documents: rawDocs.length,
    pdfPaths,
  };
}
