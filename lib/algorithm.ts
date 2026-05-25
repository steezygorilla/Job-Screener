const STOP_WORDS = new Set([
  'the','and','a','an','in','on','at','to','for','of','with','by','from',
  'is','are','was','were','be','been','being','have','has','had','do','does',
  'did','will','would','could','should','may','might','shall','can','that',
  'this','these','those','it','its','we','they','you','he','she','i','me',
  'him','her','us','them','my','your','his','our','their','as','but','or',
  'nor','so','yet','not','about','after','also','any','before','between',
  'both','during','here','into','more','most','now','off','once','out','over',
  'same','than','then','there','through','under','up','very','well','such',
  'other','each','all','some','few','how','what','when','where','who','which',
  'why','while','if','use','using','used','new','old','high','low','good',
  'great','best','strong','excellent','looking','seeking','join','team','role',
  'position','company','organization','opportunity','including','related',
  'across','support','help','must','required','preferred','plus','need',
  'ability','skills','work','working','within','without','able','ensure',
  'provide','develop','manage','responsible','experience','knowledge','proven',
  'demonstrated','years','year','minimum','least','degree','field','areas',
  'including','etc','ie','eg','per','via','versus','vs','re','co','etc',
  'whether','their','been','into','just','because','even','than','well',
]);

export function extractKeywords(text: string): string[] {
  const freq: Record<string, number> = {};
  text.toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/\s+/)
    .forEach(word => {
      const clean = word.replace(/^[-.]|[-.]$/g, '');
      if (clean.length > 2 && !STOP_WORDS.has(clean)) {
        freq[clean] = (freq[clean] || 0) + 1;
      }
    });
  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .map(([word]) => word);
}

export interface HardRequirementsResult {
  met: boolean;
  detail: string;
}

export function checkHardRequirements(jdText: string, resumeText: string): HardRequirementsResult {
  const jd = jdText.toLowerCase();
  const resume = resumeText.toLowerCase();
  const issues: string[] = [];
  const passed: string[] = [];

  // Year requirements
  const yearMatches = [...jd.matchAll(/(\d+)\s*\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+(?:relevant\s+)?experience)?/g)];
  if (yearMatches.length > 0) {
    const required = Math.max(...yearMatches.map(m => parseInt(m[1])));
    const resumeYears = [...resume.matchAll(/(\d+)\s*\+?\s*(?:years?|yrs?)/g)];
    const found = resumeYears.length > 0 ? Math.max(...resumeYears.map(m => parseInt(m[1]))) : 0;
    if (found >= required) {
      passed.push(`${required}+ years of experience`);
    } else {
      issues.push(`${required}+ years of experience not evident`);
    }
  }

  // Degree requirements
  const degreeChecks = [
    { jdPattern: /ph\.?d|doctorate/i, resumePattern: /ph\.?d|doctorate/i, label: 'PhD' },
    { jdPattern: /master'?s?|m\.?s\b|m\.?b\.?a\b/i, resumePattern: /master'?s?|m\.?s\b|m\.?b\.?a\b/i, label: "master's degree" },
    { jdPattern: /bachelor'?s?|b\.?s\b|b\.?a\b|undergraduate/i, resumePattern: /bachelor'?s?|b\.?s\b|b\.?a\b|undergraduate/i, label: "bachelor's degree" },
  ];
  for (const { jdPattern, resumePattern, label } of degreeChecks) {
    if (jdPattern.test(jd)) {
      if (resumePattern.test(resume)) {
        passed.push(label);
      } else {
        issues.push(`${label} not found`);
      }
      break; // Only check the highest degree mentioned
    }
  }

  // Specific required skills (look for "required" or "must" nearby)
  const requiredSentences = jd
    .split(/[.;\n]/)
    .filter(s => /\brequired\b|\bmust\s+have\b|\bmandatory\b|\bessential\b/.test(s));
  const requiredSkills = requiredSentences
    .flatMap(s => s.split(/\s+/).filter(w => w.length > 3 && !STOP_WORDS.has(w)))
    .filter((w, i, arr) => arr.indexOf(w) === i)
    .slice(0, 5);

  for (const skill of requiredSkills) {
    if (!resume.includes(skill)) {
      if (!issues.some(i => i.includes(skill))) {
        issues.push(`"${skill}" not found in resume`);
        if (issues.length >= 2) break;
      }
    }
  }

  if (issues.length === 0 && passed.length === 0) {
    return { met: true, detail: 'No explicit hard requirements detected in job description.' };
  }
  if (issues.length > 0) {
    return { met: false, detail: `Not met: ${issues[0]}${issues.length > 1 ? ` (and ${issues.length - 1} more)` : ''}.` };
  }
  return { met: true, detail: `Met: ${passed.join(', ')}.` };
}

