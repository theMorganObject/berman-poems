import { literaryInput, type SourcePoem, type Suggestion, type TaxonomyEntry } from './model.ts';

interface Rule {
  slug: string;
  cues: RegExp;
  strongTitle?: RegExp;
  dedication?: boolean;
}

const rules: Rule[] = [
  { slug: 'marthas-vineyard', cues: /\b(?:martha(?:['’]s|s)? vineyard|aquinnah|edgartown|chilmark|vineyard haven|oak bluffs)\b/giu },
  { slug: 'grants-pass', cues: /\bgrants? pass\b/giu },
  { slug: 'morgantown', cues: /\bmorgantown\b/giu },
  { slug: 'arcata-mckinleyville', cues: /\b(?:arcata|mc[\s-]?kinleyville)\b/giu },
  { slug: 'china', cues: /\b(?:china|beijing|peking|shanghai|hangzhou|chinese village)\b/giu },
  { slug: 'italy', cues: /\b(?:italy|rome|venice|florence|naples|tuscany|sicily|firenze|roma)\b/giu },
  { slug: 'japan', cues: /\b(?:japan|tokyo|kyoto|osaka|nara|hokkaido)\b/giu },
  { slug: 'russia', cues: /\b(?:russia|mos[ck]ow|leningrad|st\.? petersburg|suzdal|vladimir)\b/giu },
  { slug: 'switzerland-italy', cues: /\b(?:switzerland|swiss alps|lugano|ticino|geneva|zürich|zurich|swiss.?italian border)\b/giu },
  { slug: 'mexico-and-further-south', cues: /\b(?:mexico|oaxaca|costa rica|nicaragua|guatemala|peru|ecuador|chile|argentina|brazil|machu picchu)\b/giu },
  { slug: 'parents', cues: /\b(?:my (?:mother|father|parents)|our parents|my mother's|my father's)\b/giu, dedication: true },
  { slug: 'carroll', cues: /\bcarroll\b/giu, strongTitle: /\b(?:for|with|my) (?:my )?carroll\b/iu, dedication: true },
  { slug: 'grandkids-sylvie', cues: /\b(?:sylvie|(?:my|our) grand(?:son|daughter|children|kids))\b/giu, dedication: true },
  { slug: 'friends-and-lovers', cues: /\b(?:my dear friend|our dear friend|my closest friend|my lover|my sweetheart)\b/giu, dedication: true },
  { slug: 'teachers', cues: /\b(?:my teacher|my professor|our teacher|my mentor)\b/giu, dedication: true },
  { slug: 'public-figures', cues: /\b(?:xi jinping|donald trump|barack obama|vladimir putin|nelson mandela|abraham lincoln|martin luther king)\b/giu },
  { slug: 'craft-of-poetry', cues: /\b(?:craft of poetry|writing poems?|a poem should|work of a poet|poetry|writing a poem|line breaks?)\b/giu },
  { slug: 'nature', cues: /\b(?:ecosystem|wilderness|natural world|wildlife|forest|woodland)\b/giu },
  { slug: 'birds-and-flowers', cues: /\b(?:birds?|flowers?|violets?|woodducks?|snow geese|hummingbirds?|robins?|owls?|herons?|goldfinches)\b/giu },
  { slug: 'gardens', cues: /\b(?:gardens?|gardeners?|garden beds?|planting bulbs|seedlings|flowerbeds?)\b/giu },
  { slug: 'rivers-and-mountains', cues: /\b(?:rivers?|creeks?|mountains?|mountain ranges?|rogue river|klamath river)\b/giu },
  { slug: 'storms-and-weather', cues: /\b(?:storms?|thunderheads?|thunder|weather|rain|snowstorms?|blizzards?|lightning|drought)\b/giu },
  { slug: 'animals', cues: /\b(?:animals?|whales?|dolphins?|salmon|horseshoe crabs?|coyotes?|foxes|cats?|dogs?|deer|spiders?)\b/giu },
  { slug: 'art', cues: /\b(?:paintings?|painters?|watercolou?rs?|printmaking|sculptures?|frescoes?|ink drawings?)\b/giu },
  { slug: 'politics', cues: /\b(?:elections?|voters?|ballots?|senators?|politics|socialism|political parties|administration|legislature)\b/giu },
  { slug: 'spiritual-religious-jewish', cues: /\b(?:shabbos|shabbat|hanukkah|hannukah|chanukah|torah|synagogue|buddha|buddhism|buddhist|shul|prayer|christ|passover|easter)\b/giu },
  { slug: 'philosophy', cues: /\b(?:philosophy|philosophers?|plato|aristotle|kant|nietzsche|wittgenstein|spinoza|existentialism)\b/giu },
  { slug: 'chinese-poets', cues: /\b(?:du fu|tu fu|li bai|li po|wang wei|bai juyi|po chü.?i|liu tsung.?yuan|chinese poets?)\b/giu, strongTitle: /\b(?:du fu|tu fu|li bai|li po|wang wei)\b/iu, dedication: true },
  { slug: 'japanese-poets', cues: /\b(?:bash[oō]|ry[oō]kan|buson|issa|shiki|japanese poets?)\b/giu, strongTitle: /\b(?:bash[oō]|ry[oō]kan|buson|shiki)\b/iu, dedication: true },
  { slug: 'american-poets', cues: /\b(?:walt whitman|emily dickinson|gary snyder|wallace stevens|robert frost|william carlos williams|merwin|american poets?)\b/giu, dedication: true },
  { slug: 'spanish-and-latin-am-poets', cues: /\b(?:neruda|lorca|vallejo|octavio paz|antonio machado|rub[eé]n dar[ií]o)\b/giu, strongTitle: /\b(?:neruda|lorca|vallejo|machado)\b/iu, dedication: true },
  { slug: 'russian-poets', cues: /\b(?:pushkin|akhmatova|mandelstam|tsvetaeva|mayakovsky|brodsky|russian poets?)\b/giu, dedication: true },
  { slug: 'ghosts-and-dreams', cues: /\b(?:dreams?|dreamed|dreamt|nightmares?|ghosts?|haunted)\b/giu, strongTitle: /\b(?:a dream|i dream|dream of|troubling dream|ghosts?|nightmares?)\b/iu },
  { slug: 'native-american', cues: /\b(?:yurok|karuk|tolowa|takelma|pomo|maidu|nez perce|lakota|navajo|cherokee|native american)\b/giu },
  { slug: 'musical-life-and-instruments', cues: /\b(?:lutes?|guitars?|violins?|viola|cello|flutes?|nyckelharpa|mbira|clarinet|banjo|harp|piano|musician|orchestra|symphony|concerto|bach|mozart|vivaldi|telemann|jazz)\b/giu, strongTitle: /\b(?:lute|guitar|violin|cello|flute|nyckelharpa|mbira|harpsichord|jazz)\b/iu },
];

function occurrences(source: string, pattern: RegExp): string[] {
  return Array.from(source.matchAll(pattern), ([match]) => match);
}

export function hasLiteralCue(slug: string, evidence: string): boolean {
  const rule = rules.find((candidate) => candidate.slug === slug);
  return Boolean(rule && occurrences(evidence, rule.cues).length);
}

export function keywordSuggestions(poem: SourcePoem, taxonomy: readonly TaxonomyEntry[]): Suggestion[] {
  const { title, content, dedication } = literaryInput(poem);
  const valid = new Set(taxonomy.map(({ slug }) => slug));
  return rules.flatMap(({ slug, cues, strongTitle, dedication: useDedication }) => {
    if (!valid.has(slug)) return [];
    const titleMatches = occurrences(title, cues);
    const bodyMatches = occurrences(content, cues);
    const dedicationMatches = useDedication ? occurrences(dedication, cues) : [];
    if (!titleMatches.length && bodyMatches.length < 2 && !dedicationMatches.length) return [];
    const confidence = strongTitle?.test(title) ? (bodyMatches.length ? 0.94 : 0.91)
      : titleMatches.length && bodyMatches.length >= 2 ? 0.86
      : titleMatches.length && bodyMatches.length ? 0.8
      : titleMatches.length ? 0.69
      : dedicationMatches.length && bodyMatches.length ? 0.73
      : dedicationMatches.length ? 0.58 : bodyMatches.length >= 4 ? 0.74 : 0.56;
    const cuesFound = [...new Set([...titleMatches, ...dedicationMatches, ...bodyMatches].map((match) => match.toLowerCase()))].slice(0, 3);
    const source = titleMatches.length ? 'Title' : dedicationMatches.length ? 'Dedication' : 'Repeated textual references';
    return [{ slug, confidence, rationale: source + ' identifies ' + cuesFound.join(', ') + '.' }];
  });
}
