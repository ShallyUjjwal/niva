// Prompt construction for AI garden transformations.
//
// Kept out of the Express route: both providers need the same design brief,
// and the prompt is product logic (preserve the space, apply the answers),
// not transport detail. Answer values arrive from the Garden Builder wizard
// as free-text selections — we sanitize length/format here, never assume a
// fixed vocabulary.

const MAX_ANSWER_LENGTH = 200;

// Wizard answer keys (exact field names sent by the frontend GardenBuilder).
const ANSWER_KEYS = ['spaceType', 'sunlight', 'size', 'maintenance', 'style', 'budget', 'density'];

const LABELS = {
  spaceType: 'Space',
  sunlight: 'Sunlight',
  size: 'Size',
  maintenance: 'Maintenance the user can do',
  style: 'Style',
  budget: 'Budget',
  density: 'Plant density',
};

export function sanitizeAnswers(answers) {
  const clean = {};
  if (!answers || typeof answers !== 'object') return clean;
  for (const key of ANSWER_KEYS) {
    const value = answers[key];
    if (typeof value !== 'string') continue;
    const trimmed = value.trim().replace(/\s+/g, ' ').slice(0, MAX_ANSWER_LENGTH);
    if (trimmed) clean[key] = trimmed;
  }
  return clean;
}

export function buildGardenPrompt(answers) {
  const clean = sanitizeAnswers(answers);
  const requirements = ANSWER_KEYS
    .filter((key) => clean[key])
    .map((key) => `${LABELS[key]}: ${clean[key]}`)
    .join('\n');

  return [
    'Design a realistic garden transformation of the provided space.',
    '',
    'The attached photograph is the EXACT physical space to transform. Preserve the existing architecture,',
    'perspective, proportions, walls, floor, ceiling, railings, doors, windows, fixed furniture and major',
    'structural elements, camera angle and overall spatial layout.',
    '',
    'Garden requirements:',
    requirements || '- (no specific answers; create a tasteful low-maintenance green transformation)',
    '',
    'Transform the space by adding or improving only garden-related elements: plants, pots, planters,',
    'greenery, arrangement, garden styling and warm outdoor lighting, plus decor appropriate to the',
    'selected style. The result must look like a realistic, practical redesign of THIS exact space,',
    'photographed from the same viewpoint.',
    '',
    'Do not redesign the architecture. Do not change the room structure. Do not create an unrelated location.',
  ].join('\n');
}
