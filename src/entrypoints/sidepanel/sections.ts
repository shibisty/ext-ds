export const SECTIONS = [
  { id: 'storage', label: 'Storage' },
  { id: 'headers', label: 'Headers' },
  { id: 'redirects', label: 'Redirects' },
  { id: 'styles', label: 'Styles' },
  { id: 'colors', label: 'Colors' },
  { id: 'forms', label: 'Forms' },
  { id: 'mock', label: 'Mock' },
  { id: 'tests', label: 'Tests' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];
