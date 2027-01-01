import { z } from 'zod';

/** Times are seconds, rounded to 0.01. Converting to frames is left to the renderer. */
export const roundTime = (t: number): number => Math.round(t * 100) / 100;

const time = z.number().nonnegative().transform(roundTime);
const id = z.string().min(1);

export const InstructionSchema = z.strictObject({
  id,
  text: z.string(),
  /** Set when the AI could not carry the instruction out. It stays open. */
  blocked: z.strictObject({ version: z.int().positive(), reason: z.string() }).optional(),
  /** Set when an answer was not good enough: what was asked and answered before. `text` then says what is still wrong, or is empty. */
  again: z.strictObject({ text: z.string(), response: z.string(), version: z.int().positive() }).optional(),
});

export const FadeSchema = z.strictObject({
  duration: time.default(0),
  instruction: z.string().default(''),
});

const BarTypeSchema = z.enum(['video', 'subtitle', 'audio', 'instruction']);

/** An AI edit to one bar, ready to be put in place. */
const PatchSchema = z
  .strictObject({ type: BarTypeSchema, text: z.string(), material: z.string(), start: time, duration: time, in: FadeSchema, out: FadeSchema })
  .partial();

export const HistoryEntrySchema = z.strictObject({
  id,
  /** `instruction`: a request that was handled. `proposal`: an AI edit that lost to a human edit. `question`: one from the AI, with the human's answer. */
  kind: z.enum(['instruction', 'proposal', 'question']).default('instruction'),
  text: z.string(),
  response: z.string().default(''),
  version: z.int().positive(),
  /** Only for a proposal that can still be adopted: the edit itself, or `remove` for deleting the bar. */
  patch: PatchSchema.optional(),
  remove: z.literal(true).optional(),
});

/** Asked by the AI, which does not wait: it goes on as `assumed` until the human answers otherwise. */
export const QuestionSchema = z.strictObject({
  id,
  text: z.string().min(1),
  /** What it is about: a bar, a moment in seconds, or the whole video when both are left out. */
  bar: z.string().optional(),
  at: time.optional(),
  /** Answers to choose from. Any other answer can be typed. */
  options: z.array(z.string().min(1)).default([]),
  assumed: z.string().min(1),
  answer: z.string().min(1).optional(),
});

/** Plots from before bars had a single text kept a separate `name`. Nothing of it is lost. */
function foldName(bar: unknown): unknown {
  if (typeof bar !== 'object' || bar === null || !('name' in bar) || typeof bar.name !== 'string') return bar;
  const { name, text = '', ...rest } = bar as { name: string; text?: string; type?: string };
  const shown = rest.type === 'video' || rest.type === 'audio' ? [name, text].filter(Boolean).join('\n') : text || name;
  return { ...rest, text: shown };
}

export const BarSchema = z.preprocess(foldName, z.strictObject({
  id,
  type: BarTypeSchema,
  /** video: what the shot shows. subtitle: the words on screen. audio: what is heard. instruction: unused. */
  text: z.string().default(''),
  /** video and audio: what to make it from, in free words: a path, a file name, or roughly where to look. */
  material: z.string().default(''),
  start: time,
  /** 0 makes the bar a point in time. */
  duration: time,
  /** Only for arranging the editor. Carries no stacking order. */
  lane: z.int().nonnegative().default(0),
  /** The AI must not change a locked bar. */
  locked: z.boolean().default(false),
  in: FadeSchema.prefault({}),
  out: FadeSchema.prefault({}),
  instructions: z.array(InstructionSchema).default([]),
  history: z.array(HistoryEntrySchema).default([]),
}));

/** What to make of a version. `plot`: only a revised plot, no video. `draft`: small and quick, to check timing and words. `final`: the real thing. */
export const QualitySchema = z.enum(['plot', 'draft', 'final']);

/** What the AI delivered for a version. */
export const RenderSchema = z.strictObject({
  version: z.int().positive(),
  /** Path relative to the project folder. Left out when only the plot was revised. */
  video: z.string().min(1).optional(),
  note: z.string().default(''),
  quality: QualitySchema.optional(),
});

