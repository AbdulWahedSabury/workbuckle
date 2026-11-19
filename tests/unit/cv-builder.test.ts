import path from 'node:path';
import { describe, expect, it } from 'vitest';
import el from '@/lang/el.json';
import en from '@/lang/en.json';
import suggestionsEn from '@/lang/cv-suggestions/en.json';
import { renderCvPdf } from '@/components/cv-builder/document/render-pdf';
import { cvContent } from '@/components/cv-builder/document/content';
import { planSidebar } from '@/components/cv-builder/document/sidebar-plan';
import { CV_STEPS, sampleCv } from '@/lib/cv-builder/copy';
import { clampCvYear, formatCvDate, parseCvDate } from '@/lib/cv-builder/dates';
import {
  addEntry,
  addSkill,
  moveEntry,
  removeEntry,
  toggleEntryLine,
  toggleSkill,
  updateEntry,
} from '@/lib/cv-builder/edit';
import {
  CV_LIMITS,
  cvFileName,
  dateRange,
  emptyCv,
  parseCv,
  toBullets,
} from '@/lib/cv-builder/model';
import { findCvSuggestions } from '@/lib/cv-builder/suggestion-library';
import { isLineIn, isTextIn, toggleLine, toggleText } from '@/lib/cv-builder/suggestions';
import {
  CV_COLOURS,
  CV_TEMPLATES,
  CV_TEMPLATE_KEYS,
  getCvTemplate,
  type CvTemplateSpec,
} from '@/lib/cv-builder/templates';
import { cvSendSchema, isPdf } from '@/schemas/CvSendSchema';

const FONT_DIR = path.resolve(__dirname, '../../public/fonts/cv');

describe('CV model', () => {
  it('reads back a saved draft and rejects other versions', () => {
    const cv = emptyCv('harbour');
    expect(parseCv(JSON.parse(JSON.stringify(cv)))).toEqual(cv);
    expect(parseCv({ ...cv, version: 99 })).toBeNull();
    expect(parseCv('not a cv')).toBeNull();
  });

  it('drops fields that are too long or of the wrong type instead of failing', () => {
    const cv = emptyCv('harbour');
    const damaged = {
      ...cv,
      summary: 'x'.repeat(CV_LIMITS.paragraph + 1),
      skills: 'Cooking',
      personal: { ...cv.personal, photo: 'https://example.com/me.jpg' },
    };
    const parsed = parseCv(damaged);
    expect(parsed?.summary).toBe('');
    expect(parsed?.skills).toEqual([]);
    expect(parsed?.personal.photo).toBeNull();
  });

  it('formats text for the sheet and the file name', () => {
    expect(toBullets('- Served guests\n\n• Took orders \n')).toEqual(['Served guests', 'Took orders']);
    expect(dateRange('04/2021', '', true, 'Present')).toBe('04/2021 – Present');
    expect(dateRange('', '', false, 'Present')).toBe('');
    expect(cvFileName({ firstName: 'Άννα', lastName: "O'Brien" })).toBe('Άννα-O-Brien-CV.pdf');
    expect(cvFileName({ firstName: '', lastName: '' })).toBe('CV-CV.pdf');
  });
});

describe('CV edits', () => {
  it('adds, updates, moves and removes entries without changing the original', () => {
    const start = emptyCv('harbour');
    const first = addEntry(start, 'experience');
    const second = addEntry(first.cv, 'experience');
    expect(start.experience).toHaveLength(0);

    const named = updateEntry(second.cv, 'experience', first.id!, { role: 'Waiter' });
    const moved = moveEntry(named, 'experience', first.id!, 1);
    expect(moved.experience.map((job) => job.role)).toEqual(['', 'Waiter']);
    expect(moveEntry(moved, 'experience', first.id!, 1)).toBe(moved);
    expect(removeEntry(moved, 'experience', first.id!).experience).toHaveLength(1);
  });

  it('stops adding entries at the limit', () => {
    let cv = emptyCv('harbour');
    for (let i = 0; i < CV_LIMITS.entries; i += 1) cv = addEntry(cv, 'languages').cv;
    expect(addEntry(cv, 'languages')).toEqual({ cv, id: null });
  });

  it('keeps skills unique and toggles them', () => {
    const cv = addSkill(addSkill(emptyCv('harbour'), ' Opera PMS '), 'opera pms');
    expect(cv.skills).toEqual(['Opera PMS']);
    expect(toggleSkill(cv, 'OPERA PMS').skills).toEqual([]);
    expect(addSkill(cv, '   ').skills).toEqual(['Opera PMS']);
  });

  it('toggles a suggested line in a job description', () => {
    const { cv, id } = addEntry(emptyCv('harbour'), 'experience');
    const added = toggleEntryLine(cv, 'experience', id!, 'Took orders');
    expect(added.experience[0].description).toBe('Took orders');
    expect(toggleEntryLine(added, 'experience', id!, 'took orders ').experience[0].description).toBe('');
  });
});

