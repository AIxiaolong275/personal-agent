import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { type MemoryDatabase, sha256Hex } from '../storage/database.js';
import type { ImportReport } from './json-importer.js';

/**
 * Split a long Markdown memory migration archive (e.g. V4) by top-level (`# `) and major (`## `) headings
 * so each chapter is stored cleanly as an indexed turn inside Layer 0 (verbatim searchable + chunk-distillable).
 */
export function splitMarkdownSections(markdown: string, maxSectionChars = 12_000): string[] {
  const lines = markdown.split(/\r?\n/);
  const sections: string[] = [];
  let current: string[] = [];
  let currentLen = 0;

  const flush = () => {
    const text = current.join('\n').trim();
    if (text) sections.push(text);
    current = [];
    currentLen = 0;
  };

  for (const line of lines) {
    const isMajorHeading = /^#{1,2}\s+/.test(line);
    if (isMajorHeading && current.length > 0 && currentLen >= 600) {
      flush();
    }
    if (currentLen + line.length + 1 > maxSectionChars && current.length > 0) {
      flush();
    }
    current.push(line);
    currentLen += line.length + 1;
  }
  flush();
  return sections;
}

export function importMarkdownArchive(
  db: MemoryDatabase,
  filePath: string,
  options?: { title?: string; timestamp?: string; workspacePath?: string | null },
): ImportReport {
  const raw = readFileSync(filePath, 'utf8');
  const title = options?.title?.trim() || basename(filePath).replace(/\.md$/i, '');
  const contentHash = sha256Hex(`md:${title}:${raw}`);
  const existing = db.findSessionByHash(contentHash);
  if (existing) {
    return {
      skippedDuplicate: true,
      sessionId: existing.id,
      title: existing.title,
      turnsImported: 0,
      source: 'manual',
    };
  }

  const tsMatch = /(\d{4}-\d{2}-\d{2})/.exec(basename(filePath));
  const timestamp = options?.timestamp ?? (tsMatch ? `${tsMatch[1]}T12:00:00Z` : new Date().toISOString());
  const sessionId = `md_${contentHash.slice(0, 12)}`;
  const sections = splitMarkdownSections(raw);

  db.runInTransaction(() => {
    db.upsertSession({
      id: sessionId,
      title,
      source: 'manual',
      workspacePath: options?.workspacePath ?? null,
      contentHash,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    sections.forEach((sec, idx) => {
      db.appendRawTurn({
        sessionId,
        turnIdx: idx,
        speaker: 'U',
        content: sec,
        timestamp,
      });
    });
  });

  return {
    skippedDuplicate: false,
    sessionId,
    title,
    turnsImported: sections.length,
    source: 'manual',
  };
}