export const PlotSchema = z
  .strictObject({
    schemaVersion: z.literal(1).default(1),
    title: z.string().default(''),
    /** The version being drafted. Handing it to the AI fixes it. */
    version: z.int().positive().default(1),
    fps: z.number().positive().default(30),
    width: z.int().positive().default(1920),
    height: z.int().positive().default(1080),
    /** Shorter side of a draft in pixels. Its shape is that of the finished video. */
    draftSize: z.int().positive().default(540),
    /** Set when the version is handed over. */
    quality: QualitySchema.optional(),
    /** How long the finished video may be, in seconds. 0 means no limit. */
    minLength: time.default(0),
    maxLength: time.default(0),
    /** These three hold for every version. Unlike instructions they are never done. */
    font: z.string().default(''),
    colors: z.string().default(''),
    rules: z.string().default(''),
    bars: z.array(BarSchema).default([]),
    questions: z.array(QuestionSchema).default([]),
    instructions: z.array(InstructionSchema).default([]),
    history: z.array(HistoryEntrySchema).default([]),
    renders: z.array(RenderSchema).default([]),
  })
  .superRefine((plot, ctx) => {
    if (plot.maxLength > 0 && plot.minLength > plot.maxLength) {
      ctx.addIssue({ code: 'custom', path: ['minLength'], message: 'minLength is above maxLength' });
    }
    const barIds = new Set<string>();
    const instructionIds = new Set<string>();
    const checkInstructions = (list: Instruction[], path: (string | number)[]) => {
      list.forEach((item, i) => {
        if (instructionIds.has(item.id)) {
          ctx.addIssue({ code: 'custom', path: [...path, i, 'id'], message: `Duplicate instruction id "${item.id}"` });
        }
        instructionIds.add(item.id);
      });
    };
    checkInstructions(plot.instructions, ['instructions']);
    const questionIds = new Set<string>();
    plot.questions.forEach((question, i) => {
      if (questionIds.has(question.id)) ctx.addIssue({ code: 'custom', path: ['questions', i, 'id'], message: `Duplicate question id "${question.id}"` });
      questionIds.add(question.id);
    });
    plot.bars.forEach((bar, i) => {
      if (barIds.has(bar.id)) {
        ctx.addIssue({ code: 'custom', path: ['bars', i, 'id'], message: `Duplicate bar id "${bar.id}"` });
      }
      barIds.add(bar.id);
      if (roundTime(bar.in.duration + bar.out.duration) > bar.duration) {
        ctx.addIssue({ code: 'custom', path: ['bars', i], message: `Bar "${bar.id}": in + out is longer than the bar` });
      }
      checkInstructions(bar.instructions, ['bars', i, 'instructions']);
    });
  });

/** What the AI sends back with `plot done`. */
export const ReportSchema = z.strictObject({
  version: z.int().positive(),
  /** Left out when only the plot was to be revised. */
  video: z.string().min(1).optional(),
  note: z.string().default(''),
  responses: z
    /** `later`: can only be done in the video, and stays open until one is made. Only when no video is asked for. */
    .array(z.strictObject({ id, status: z.enum(['done', 'blocked', 'later']), response: z.string().min(1) }))
    .default([]),
  /** What the AI was unsure about. It has gone on with what it says under `assumed`. */
  questions: z.array(QuestionSchema.omit({ id: true, answer: true })).default([]),
  /** The handed-over plot with the AI's own edits. Leave out when nothing was edited. */
  plot: PlotSchema.optional(),
});

export type Instruction = z.infer<typeof InstructionSchema>;
export type HistoryEntry = z.infer<typeof HistoryEntrySchema>;
export type Question = z.infer<typeof QuestionSchema>;
export type Fade = z.infer<typeof FadeSchema>;
export type Bar = z.infer<typeof BarSchema>;
export type BarType = Bar['type'];
export type Quality = z.infer<typeof QualitySchema>;
export type Render = z.infer<typeof RenderSchema>;
export type Plot = z.infer<typeof PlotSchema>;
export type Report = z.infer<typeof ReportSchema>;

/** The newest version that has a video, if any. */
export const newestVideo = (plot: Plot): (Render & { video: string }) | undefined =>
  plot.renders.filter((render): render is Render & { video: string } => render.video !== undefined).sort((a, b) => b.version - a.version)[0];

export function newId(prefix: 'b' | 'i' | 'q', taken: Iterable<string> = []): string {
  const used = new Set(taken);
  for (;;) {
    const candidate = `${prefix}_${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;
    if (!used.has(candidate)) return candidate;
  }
}
