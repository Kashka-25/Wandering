import { describe, expect, it } from 'vitest';
import {
  BUILD_NOTES_DATA_SOURCE,
  feedbackTitle,
  notionPage,
  type FeedbackRow,
} from './notionFeedback';

const row = (extra: Partial<FeedbackRow> = {}): FeedbackRow => ({
  id: '11111111-2222-4333-8444-555555555555',
  body: 'The calendar opens behind the keyboard\n\nSteps: open a place, tap From.',
  kind: 'bug',
  app_version: '0.2.0 (2)',
  platform: 'android',
  created_at: '2026-11-11T09:30:00Z',
  handle: 'mira_maps',
  display_name: 'Mira',
  ...extra,
});

describe('feedback for Notion Build Notes', () => {
  it('titles it with its kind and first line', () => {
    expect(feedbackTitle(row())).toBe('🐞 Bug: The calendar opens behind the keyboard');
    expect(feedbackTitle(row({ platform: 'web' }))).toBe(
      '🐞 Bug [web]: The calendar opens behind the keyboard',
    );
    expect(feedbackTitle(row({ kind: 'love', body: 'x'.repeat(200) }))).toMatch(
      /^💛 Loved: x{87}…$/,
    );
  });

  it('files it under Wandering as beta feedback, once', () => {
    const page = notionPage(row());
    expect(page.parent).toEqual({
      type: 'data_source_id',
      data_source_id: BUILD_NOTES_DATA_SOURCE,
    });
    expect(page.properties.Project).toEqual({ select: { name: 'Wandering' } });
    expect(page.properties.Source).toEqual({ select: { name: 'Beta feedback' } });
    expect(page.properties['Entry ID'].rich_text[0]?.text.content).toBe(
      'wandering-feedback:11111111-2222-4333-8444-555555555555',
    );
    expect(page.properties.Written.date.start).toBe('2026-11-11T09:30:00Z');
  });

  it('keeps the whole message, and says who sent it from which version', () => {
    const page = notionPage(row());
    const texts = page.children.map((b) => b.paragraph.rich_text[0]?.text.content);
    expect(texts).toEqual([
      'The calendar opens behind the keyboard',
      'Steps: open a place, tap From.',
      '@mira_maps (Mira) · Wandering 0.2.0 (2) · android',
    ]);
    const long = notionPage(row({ body: 'y'.repeat(4500) }));
    expect(long.children).toHaveLength(4); // 2,000 + 2,000 + 500, then the sender line
  });
});
