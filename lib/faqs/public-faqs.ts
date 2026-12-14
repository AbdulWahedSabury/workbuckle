import 'server-only';
import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { CACHE_TAGS, PUBLIC_CACHE_SECONDS } from '@/lib/public-cache';
import type { AccordionItem } from '@/components/ui/Accordion';

/**
 * Visible FAQs in display order (sortOrder, then creation time), shaped for the
 * Accordion. Question and answer are in `locale` when translated, else English.
 */
async function queryPublicFaqs(locale: string): Promise<AccordionItem[]> {
  const faqs = await prisma.faq.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      question: true,
      answer: true,
      translations: { where: { locale }, select: { question: true, answer: true } },
    },
  });
  return faqs.map(({ id, question, answer, translations: [text] }) => ({
    id,
    question: text?.question.trim() ? text.question : question,
    answer: text?.answer.trim() ? text.answer : answer,
  }));
}

/** Cached across requests per locale (see lib/public-cache.ts). */
export const listPublicFaqs: (locale: string) => Promise<AccordionItem[]> = unstable_cache(
  queryPublicFaqs,
  ['public-faqs'],
  { tags: [CACHE_TAGS.faqs], revalidate: PUBLIC_CACHE_SECONDS }
);
