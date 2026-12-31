import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DossierRecord } from '../types.js';
import { type MemoryDatabase, sha256Hex } from './database.js';

const SECTION_CURRENT = '## 1. 当前定稿 / 现行状态';
const SECTION_METRICS = '## 2. 硬口径锁';
const SECTION_TIMELINE = '## 3. 时间线与演进反转';
const SECTION_GAPS = '## 4. 未核实设想 / 历史报价 / 已知空白';
const SECTION_LINKS = '## 5. 关联档案与情景触发';

export function renderDossierMarkdown(db: MemoryDatabase, dossier: DossierRecord): string {
  const links = db.getLinkedDossiers(dossier.id);
  const lines: string[] = [
    '---',
    `id: ${dossier.id}`,
    `slug: ${dossier.slug}`,
    `title: ${dossier.title}`,
    `version: ${dossier.version}`,
    `updated_at: ${dossier.updatedAt}`,
    `aliases: ${JSON.stringify(dossier.aliases)}`,
    `workspace_paths: ${JSON.stringify(dossier.workspacePaths)}`,
    '---',
    '',
    `# ${dossier.title}`,
    '',
    SECTION_CURRENT,
    '',
    dossier.currentState.trim() || '（暂无）',
    '',
    SECTION_METRICS,
    '',
  ];

  if (dossier.metricLocks.length === 0) {
    lines.push('（暂无）');
  } else {
    for (const m of dossier.metricLocks) {
      const denom = m.denominator ? ` | 分母: ${m.denominator}` : '';
      const src = m.sourceRef ? ` [${m.sourceRef}]` : '';
      lines.push(`- **${m.metric}**: ${m.value}（口径: ${m.scope}${denom}）${src}`);
    }
  }

  lines.push('', SECTION_TIMELINE, '');
  if (dossier.timeline.length === 0) {
    lines.push('（暂无）');
  } else {
    for (const t of dossier.timeline) {
      const kind = t.kind ? `[${t.kind}] ` : '';
      const reason = t.reason ? ` — 原因: ${t.reason}` : '';
      const src = t.sourceRef ? ` [${t.sourceRef}]` : '';
      lines.push(`- **${t.date}** ${kind}${t.event}${reason}${src}`);
    }
  }

  lines.push('', SECTION_GAPS, '');
  if (dossier.openGaps.length === 0) {
    lines.push('（暂无）');
  } else {
    for (const g of dossier.openGaps) {
      lines.push(`- ${g}`);
    }
  }

  lines.push('', SECTION_LINKS, '');
  if (dossier.situationTriggers.length > 0) {
    lines.push('**情景触发**：');
    for (const tr of dossier.situationTriggers) {
      lines.push(`- ${tr}`);
    }
    lines.push('');
  }
  if (links.length === 0) {
    lines.push('（暂无关联档案）');
  } else {
    for (const lk of links) {
      const arrow = lk.direction === 'out' ? '→' : '←';
      lines.push(`- ${arrow} \`${lk.dossier.slug}\` (${lk.dossier.title}) [${lk.relation}]`);
    }
  }
  lines.push('');

  return lines.join('\n');
}

export class MarkdownMirror {
  private readonly dir: string;
  private readonly dossiersDir: string;

  constructor(dir: string) {
    this.dir = dir;
    this.dossiersDir = join(dir, 'dossiers');
  }

