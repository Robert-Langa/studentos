import { auth } from './firebase';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this action.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
  };
}

async function parseApiJson<T>(response: Response, endpointLabel: string): Promise<T> {
  const rawText = await response.text();
  let parsed: unknown = null;

  if (rawText.trim().length > 0) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      if (!response.ok) {
        throw new Error(`Request to ${endpointLabel} failed with status ${response.status}.`);
      }
      throw new Error(
        `Unexpected non-JSON response from ${endpointLabel}. Please reload the workspace and try again.`
      );
    }
  }

  if (!response.ok) {
    const errMsg =
      parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `Request failed with status ${response.status}`;
    throw new Error(errMsg);
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`Empty response received from ${endpointLabel}. Please try again.`);
  }

  return parsed as T;
}

export async function apiPostJson<T>(url: string, body: unknown): Promise<T> {
  const headers = await getAuthHeaders();
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  return parseApiJson<T>(response, url);
}

export async function apiUploadDocument(formData: FormData): Promise<{
  documentId: string;
  storagePath: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  extractedContent: string;
  summary: string;
  keyConcepts: string[];
  extractedDeadlines: Array<{
    title: string;
    date: string;
    type: 'assignment' | 'exam' | 'quiz' | 'milestone';
    sourceExcerpt: string;
    confidence: string;
  }>;
  gradingBreakdown: Array<{
    item: string;
    percentage: string;
    details: string;
    sourceExcerpt: string;
  }>;
  requirements: string[];
  missingOrUnclear: string[];
}> {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/documents/analyze', {
    method: 'POST',
    headers,
    body: formData,
  });

  const data = await parseApiJson<{
    documentId?: string;
    storagePath?: string;
    fileName?: string;
    fileType?: string;
    fileSize?: number;
    extractedContent?: string;
    summary?: string;
    keyConcepts?: string[];
    extractedDeadlines?: Array<{
      title: string;
      date: string;
      type: 'assignment' | 'exam' | 'quiz' | 'milestone';
      sourceExcerpt: string;
      confidence: string;
    }>;
    gradingBreakdown?: Array<{
      item: string;
      percentage: string;
      details: string;
      sourceExcerpt: string;
    }>;
    requirements?: string[];
    missingOrUnclear?: string[];
  }>(response, '/api/documents/analyze');

  if (typeof data.documentId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(data.documentId)) {
    throw new Error('Document analysis did not return a valid document ID. Please reload and try again.');
  }

  return {
    documentId: data.documentId,
    storagePath: String(data.storagePath || ''),
    fileName: String(data.fileName || 'document'),
    fileType: String(data.fileType || 'application/octet-stream'),
    fileSize: Number(data.fileSize) || 0,
    extractedContent: String(data.extractedContent || ''),
    summary: String(data.summary || ''),
    keyConcepts: Array.isArray(data.keyConcepts) ? data.keyConcepts : [],
    extractedDeadlines: Array.isArray(data.extractedDeadlines) ? data.extractedDeadlines : [],
    gradingBreakdown: Array.isArray(data.gradingBreakdown) ? data.gradingBreakdown : [],
    requirements: Array.isArray(data.requirements) ? data.requirements : [],
    missingOrUnclear: Array.isArray(data.missingOrUnclear) ? data.missingOrUnclear : [],
  };
}

export async function apiDeleteUploadedFile(storagePath: string): Promise<void> {
  const parts = storagePath.split('/');
  if (parts.length !== 2) return;
  const headers = await getAuthHeaders();
  await fetch(`/api/documents/file/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`, {
    method: 'DELETE',
    headers,
  });
}

export async function apiOpenStoredDocument(storagePath: string, fileName: string): Promise<void> {
  const parts = storagePath.split('/');
  if (parts.length !== 2) {
    throw new Error('Invalid document path.');
  }
  const headers = await getAuthHeaders();
  const response = await fetch(
    `/api/documents/file/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`,
    { headers }
  );
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || 'Could not retrieve stored file.');
  }
  const blob = await response.blob();
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}

export type GeminiVoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export async function apiTranscribeAudio(audioBlob: Blob, fileName = 'voice-query.webm'): Promise<string> {
  const headers = await getAuthHeaders();
  const formData = new FormData();
  formData.append('audio', audioBlob, fileName);

  const response = await fetch('/api/ai/transcribe', {
    method: 'POST',
    headers,
    body: formData,
  });

  const data = await parseApiJson<{ transcript?: string }>(response, '/api/ai/transcribe');
  return typeof data.transcript === 'string' ? data.transcript.trim() : '';
}

export async function apiSynthesizeSpeech(
  text: string,
  voiceName: GeminiVoiceName = 'Kore'
): Promise<{ audioBase64: string; mimeType: string }> {
  const data = await apiPostJson<{ audioBase64?: string; mimeType?: string }>('/api/ai/speak', {
    text,
    voiceName,
  });
  if (typeof data.audioBase64 !== 'string' || !data.audioBase64) {
    throw new Error('Speech synthesis returned no audio.');
  }
  return {
    audioBase64: data.audioBase64,
    mimeType: data.mimeType || 'audio/wav',
  };
}

