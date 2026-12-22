// Optional skill-alias normalisation.
//
// The paper lists "vocabulary mismatch" (e.g. "JS" vs "JavaScript", "Node.js" vs
// "backend JavaScript") as the main limitation of plain TF-IDF and lists
// semantic matching as future work. This is a lightweight, explainable step
// toward that: known aliases are rewritten to one canonical token before
// vectorising. It is OFF by default so the baseline stays identical to the
// paper; users can switch it on in the UI.

// [canonical, ...aliases]  (all matched case-insensitively on whole tokens)
const GROUPS = [
  ['javascript', 'js', 'ecmascript', 'es6'],
  ['typescript'],
  ['nodejs', 'node.js', 'node js', 'node'],
  ['reactjs', 'react.js', 'react js', 'react'],
  ['angularjs', 'angular.js', 'angular'],
  ['vuejs', 'vue.js', 'vue'],
  ['nextjs', 'next.js'],
  ['expressjs', 'express.js'],
  ['golang', 'go lang', 'go-lang'],
  ['cplusplus', 'c++', 'cpp'],
  ['csharp', 'c#', 'c sharp'],
  ['dotnet', '.net', 'dot net', 'asp.net'],
  ['python', 'py', 'python3'],
  ['postgresql', 'postgres', 'psql'],
  ['mongodb', 'mongo', 'mongo db'],
  ['mysql', 'my sql'],
  ['kubernetes', 'k8s', 'kube'],
  ['amazonwebservices', 'aws', 'amazon web services'],
  ['googlecloud', 'gcp', 'google cloud platform', 'google cloud'],
  ['microsoftazure', 'azure', 'microsoft azure'],
  ['machinelearning', 'ml', 'machine learning'],
  ['deeplearning', 'deep learning'],
  ['artificialintelligence', 'ai', 'artificial intelligence'],
  ['naturallanguageprocessing', 'nlp', 'natural language processing'],
  ['computervision', 'computer vision'],
  ['largelanguagemodels', 'llm', 'llms', 'large language models', 'large language model'],
  ['scikitlearn', 'scikit-learn', 'sklearn', 'scikit learn'],
  ['tensorflow', 'tensor flow'],
  ['pytorch', 'torch', 'py torch'],
  ['continuousintegration', 'ci/cd', 'cicd', 'ci cd', 'continuous integration'],
  ['restapi', 'rest api', 'rest apis', 'restful', 'restful api', 'restful apis'],
  ['sqlserver', 'ms sql', 'mssql', 'sql server'],
  ['userinterface', 'ui', 'user interface'],
  ['userexperience', 'ux', 'user experience'],
  ['objectorientedprogramming', 'oop', 'oops', 'object oriented programming', 'object-oriented programming'],
  ['dataanalysis', 'data analytics', 'data analysis'],
  ['qualityassurance', 'qa', 'quality assurance'],
  ['infosec', 'information security', 'cyber security', 'cybersecurity'],
  ['siem', 'security information and event management'],
  ['sdlc', 'software development life cycle'],
  ['devops', 'dev ops'],
  ['html', 'html5'],
  ['css', 'css3'],
  ['githubactions', 'github actions'],
  ['github', 'git hub'],
];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const WORD = '\\p{L}\\p{N}_';

// Longest aliases first so "node.js" wins over "node".
const RULES = GROUPS.flatMap(([canon, ...aliases]) => [canon, ...aliases].map((a) => [a, canon]))
  .sort((x, y) => y[0].length - x[0].length)
  .map(([alias, canon]) => ({
    canon,
    re: new RegExp(`(?<![${WORD}])${escapeRe(alias)}(?![${WORD}+#])`, 'giu'),
  }));

// Aliases that end in + or # are matched with their own lookahead.
const SYMBOL_RULES = [
  { canon: 'cplusplus', re: /(?<![\p{L}\p{N}_])c\+\+(?![\p{L}\p{N}_])/giu },
  { canon: 'csharp', re: /(?<![\p{L}\p{N}_])c#(?![\p{L}\p{N}_])/giu },
  { canon: 'dotnet', re: /(?<![\p{L}\p{N}_])\.net(?![\p{L}\p{N}_])/giu },
];

export function normalizeAliases(text) {
  let out = String(text);
  for (const { canon, re } of SYMBOL_RULES) out = out.replace(re, ` ${canon} `);
  for (const { canon, re } of RULES) out = out.replace(re, ` ${canon} `);
  return out;
}

/** Canonical form of a single skill phrase, e.g. "Node.js" -> "nodejs". */
export function canonicalSkill(skill) {
  return normalizeAliases(String(skill).toLowerCase()).replace(/\s+/g, ' ').trim();
}
