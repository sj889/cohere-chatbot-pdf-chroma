import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import ReactMarkdown from 'react-markdown';
import { Document } from '@langchain/core/documents';
import Layout from '@/components/layout';
import LoadingDots from '@/components/ui/LoadingDots';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import styles from '@/styles/Home.module.css';

type ChatTurn = {
  id: string;
  question: string;
  answer?: string;
  sourceDocs?: Document[];
  status: 'pending' | 'complete' | 'error';
  error?: string;
};

export default function Home() {
  const [query, setQuery] = useState('');
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadStage, setUploadStage] = useState<'idle' | 'uploading' | 'ingesting' | 'done'>('idle');
  const messageListRef = useRef<HTMLDivElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const turnsRef = useRef<ChatTurn[]>([]);

  useEffect(() => {
    textAreaRef.current?.focus();
  }, []);

  useEffect(() => {
    turnsRef.current = chatTurns;
    messageListRef.current?.scrollTo({
      top: messageListRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [chatTurns]);

  const pendingCount = chatTurns.filter((turn) => turn.status === 'pending').length;

  const buildHistory = () =>
    turnsRef.current
      .filter((turn): turn is ChatTurn & { answer: string } => turn.status === 'complete' && Boolean(turn.answer))
      .map((turn) => [turn.question, turn.answer] as [string, string]);

  const submitQuestion = async (questionText: string) => {
    const question = questionText.trim();

    if (!question) {
      return;
    }

    const history = buildHistory();
    const turnId = crypto.randomUUID();

    setQuery('');
    setChatTurns((currentTurns) => [
      ...currentTurns,
      {
        id: turnId,
        question,
        status: 'pending',
      },
    ]);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          question,
          history,
        }),
      });

      const data = await response.json();

      if (!response.ok || data.error) {
        const errorMessage =
          data.error || data.message || 'Something went wrong while fetching the answer.';

        setChatTurns((currentTurns) =>
          currentTurns.map((turn) =>
            turn.id === turnId
              ? {
                  ...turn,
                  status: 'error',
                  error: errorMessage,
                }
              : turn,
          ),
        );
        return;
      }

      setChatTurns((currentTurns) =>
        currentTurns.map((turn) =>
          turn.id === turnId
            ? {
                ...turn,
                status: 'complete',
                answer: data.text,
                sourceDocs: Array.isArray(data.sourceDocuments)
                  ? data.sourceDocuments
                  : [],
                error: undefined,
              }
            : turn,
        ),
      );
    } catch (error) {
      console.error('Failed to submit question', error);

      setChatTurns((currentTurns) =>
        currentTurns.map((turn) =>
          turn.id === turnId
            ? {
                ...turn,
                status: 'error',
                error: 'An error occurred while fetching the data. Please try again.',
              }
            : turn,
        ),
      );
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitQuestion(query);
  };

  const handleEnter = async (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      await submitQuestion(query);
    }
  };

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.target.files ?? []);

    if (selectedFiles.length === 0) {
      return;
    }

    setIsUploading(true);
    setUploadMessage(null);
    setUploadError(null);
    setUploadProgress(10);
    setUploadStage('uploading');

    try {
      const formData = new FormData();
      selectedFiles.forEach((file) => {
        formData.append('files', file);
      });

      const response = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      setUploadProgress(50);
      setUploadStage('ingesting');

      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(data.error || 'Failed to upload PDFs.');
      }

      setUploadProgress(100);
      setUploadStage('done');
      setUploadMessage(
        `Uploaded ${selectedFiles.length} PDF${selectedFiles.length === 1 ? '' : 's'} and re-ingested your document collection.`,
      );

      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (error: any) {
      setUploadStage('idle');
      setUploadError(error.message || 'Failed to upload PDFs.');
    } finally {
      setIsUploading(false);
      setTimeout(() => {
        setUploadProgress(0);
        setUploadStage('idle');
      }, 1200);
    }
  };

  return (
    <Layout>
      <div className="mx-auto flex flex-col gap-4">
        <h1 className="text-2xl font-bold leading-[1.1] tracking-tighter text-center">
          Find Answers in Your Documents
        </h1>
        <div className="mx-auto flex w-[75vw] max-w-4xl flex-col gap-3 rounded-md border border-slate-200 bg-white p-4">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-lg font-semibold">Upload PDFs</h2>
              <p className="text-sm text-slate-600">
                Add PDFs from the browser and re-ingest them into Chroma automatically.
              </p>
            </div>
            <label className="cursor-pointer rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">
              {isUploading ? 'Uploading and ingesting...' : 'Choose PDF files'}
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                multiple
                className="hidden"
                onChange={handleUpload}
                disabled={isUploading}
              />
            </label>
          </div>
          {isUploading && (
            <div className="mt-3">
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-slate-900 transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <p className="mt-2 text-sm text-slate-600">
                {uploadStage === 'uploading' && 'Uploading PDF files...'}
                {uploadStage === 'ingesting' && 'Ingesting documents into Chroma...'}
                {uploadStage === 'done' && 'Upload complete.'}
              </p>
            </div>
          )}
          {uploadMessage && (
            <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
              {uploadMessage}
            </p>
          )}
          {uploadError && (
            <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-600">
              {uploadError}
            </p>
          )}
        </div>
        <main className={styles.main}>
          <div className={styles.cloud}>
            <div ref={messageListRef} className={styles.messagelist}>
              <div className={styles.apimessage}>
                <Image
                  src="/bot-image.png"
                  alt="AI"
                  width="40"
                  height="40"
                  className={styles.boticon}
                  priority
                />
                <div className={styles.markdownanswer}>
                  <ReactMarkdown>
                    {'Hey, what would you like to learn today from your repository?'}
                  </ReactMarkdown>
                </div>
              </div>

              {chatTurns.map((turn) => {
                const hasSourceDocs =
                  Array.isArray(turn.sourceDocs) && turn.sourceDocs.length > 0;

                return (
                  <div key={turn.id}>
                    <div className={styles.usermessage}>
                      <Image
                        src="/usericon.png"
                        alt="Me"
                        width="30"
                        height="30"
                        className={styles.usericon}
                        priority
                      />
                      <div className={styles.markdownanswer}>
                        <ReactMarkdown>{turn.question}</ReactMarkdown>
                      </div>
                    </div>

                    {turn.status === 'pending' && (
                      <div className={styles.apimessage}>
                        <Image
                          src="/bot-image.png"
                          alt="AI"
                          width="40"
                          height="40"
                          className={styles.boticon}
                          priority
                        />
                        <div className={styles.markdownanswer}>
                          <LoadingDots color="#000" />
                        </div>
                      </div>
                    )}

                    {turn.status === 'complete' && (
                      <>
                        <div className={styles.apimessage}>
                          <Image
                            src="/bot-image.png"
                            alt="AI"
                            width="40"
                            height="40"
                            className={styles.boticon}
                            priority
                          />
                          <div className={styles.markdownanswer}>
                            <ReactMarkdown>{turn.answer ?? ''}</ReactMarkdown>
                          </div>
                        </div>

                        {hasSourceDocs && (
                          <div className="p-5">
                            <Accordion
                              type="single"
                              collapsible
                              className="flex-col"
                            >
                              {(turn.sourceDocs ?? []).map((doc, docIndex) => (
                                <AccordionItem
                                  key={`${turn.id}-source-${docIndex}`}
                                  value={`${turn.id}-item-${docIndex}`}
                                >
                                  <AccordionTrigger>
                                    <h3>Source {docIndex + 1}</h3>
                                  </AccordionTrigger>
                                  <AccordionContent>
                                    <ReactMarkdown>{doc.pageContent}</ReactMarkdown>
                                    <p className="mt-2">
                                      <b>Source:</b> {String(doc.metadata.source ?? 'Unknown')}
                                    </p>
                                  </AccordionContent>
                                </AccordionItem>
                              ))}
                            </Accordion>
                          </div>
                        )}
                      </>
                    )}

                    {turn.status === 'error' && (
                      <div className="border border-red-400 rounded-md m-5 p-4">
                        <p className="text-red-500">{turn.error}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className={styles.center}>
            <div className={styles.cloudform}>
              <form onSubmit={handleSubmit}>
                <textarea
                  onKeyDown={handleEnter}
                  ref={textAreaRef}
                  autoFocus={false}
                  rows={1}
                  maxLength={512}
                  id="userInput"
                  name="userInput"
                  placeholder={
                    pendingCount > 0
                      ? `Answering ${pendingCount} question${pendingCount === 1 ? '' : 's'}...`
                      : 'Ask a question about your uploaded PDFs'
                  }
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className={styles.textarea}
                />
                <button
                  type="submit"
                  disabled={!query.trim()}
                  className={styles.generatebutton}
                >
                  <svg
                    viewBox="0 0 20 20"
                    className={styles.svgicon}
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z"></path>
                  </svg>
                </button>
              </form>
            </div>
          </div>
        </main>
      </div>
      <footer className="m-auto p-4">
        <a href="https://twitter.com/TheSkillPedia">
          Powered by LangChainAI. Learn Generative AI TheSkillPedia (Twitter: @TheSkillPedia).
        </a>
      </footer>
    </Layout>
  );
}
