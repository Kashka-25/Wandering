// Turns a tester's feedback into a page in Cassidy's Notion "Build Notes" database.
// Pure (no network), so it is unit-tested; the Edge Function does the sending.

/** The Build Notes data source (Notion API 2025-09-03: a database can hold several sources). */
export const BUILD_NOTES_DATA_SOURCE = '7b064bad-ef21-4baf-86da-641d067224a2';
export const NOTION_VERSION = '2025-09-03';

export interface FeedbackRow {
  id: string;
  body: string;
  kind: 'bug' | 'idea' | 'love' | 'other';
  app_version: string | null;
  platform: string | null;
  created_at: string;
  handle: string | null;
  display_name: string | null;
}

const KIND_LABEL: Record<FeedbackRow['kind'], string> = {
  bug: '🐞 Bug',
  idea: '💡 Idea',
  love: '💛 Loved',
  other: '💬 Feedback',
};

/**
 * Notion titles read best short: the kind, then the first line, trimmed. Feedback from the web app
 * (iPhone testers, ADR 0019) is tagged "[web]" so it stands out from the Android app's.
 */
export function feedbackTitle(row: FeedbackRow): string {
  const first = row.body.trim().split('\n')[0]?.trim() ?? '';
  const short = first.length > 90 ? `${first.slice(0, 87).trimEnd()}…` : first;
  const tag = row.platform === 'web' ? ' [web]' : '';
  return `${KIND_LABEL[row.kind] ?? KIND_LABEL.other}${tag}: ${short}`;
}

const text = (content: string) => [{ type: 'text', text: { content: content.slice(0, 2000) } }];

/** Splits long feedback into Notion paragraph blocks (2,000 characters each at most). */
function paragraphs(body: string) {
  const out = [];
  for (const para of body.trim().split(/\n{2,}/)) {
    for (let i = 0; i < para.length; i += 2000) {
      out.push({
        object: 'block',
        type: 'paragraph',
        paragraph: { rich_text: text(para.slice(i, i + 2000)) },
      });
    }
  }
  return out;
}

/** The request body for POST https://api.notion.com/v1/pages. */
export function notionPage(row: FeedbackRow) {
  const who = row.handle
    ? `@${row.handle}${row.display_name ? ` (${row.display_name})` : ''}`
    : 'A tester';
  const meta = [who, row.app_version && `Wandering ${row.app_version}`, row.platform]
    .filter(Boolean)
    .join(' · ');
  return {
    parent: { type: 'data_source_id', data_source_id: BUILD_NOTES_DATA_SOURCE },
    properties: {
      Note: { title: text(feedbackTitle(row)) },
      Project: { select: { name: 'Wandering' } },
      Source: { select: { name: 'Beta feedback' } },
      Written: { date: { start: row.created_at } },
      // So a retry never files the same note twice (the column the other projects use for this).
      'Entry ID': { rich_text: text(`wandering-feedback:${row.id}`) },
    },
    children: [
      ...paragraphs(row.body),
      {
        object: 'block',
        type: 'paragraph',
        paragraph: {
          rich_text: [{ ...text(meta)[0], annotations: { italic: true, color: 'gray' } }],
        },
      },
    ],
  };
}