export interface RelevantExperienceResult {
  score: number;
  detail: string;
}

export function scoreRelevantExperience(jdKeywords: string[], resumeText: string): RelevantExperienceResult {
  const resume = resumeText.toLowerCase();
  const top = jdKeywords.slice(0, 40);
  if (top.length === 0) return { score: 0, detail: 'Could not extract keywords from job description.' };

  const hits = top.filter(kw => resume.includes(kw));
  const score = Math.round((hits.length / top.length) * 100);

  if (score >= 50) {
    return { score, detail: `Strong match (${score}%) — key terms found: ${hits.slice(0, 3).join(', ')}.` };
  } else if (score >= 25) {
    return { score, detail: `Moderate match (${score}%) — some relevant terms present.` };
  } else {
    return { score, detail: `Weak match (${score}%) — limited overlap with job description terms.` };
  }
}

export interface ResultsVsResponsibilitiesResult {
  type: 'Results-oriented' | 'Responsibilities-focused' | 'Mixed';
  detail: string;
}

const IMPACT_VERBS = [
  'increased','grew','reduced','saved','achieved','improved','delivered',
  'launched','drove','generated','exceeded','accelerated','streamlined',
  'cut','raised','doubled','tripled','expanded','created','established',
  'led','built','won','earned','secured','boosted','transformed',
];

export function scoreResultsVsResponsibilities(resumeText: string): ResultsVsResponsibilitiesResult {
  const lower = resumeText.toLowerCase();

  const metrics = [...resumeText.matchAll(/\d+%|\$[\d,]+|[\d,.]+[kmb]\b|\d+x\b/gi)];
  const impactHits = IMPACT_VERBS.filter(v => lower.includes(v));
  const resultsScore = metrics.length + impactHits.length;

  const dutyPhrases = ['responsible for','managed','handled','maintained','assisted','supported','worked on'];
  const dutyHits = dutyPhrases.filter(p => lower.includes(p));

  if (metrics.length >= 2 || resultsScore >= 6) {
    return {
      type: 'Results-oriented',
      detail: `${metrics.length} quantified metric${metrics.length !== 1 ? 's' : ''} and ${impactHits.length} impact word${impactHits.length !== 1 ? 's' : ''} found.`,
    };
  } else if (resultsScore >= 2) {
    return {
      type: 'Mixed',
      detail: `Some results language (e.g. ${impactHits.slice(0, 2).join(', ')}) but limited quantified outcomes.`,
    };
  } else {
    return {
      type: 'Responsibilities-focused',
      detail: `Mostly describes duties${dutyHits.length > 0 ? ` ("${dutyHits[0]}", etc.)` : ''}. Few or no measurable outcomes shown.`,
    };
  }
}

export interface ScreeningResult {
  fileName: string;
  decision: 'Advance' | 'Pass' | 'Maybe';
  hardRequirements: HardRequirementsResult;
  relevantExperience: RelevantExperienceResult;
  resultsVsResponsibilities: ResultsVsResponsibilitiesResult;
  interestingFact: string;
}

export function screenResume(jdText: string, resumeText: string, fileName: string): ScreeningResult {
  const jdKeywords = extractKeywords(jdText);
  const hardReqs = checkHardRequirements(jdText, resumeText);
  const relevantExp = scoreRelevantExperience(jdKeywords, resumeText);
  const resultsVsResp = scoreResultsVsResponsibilities(resumeText);

  let decision: 'Advance' | 'Pass' | 'Maybe';
  if (!hardReqs.met) {
    decision = 'Pass';
  } else if (relevantExp.score >= 30) {
    decision = 'Advance';
  } else {
    decision = 'Maybe';
  }

  return {
    fileName,
    decision,
    hardRequirements: hardReqs,
    relevantExperience: relevantExp,
    resultsVsResponsibilities: resultsVsResp,
    interestingFact: 'N/A — manual review needed',
  };
}
