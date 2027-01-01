/** Ordinary English words with their other forms, for tests of what a question finds. */
const VERBS =
  "log map run tag stop plan ship drop trim scan swap patch cache store compile parse deploy debug test build merge clone index queue route sort filter " +
  "code size bake hike write bike rate price trade manage schedule configure balance serve parse sleep walk swim jog knit sew paint draw cook boil fry grow plant " +
  "water prune teach learn read sing dance train coach lead hire interview budget save invest tax bill pay ship pack travel fly sail drive park camp fish hunt " +
  "listen speak spell pass call press guess miss mix fix box wax fax carry study apply copy try dry marry worry control travel cancel edit commit submit refer " +
  "begin forget permit admit edge judge charge change age use host mount format encrypt sign hash salt block chain mine stake vote rank score grade";
const NOUNS =
  "rose case base box tax bus gas dose nose fuse house horse page name file table note idea city story party movie cookie query library policy category company body " +
  "hero tomato potato shoe wish dish church match branch lens class glass process address access virus status analysis basis crisis series species news bias canvas atlas " +
  "kubernetes redis postgres linux docker python kafka garden kitchen bread cheese coffee wine rice pasta soup salad bean seed tree leaf flower river lake mountain island " +
  "car train plane ship bridge road street market bank school college teacher student doctor nurse patient hospital disease medicine sport football tennis golf chess music " +
  "piano guitar violin drum song film theatre museum painting building string spring king ring wing thing evening morning meeting wedding bed speed need feed hundred server " +
  "computer number paper letter winter summer weather leather mother father sister brother css go c++ c# ai ui s3 d1 api llm sql http js css html james paris mars";

const VOWEL = /[aeiou]/;
/** Doubled before an ending: one short vowel and one consonant, in words of one syllable and those named. */
const doubles = (w: string) => (/^[^aeiou]*[aeiou][^aeiouwxy]$/.test(w) && w.length > 2) || /^(?:control|travel|cancel|commit|submit|refer|begin|forget|permit|admit)$/.test(w);
const plural = (w: string) => (/(?:[sxz]|ch|sh|[^aeiou]o)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`);
function verb(w: string): string[] {
  const stem = doubles(w) ? w + w.at(-1)! : /[^eoy]e$/.test(w) ? w.slice(0, -1) : w;
  const past = /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}i` : stem;
  return [w, plural(w), `${stem}ing`, `${past}ed`, `${past}er`, `${past}ers`];
}

const nouns = NOUNS.split(" ").map((w) => (/^[a-z]{3,}$/.test(w) && VOWEL.test(w) ? [w, plural(w)] : [w]));

export const WORDS: string[] = [...new Set([...VERBS.split(" ").flatMap(verb), ...nouns.flat()])];
/** The forms of one word, each of which finds the others. Not `-er`: a server is not what serves. */
export const FAMILIES: string[][] = [...VERBS.split(" ").map((w) => verb(w).slice(0, 4)), ...nouns.filter((forms) => forms.length > 1), ["go", "goes", "going"], ["tie", "ties", "tied", "tying"]];