describe('suggestion toggles', () => {
  it('adds and removes lines, ignoring case, within the limit', () => {
    expect(toggleLine('Served guests', 'Took orders', 100)).toBe('Served guests\nTook orders');
    expect(toggleLine('Served guests\nTook orders', 'took orders', 100)).toBe('Served guests');
    expect(toggleLine('abc', 'defgh', 5)).toBe('abc');
    expect(isLineIn('a\nB ', 'b')).toBe(true);
  });

  it('adds and removes a paragraph with tidy spaces', () => {
    const text = toggleText('I am a chef.', 'I love food.', 100);
    expect(text).toBe('I am a chef. I love food.');
    expect(isTextIn(text, 'i love  food.')).toBe(true);
    expect(toggleText(text, 'I love food.', 100)).toBe('I am a chef.');
  });

  it('finds the best match in the built-in library', () => {
    expect(findCvSuggestions(suggestionsEn, 'duties', 'Front desk')?.key).toBe('receptionist');
    expect(findCvSuggestions(suggestionsEn, 'duties', 'recep')?.key).toBe('receptionist');
    expect(findCvSuggestions(suggestionsEn, 'duties', 'zz')).toBeNull();
  });
});

describe('CV dates', () => {
  it('reads and writes month and year', () => {
    expect(parseCvDate('4/2021')).toEqual({ month: 4, year: 2021 });
    expect(parseCvDate('2019')).toEqual({ month: null, year: 2019 });
    expect(parseCvDate('13/2021')).toBeNull();
    expect(parseCvDate('Summer 2019')).toBeNull();
    expect(formatCvDate(4, 2021)).toBe('04/2021');
    expect(clampCvYear(1900, 2030)).toBe(1950);
    expect(clampCvYear(2040, 2030)).toBe(2030);
  });
});

describe('CV templates and copy', () => {
  it.each([
    ['en', en.cvBuilder],
    ['el', el.cvBuilder],
  ])('%s lists every template and step, in order', (_, copy) => {
    expect(copy.templates.items.map((item) => item.key)).toEqual(CV_TEMPLATE_KEYS);
    expect(copy.editor.steps.map((step) => step.key)).toEqual([...CV_STEPS]);
  });

  it('falls back to the default template for an unknown key', () => {
    expect(getCvTemplate('nope')).toBe(CV_TEMPLATES.harbour);
  });

  /** WCAG contrast ratio between two #RRGGBB colours. */
  const contrast = (a: string, b: string): number => {
    const luminance = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map((at) => {
        const c = parseInt(hex.slice(at, at + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  it.each(CV_TEMPLATE_KEYS)('%s keeps its text readable (4.5:1)', (key) => {
    const spec: CvTemplateSpec = CV_TEMPLATES[key];
    expect(contrast(spec.accent, CV_COLOURS.paper)).toBeGreaterThanOrEqual(4.5);
    if (spec.surface) {
      for (const colour of [spec.surface.text, spec.surface.muted, spec.surface.accent]) {
        expect(contrast(colour, spec.surface.background)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('moves sidebar sections that cannot fit on page 1 into the main column', () => {
    const skills = Array.from({ length: 40 }, (_, i) => `A fairly long skill name ${i}`);
    const cv = { ...sampleCv(en.cvBuilder, 'meridian'), skills };
    const plan = planSidebar(cv, cvContent(cv), en.cvBuilder.document, CV_TEMPLATES.meridian);
    expect(plan.side[0]).toBe('contact');
    expect(plan.main).toContain('skills');
  });
});

describe('send schema', () => {
  it('needs a name, an email and consent', () => {
    const fields = { firstName: 'Anna', lastName: 'Petrou', email: 'anna@example.com', consent: true };
    expect(cvSendSchema.safeParse(fields).success).toBe(true);
    expect(cvSendSchema.safeParse({ ...fields, consent: false }).success).toBe(false);
    expect(cvSendSchema.safeParse({ ...fields, email: 'nope' }).success).toBe(false);
    expect(cvSendSchema.safeParse({ ...fields, firstName: '  ' }).success).toBe(false);
  });

  it('recognises a PDF by its first bytes', () => {
    expect(isPdf(new TextEncoder().encode('%PDF-1.7 rest'))).toBe(true);
    expect(isPdf(new TextEncoder().encode('<html>'))).toBe(false);
  });
});

describe('CV PDF', () => {
  it.each(CV_TEMPLATE_KEYS)('renders the %s template as a PDF', async (key) => {
    const blob = await renderCvPdf(sampleCv(en.cvBuilder, key), en.cvBuilder.document, FONT_DIR);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(isPdf(bytes)).toBe(true);
    expect(bytes.length).toBeGreaterThan(5_000);
  });

  it('renders Greek text', async () => {
    const sample = sampleCv(el.cvBuilder, 'summit');
    const cv = { ...sample, personal: { ...sample.personal, firstName: 'Άννα', lastName: 'Πέτρου' } };
    const blob = await renderCvPdf(cv, el.cvBuilder.document, FONT_DIR);
    expect(isPdf(new Uint8Array(await blob.arrayBuffer()))).toBe(true);
  });
});
