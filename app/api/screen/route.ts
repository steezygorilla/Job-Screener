import { NextRequest } from 'next/server';
import Groq from 'groq-sdk';
import type { ScreeningResult } from '@/lib/algorithm';

export const maxDuration = 60;

function getGroq() {
  return new Groq({ apiKey: process.env.GROQ_API_KEY });
}

async function parsePdf(buffer: Buffer): Promise<string> {
  // Use pdfjs-dist legacy build directly — no worker thread needed, works on Vercel serverless
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '';

  const data = new Uint8Array(buffer);
  const doc = await pdfjs.getDocument({
    data,
    useWorkerFetch: false,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;

  const pageTexts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .filter(item => 'str' in item)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map(item => (item as any).str as string)
      .join(' ');
    pageTexts.push(pageText);
  }
  return pageTexts.join('\n');
}

async function screenWithGroq(jdText: string, resumeText: string, fileName: string): Promise<ScreeningResult> {
  const response = await getGroq().chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    temperature: 0.1,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: `You are a hiring screening assistant. Analyze resumes against job descriptions and return structured JSON only. Be concise and direct — each field is one sentence maximum.`,
      },
      {
        role: 'user',
        content: `Analyze this resume against the job description and return a JSON object with exactly this structure:

{
  "decision": "Advance" | "Pass" | "Maybe",
  "hardRequirementsMet": true | false,
  "hardRequirementsDetail": "one sentence: does the candidate meet the non-negotiable requirements explicitly listed (years of experience, certifications, required tools, education)?",
  "relevantExperienceDetail": "one sentence: has this person actually done this type of work before in a similar context — not just same industry, but similar responsibilities and scope?",
  "resultsVsResponsibilitiesType": "Results-oriented" | "Mixed" | "Responsibilities-focused",
  "resultsVsResponsibilitiesDetail": "one sentence: does the candidate demonstrate measurable impact (numbers, percentages, outcomes) or merely list duties and tasks?",
  "interestingFact": "one unique, memorable, or unexpected thing from the resume not directly related to job fit. If nothing qualifies, output exactly: Nothing stood out as distinctive on this resume."
}

Decision rules:
- Advance: hard requirements AND relevant experience are both clearly met
- Pass: hard requirements OR relevant experience is clearly not met
- Maybe: meaningful uncertainty or partial fit on either

JOB DESCRIPTION:
${jdText}

RESUME:
${resumeText}`,
      },
    ],
  });

  const content = response.choices[0]?.message?.content ?? '{}';
  const p = JSON.parse(content);

  return {
    fileName,
    decision: p.decision,
    hardRequirements: { met: p.hardRequirementsMet, detail: p.hardRequirementsDetail },
    relevantExperience: { score: 0, detail: p.relevantExperienceDetail },
    resultsVsResponsibilities: { type: p.resultsVsResponsibilitiesType, detail: p.resultsVsResponsibilitiesDetail },
    interestingFact: p.interestingFact,
  };
}

export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json({ error: 'Could not read the uploaded files.' }, { status: 400 });
  }

  const jdText = (formData.get('jdText') as string | null) ?? '';
  const jdFile = formData.get('jdFile') as File | null;
  const resumeFiles = formData.getAll('resumes') as File[];

  let jobDescription = jdText.trim();

  if (!jobDescription && jdFile) {
    try {
      const buf = Buffer.from(await jdFile.arrayBuffer());
      jobDescription = await parsePdf(buf);
    } catch {
      return Response.json({ error: 'Could not read the job description PDF.' }, { status: 400 });
    }
  }

  if (!jobDescription) {
    return Response.json({ error: 'Please add a job description.' }, { status: 400 });
  }

  if (resumeFiles.length === 0) {
    return Response.json({ error: 'Please upload at least one resume.' }, { status: 400 });
  }

  const results: ScreeningResult[] = [];
  for (const file of resumeFiles) {
    try {
      const buf = Buffer.from(await file.arrayBuffer());
      const resumeText = await parsePdf(buf);
      const result = await screenWithGroq(jobDescription, resumeText, file.name);
      results.push(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      results.push({
        fileName: file.name,
        decision: 'Maybe' as const,
        hardRequirements: { met: false, detail: `Could not screen this resume: ${msg}` },
        relevantExperience: { score: 0, detail: 'Screening failed.' },
        resultsVsResponsibilities: { type: 'Mixed' as const, detail: 'Screening failed.' },
        interestingFact: 'N/A — manual review needed',
      });
    }
  }

  return Response.json({ results });
}