  public syncAll(db: MemoryDatabase): { written: number; removed: number } {
    mkdirSync(this.dossiersDir, { recursive: true });
    let written = 0;
    let removed = 0;

    const dossiers = db.listDossiers(1000);
    const activeFiles = new Set<string>();

    for (const dossier of dossiers) {
      const filename = `${dossier.slug}.md`;
      activeFiles.add(filename);
      const filePath = join(this.dossiersDir, filename);
      const content = renderDossierMarkdown(db, dossier);
      const hash = sha256Hex(content);
      writeFileSync(filePath, content, 'utf8');
      if (dossier.mirrorHash !== hash) {
        db.db
          .prepare('UPDATE dossiers SET mirror_hash = ? WHERE id = ?')
          .run(hash, dossier.id);
      }
      written++;
    }

    // Remove orphaned dossier markdown files (e.g. after forget/tombstone)
    if (existsSync(this.dossiersDir)) {
      for (const file of readdirSync(this.dossiersDir)) {
        if (file.endsWith('.md') && !activeFiles.has(file)) {
          unlinkSync(join(this.dossiersDir, file));
          removed++;
        }
      }
    }

    // CORE_PROFILE.md
    const coreProfile = db.getMeta('core_profile_text') ?? '';
    const playbook = db.getMeta('situation_playbook_text') ?? '';
    const profileDoc = [
      '# 长期综合画像（自动生成，可人工审阅修改）',
      '',
      coreProfile.trim() || '（尚未生成）',
      '',
      '## 情景触发检索规则',
      '',
      playbook.trim() || '（暂无）',
      '',
    ].join('\n');
    writeFileSync(join(this.dir, 'CORE_PROFILE.md'), profileDoc, 'utf8');
    written++;

    // BIO.md
    const bios = db.listActiveBioItems();
    const bioLines = ['# 显式 Bio 规则', ''];
    if (bios.length === 0) {
      bioLines.push('（暂无）');
    } else {
      for (const b of bios) {
        bioLines.push(`- [${b.id}] ${b.content} _(更新: ${b.updatedAt.slice(0, 10)})_`);
      }
    }
    bioLines.push('');
    writeFileSync(join(this.dir, 'BIO.md'), bioLines.join('\n'), 'utf8');
    written++;

    // INDEX.md
    const idxLines = ['# 活态档案索引', ''];
    for (const d of dossiers) {
      const brief = d.currentState.replace(/\s+/g, ' ').trim().slice(0, 90);
      idxLines.push(`- [\`${d.slug}\`](dossiers/${d.slug}.md) **${d.title}**：${brief || '（暂无摘要）'}`);
    }
    idxLines.push('');
    writeFileSync(join(this.dir, 'INDEX.md'), idxLines.join('\n'), 'utf8');
    written++;

    return { written, removed };
  }

  /**
   * Reconcile manual user edits made directly to dossier Markdown files.
   * Only updates currentState when the file hash differs from the last exported hash.
   */
  public reconcileManualEdits(db: MemoryDatabase, nowIso: string): number {
    if (!existsSync(this.dossiersDir)) return 0;
    let updated = 0;

    for (const dossier of db.listDossiers(1000)) {
      const filePath = join(this.dossiersDir, `${dossier.slug}.md`);
      if (!existsSync(filePath)) continue;
      const raw = readFileSync(filePath, 'utf8');
      const hash = sha256Hex(raw);
      if (hash === dossier.mirrorHash) continue;

      const nextCurrent = extractSectionBody(raw, SECTION_CURRENT, SECTION_METRICS);
      if (nextCurrent !== null && nextCurrent !== dossier.currentState) {
        db.upsertDossier({
          id: dossier.id,
          slug: dossier.slug,
          title: dossier.title,
          currentState: nextCurrent,
          updatedAt: nowIso,
          mirrorHash: hash,
        });
        updated++;
      } else {
        db.db.prepare('UPDATE dossiers SET mirror_hash = ? WHERE id = ?').run(hash, dossier.id);
      }
    }
    return updated;
  }
}

function extractSectionBody(markdown: string, startHeader: string, nextHeader: string): string | null {
  const sIdx = markdown.indexOf(startHeader);
  if (sIdx === -1) return null;
  const afterStart = sIdx + startHeader.length;
  const eIdx = markdown.indexOf(nextHeader, afterStart);
  const body = (eIdx === -1 ? markdown.slice(afterStart) : markdown.slice(afterStart, eIdx)).trim();
  return body === '（暂无）' ? '' : body;
}
