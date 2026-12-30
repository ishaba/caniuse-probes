export const MODULE = 'relayCases';
const pascal = (id: string): string => id.replace(/(?:^|-)(\w)/g, (_, letter: string) => letter.toUpperCase());

export const artifactNames = (caseId: string) => ({
  query: `${MODULE}${pascal(caseId)}Query`,
  fragment: (name: string): string => `${MODULE}${pascal(caseId)}_${name}`,
});
