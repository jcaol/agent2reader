/**
 * What a question asked in Ask is about, as terms to look for. The gateway and the Worker use
 * this file too, so a question finds the same pages whoever looks.
 *
 * Search takes what is typed as it is (`queryTerms`): `c++`, `#tag` and `v0.3.4` are meant
 * literally, and every word counts. A question is a sentence: its punctuation is no part of the
 * words, most of its words say nothing about the subject, and Chinese puts no spaces between them.
 */

/** Words of a question that are about asking. Others that are everywhere weigh little by themselves (search.ts). */
const FILLER = new Set(
  (
    "a an the this that these those it its i me my mine we us our you your he she they them their one " +
    "is are was were be been being am do does did done doing has have had having can could will would shall should may might must " +
    "what which who whom whose when where why how there here then than so such as if or and but not no nor " +
    "of in on at to for from by with without into onto about over under between through during " +
    "any some all each every both either more most much many very just also only too " +
    "use used using need want know say said tell explain describe compare please difference differences versus vs like look looks mean means get got let lets " +
    "dont doesnt didnt isnt arent wasnt cant couldnt wont wouldnt shouldnt im ive id youre theres whats hows wheres whos"
  ).split(" "),
);

/**
 * The same in other languages with spaces between words. Most of these words are something else in
 * English (die, comment, sin) or in names (de Bruijn, El Paso, Lake Como), so a list counts only for
 * a question that is in its language: one of its `sure` words is there, which English does not
 * have, and no English filler that the language does not have.
 */
interface Asking {
  sure: Set<string>;
  also: Set<string>;
  /** Letters left of an apostrophe that are a word of their own: l'index, qu'est. */
  elided?: RegExp;
  /** A beginning that is as good as a sure word: tried on the first three words. */
  opens?: RegExp;
  /** The same for a phrase anywhere. */
  says?: RegExp;
}
const asking = (sure: string, also: string, more: Pick<Asking, "elided" | "opens" | "says"> = {}): Asking => ({ sure: new Set(sure.split(" ")), also: new Set(also.split(" ")), ...more });
const ASKING: Asking[] = [
  asking( // German
    "wieso weshalb warum wozu wofür womit wodurch worin worum wem wessen wann woher wohin welche welcher welches welchen welchem " +
      "waren wird werden wurde wurden kann kannst können könnte könnten soll sollte sollten müssen dürfen möchte möchten habe haben hatte macht mache machen " +
      "gibt funktioniert funktionieren bedeutet heißt heisst erkläre erklären erklär beschreibe nenne vergleiche unterschied unterschiede unterscheiden zwischen " +
      "eine einen einem einer eines keine keinen und oder aber nicht auch noch sehr mehr schon ohne für nach beim zum zur vom aus durch gegen " +
      "ich mir wir uns unser unsere dich deine euch sich dieser diese dieses diesen diesem weiß wissen verwendet verwenden benutzt benutzen nutzt nutzen brauche brauchen braucht " +
      "eigentlich jemand passiert läuft bekomme bekommen meinen fürs",
    "wie wer wen wo was war der die das den dem des ein kein von es an am im in um so also hat man will wars bin zu auf als ob denn da dort hier geht tut muss darf mit bei über unter nur " +
      "mich mein meine du dir dein ihr er sie bitte ist sind andere anderen anderer anderes bis oft viel viele sein tun ab",
    {
      opens: /^wie |^(?:was|wer|wo|wann|welches) (?:ist|sind|geht|tun|hat|kann|muss|soll|darf) |^(?:wer|wo|wann) war |^(?:ist|sind|muss|darf|soll) (?:das|der|den|es|ich|man|jemand|mein|unser|ihr) |^hat (?:das|der|jemand|mein|unser|ihr) |^(?:ist|sind|muss|darf|soll) die /,
    },
  ),
  asking( // French
    "pourquoi où quoi quels quelles laquelle lesquels lesquelles combien est-ce " +
      "sont était étaient être ont avons avez avoir peut peux peuvent pouvez doivent " +
      "fonctionne fonctionnent signifie servent utiliser utilisent expliquer expliquez expliquez-moi décris comparez différence différences " +
      "pourriez pourrais utilisons occupe reçois " +
      "une cette dans avec donc aussi très je nous vous ils elles leurs notre votre cela ceci savons savez sait savoir veut",
    "comment que qui quel quelle lequel est es suis a à au aux le la les un de des du en et ou on y par pour sans sur sous plus moins sa ses son si ne ni me te se quand dont peu pas car as moi toi " +
      "sera faut fait font faire doit marche sert utilise explique compare entre ces cet ce chez vers mais tu il elle lui leur mon ma mes ton ta tes nos vos ça dire autre autres " +
      "s'il c'est c'était n'est j'ai dois existe lieu passe possible souvent",
    {
      elided: /^(?:l|d|j|m|t|s|n|c|qu|jusqu|lorsqu|puisqu)'(?=\p{L})/u,
      opens: /^(?:qu|c)'est |^quand |^quel(?:le)? |^qui (?:est |sont |peut |doit |se |s')|^que (?:est|sont|faire|faut|dit|dois|doit|puis|peut|se|signifie|veut) |^comment (?:faire|marche|se|est|sont|ça|font (?:les|des|nos|vos|ils|elles)) |^comment [^ ]+(?:er|ir|re) (?:l'|d'|(?:le|la|les|un|une|des|du|de|mon|ma|mes|nos|notre|ce|cette|ces|son|sa|ses|à|au|aux) )|^(?:est|existe t|a t) (?:il|elle) |^(?:a t on|y a t) |^(?:faut|doit|dois|peut) (?:il|elle|on|je) /,
      says: /(?:^| )est ce qu(?:e |')/,
    },
  ),
  asking( // Spanish
    "qué cómo cuál cuáles cuándo dónde adónde quién quiénes cuánto cuánta cuántos cuántas porqué cuales quien quienes cuando cuanto cuantos " +
      "están está estaba fueron será tiene tienen tener puede puedo pueden podemos deben hacen hacer sirve sirven funciona funcionan significa " +
      "usan usar utiliza utilizar explica explicar explícame compara diferencia diferencias " +
      "una unos unas desde hacia según pero también más sí estos estas él nosotros ustedes usted ellos ellas nuestro nuestra nuestros nuestras sabemos quiero necesito " +
      "tenemos usamos puedes podría podrías decirme",
    "que cual como donde es era eran son ser hay fue debe debo hace usa describe entre al hasta muy ya esto esta este eso esa ese yo tú tu tus mi mis su sus ella sabe saber " +
      "a de del el la las los lo un en y e o u con sin sobre por para no ni si se me te le les nos ha han he has dime dame otro otra otros otras demás cada pasa hago falta existe posible veo tengo",
    {
      opens: /^(?:que|como|cual|quien|quienes|cuando|donde) (?:es|son|se|esta|estan|hay|fue|me|puedo|hago|pasa) |^(?:para|por|con|a|de) que |^hay (?:que|un|algo|algún|alguna|alguien) |^es posible |^hace falta |^existe (?:un|algún|alguna) |^me dan /,
    },
  ),
];

/** The same in Chinese (Cantonese and Mandarin, both scripts). Longest first where one holds another. */
const HAN_FILLER = new RegExp(
  [
    "(?:係|是)?(?:點樣|點|如何|怎麼樣|怎么样|怎麼|怎么|怎樣|怎样)(?:運作|運行|工作|运作|运行)",
    "請問|请问|我想知道|想知道|告訴我|告诉我|介紹一下|介绍一下|解釋一下|解释一下|解釋|解释|一下",
    "點樣|點解|點做|點用|係點|怎麼樣|怎么样|怎麼|怎么|怎樣|怎样|如何|為什麼|为什么|為甚麼|為何|为何",
    "有咩|有乜|係咩|係乜|做咩|什麼|什么|甚麼|邊個|邊啲|邊度|幾時|幾多|哪些|哪個|哪个|哪裡|哪里|是否|是不是|係咪",
    "可唔可以|可不可以|可以|應該|应该|有沒有|有没有|有冇|關於|关于|同埋|以及|還是|还是|定係|之間|之间|分別|區別|区别",
    "[嘅咗啲嗰咩乜嚟喺冇嗎吗呢佢哋唔嘛啊呀吧的了是和與与跟]",
  ].join("|"),
  "gu",
);

/**
 * Japanese: phrases about asking and the endings of verbs. The particles (は, の, を) are left in
 * place here and looked at letter by letter (`japanese`), for they are parts of words as well.
 */
const JA_FILLER = new RegExp(
  [
    "(?:とは|って)?(?:何|なに(?!つい)|なん)(?:ですか|でしょうか|だろうか|なのか|ですかね|が|を|に|で|か)?|とは|について|に関(?:して|する)|に対(?:して|する)|において|における|によって|による|として|という",
    "(?:教えて|説明して|解説して|比較して|まとめて|紹介して)(?:ください|下さい|ほしい|欲しい)?|知りたい(?:です)?|ください|下さい",
    "って(?=いつ|どう|どこ|どの|どれ|どんな|誰|だれ|いく|必要)|どの(?:くらい|ぐらい)の?|どれ(?:くらい|ぐらい)|(?:ば|ても)いい(?:です)?|もらえ(?:る|ます)の?",
    "どうやって|どのように|どのような|どんな|どうして|どうすれば|どうなって|どうなる|どう|なぜ|何故|いつ|どこ|だれ|誰|どれ|どの|どちら|どっち|いくつ|いくら",
    "(?:動作|機能|使用|利用|存在)(?:して(?:い(?:る|ます)(?:か)?)?|し(?:ます(?:か)?|た)|する)|動(?:きます(?:か)?|いて|く)|働(?:きます(?:か)?|いて|く)|使(?:います(?:か)?|われ(?:る|て|ます)|って|う)|(?:分か|わか)(?:って|り|る|ら)|必要(?:なの|な)?|て(?:いる|い?ます)(?:か)?|仕組み|違い(?:ます)?|違う",
    "ですか|でしょうか|でしょう|です|ます(?:か)?|ません(?:か)?|ました(?:か)?|でき(?:る|ます|ない)|ある|あり|いる|され(?:る|て|た)|して|した|する|なる|なり|ほかの?|他の|こと|もの|それ|これ|あれ|その|この|あの|また|および|または|ため|から|まで|より|など|だけ|よく",
  ].join("|"),
  "gu",
);
const HIRAGANA = /^\p{Script=Hiragana}$/u;
const JA_PARTICLE = /^[はがをにへとでのもやか]$/;
/** Hiragana, and nothing that only Chinese writes. A の alone is seen in Chinese as well. */
const isJapanese = (question: string): boolean => /[ぁ-ねは-ゖ]/.test(question) && !/[嘅咗啲嗰咩乜嚟喺冇嗎吗呢佢哋唔嘛啊呀吧係點这這个個么麼们們说說]/.test(question);

/** Two letters at a time, without those that are grammar: は after a word, です, する. */
function japanese(run: string): { pairs: string[]; single: string[]; rest: string[] } {
  const chars = [...run];
  const kana = chars.map((c) => HIRAGANA.test(c));
  const particle = chars.map((c) => JA_PARTICLE.test(c));
  // How many of them stand in a row there: a word written in hiragana alone is longer than an ending.
  const row = kana.map(Number);
  for (let i = 1; i < row.length; i++) if (row[i]) row[i] += row[i - 1];
  for (let i = row.length - 2; i >= 0; i--) if (row[i] && row[i + 1]) row[i] = row[i + 1];
  const out = { pairs: [] as string[], single: [] as string[], rest: [] as string[] };
  const used = new Set<number>();
  for (let i = 0; i + 1 < chars.length; i++) {
    const pair = chars[i] + chars[i + 1];
    const grammar = kana[i] && kana[i + 1] ? row[i] < 4 : (particle[i] && !kana[i + 1]) || (particle[i + 1] && !kana[i]);
    if (grammar) out.rest.push(pair);
    else {
      out.pairs.push(pair);
      used.add(i).add(i + 1);
    }
  }
  chars.forEach((c, i) => !kana[i] && !used.has(i) && out.single.push(c));
  return out;
}

/*
 * Korean has spaces, and hangs its particles on the words, several at a time. They are taken off one
 * by one, a few at most, and never by a repeated group: many are made of others (에서, 이나), and a
 * pattern would try every way to cut a long row of them.
 */
const longestFirst = (list: string): string[] => list.split(" ").sort((a, b) => b.length - a.length);
/** No word about asking is longer. */
const KO_LONGEST = 12;
const KO_ROUNDS = 4;
/** Words about asking, whatever hangs on them... */
const KO_ASKING = new Set(
  ("무엇 무슨 뭐 뭔 뭘 어떻게 어떤 어떠 어느 어디 언제 누가 누구 왜 얼마 몇 대해 대하여 대한 관해 관한 관하여 그리고 또는 혹은 그런데 및 " +
    "이 그 저 우리 내 제 나는 저는 수 것 때 중 더 가장 모두 각각 다른 자주").split(" "),
);
const KO_AFTER_ASKING = longestFirst("은 는 이 가 을 를 의 에 에서 인가요 인가 인지 입니까 이에요 예요 이야 야 나 까 서 한 하 해 나요 이란 이며 까지 부터 가요");
/** ...and those with forms of their own. */
const KO_FORMS = new RegExp(
  "^(?:(?:알려|설명해|말해|가르쳐|비교해|요약해|정리해|소개해)(?:줘|줘요|주세요|주십시오|요)?$|(?:주세요|줘|줘요|싶어요|싶습니다|알고|해야|있어|없어)$" +
    "|(?:작동|동작|사용|설명|비교|존재|필요)(?:하|해|합|할|한|했|되|돼|됩|된)" +
    "|(?:하|합|했|되|됩|돼|있|없|입|인|일|쓰)(?:나요|니까|니다|는|는지|은|어요|습니까|습니다|지|고|을까요|까요|가요|가)$" +
    "|차이(?:점)?(?:은|는|이|가|를|을)?$)",
  "u",
);
/** The endings of any other word: what is left finds it with another one. */
const KO_ENDINGS = longestFirst("하나요 합니까 하려면 하면 하는 되나요 됩니까 되면 되는 이란 이라는 라는 인가요 입니까 이에요 예요 에서는 에서 에게 한테 으로 까지 부터 보다 처럼 하고 이나 은 는 이 가 을 를 의 에 로 와 과 도 만 란 나");

/** The word without its last ending; the word itself when it has none. `least`: so many letters stay. */
function cutEnding(word: string, endings: string[], least = 0): string {
  const ending = endings.find((e) => word.length >= e.length + least && word.endsWith(e));
  return ending ? word.slice(0, -ending.length) : word;
}

function isKoreanAsking(word: string): boolean {
  if (word.length > KO_LONGEST) return false;
  if (KO_FORMS.test(word)) return true;
  let left = word;
  for (let i = 0; i < KO_ROUNDS && !KO_ASKING.has(left); i++) left = cutEnding(left, KO_AFTER_ASKING, 1);
  return KO_ASKING.has(left);
}

/** Redis에서는: nothing but endings, on a word in Latin letters. */
function isKoreanEnding(word: string): boolean {
  if (word.length > KO_LONGEST) return false;
  let left = word;
  for (let i = 0; i < KO_ROUNDS && left; i++) left = cutEnding(left, KO_ENDINGS);
  return !left;
}
const isKorean = (question: string): boolean => /\p{Script=Hangul}/u.test(question) && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(question);

const HAN = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}ー";
const PIECES = new RegExp(`[${HAN}]+|[^\\s${HAN}]+`, "gu");
const IS_HAN = new RegExp(`^[${HAN}]`, "u");
const HAS_HAN = new RegExp(`[${HAN}]`, "u");
/** Never part of a word in a sentence. `. - _ + # @ &` can be, and are looked at where they stand. */
const BREAKS = /[,;:!?"“”„«»()[\]{}<>|/\\`*=~…—–、。，．；：！？「」『』（）《》〈〉【】·]+/gu;

/** So many are looked for: as many bits as a page's `mask` has, with room to spare (search.ts). */
export const MAX_QUESTION_TERMS = 24;

interface Said {
  word: string;
  /** About asking, not about the subject. */
  filler: boolean;
  /** In capitals among other words. */
  name: boolean;
}

/** Words of a piece without Chinese in it, folded, and whether each one is about asking. */
function words(piece: string, shouting: boolean): Said[] {
  const out: Said[] = [];
  // `trade-offs` is found as its parts, `gpt-5` only makes sense whole.
  for (const part of /\d/.test(piece) ? [piece] : piece.split(/-+/)) {
    // `C++?`, `C#.`: these signs belong to the word before them, the ones after do not.
    const bare = part.replace(/^[^\p{L}\p{N}]+/u, "").replace(/([\p{L}\p{N}][+#]*)(?:[^\p{L}\p{N}+#][^\p{L}\p{N}]*)?$/u, "$1").replace(/['’]s$/i, "");
    if (!bare) continue;
    const word = bare.toLowerCase();
    // WHO, IT, R: written in capitals among other words, it is a name.
    const name = !shouting && /^\p{Lu}+$/u.test(bare) && !/^[AIÀ]$/.test(bare);
    out.push({ word, filler: !name && (FILLER.has(word.replace(/['’]/g, "")) || (word.length < 2 && /^[a-z]$/.test(word))), name });
  }
  return out;
}

/** Mark the words about asking in the language the question is in, when that is not English. */
function markAsking(found: Said[]): void {
  const plain = found.map((w) => w.word.replace(/’/g, "'"));
  const start = `${plain.slice(0, 3).join(" ")} `;
  const whole = `${plain.join(" ")} `;
  for (const { sure, also, elided, opens, says } of ASKING) {
    const knows = (w: string) => sure.has(w) || also.has(w);
    // "l'index" is looked for as "index".
    const bare = plain.map((w) => (elided && !knows(w) ? w.replace(elided, "") : w));
    if (!(!found[0]?.name && opens?.test(start)) && !says?.test(whole) && !found.some((w, i) => !w.name && sure.has(plain[i]))) continue;
    // IT and US may be names in any language, WHAT is not.
    if (found.some((w, i) => (!w.name || w.word.length > 2) && FILLER.has(plain[i].replace(/'/g, "")) && !knows(bare[i]))) continue;
    found.forEach((w, i) => {
      if (w.name) return;
      if (knows(bare[i])) w.filler = true;
      else w.word = bare[i];
    });
  }
}

/** The terms of a question as they were typed, folded as the text is (lower case). Empty only when it holds no letter or digit. */
export function questionTerms(question: string): string[] {
  const shouting = question === question.toUpperCase();
  const latin: Said[] = [];
  const han: string[] = [];
  const single: string[] = [];
  /** Japanese pairs with grammar in them, for a question that has nothing else. */
  const rest: string[] = [];
  const ja = isJapanese(question);
  const ko = !ja && isKorean(question);
  const text = question.replace(BREAKS, " ");
  for (const { 0: piece, index } of text.matchAll(PIECES)) {
    if (!IS_HAN.test(piece)) {
      latin.push(...words(piece, shouting));
      continue;
    }
    if (ja) {
      for (const run of piece.replace(JA_FILLER, " ").split(" ")) {
        const found = japanese(run);
        han.push(...found.pairs);
        single.push(...found.single);
        rest.push(...found.rest);
      }
      continue;
    }
    if (ko) {
      if (isKoreanAsking(piece) || (/\S/.test(text[index - 1] ?? " ") && isKoreanEnding(piece))) continue;
      const stem = cutEnding(piece, KO_ENDINGS);
      const chars = [...([...stem].length > 1 ? stem : piece)];
      // 책은: one syllable and a particle that ends few words.
      if (stem.length === 1 && /^.[은는를]$/u.test(piece)) single.push(stem);
      else if (chars.length === 1) single.push(chars[0]);
      else for (let i = 0; i + 1 < chars.length; i++) han.push(chars[i] + chars[i + 1]);
      continue;
    }
    for (const run of piece.replace(HAN_FILLER, " ").split(" ")) {
      const chars = [...run.replace(/^[點係](?=..)/u, "")];
      // Two characters at a time: no dictionary, and the same on every device and server.
      if (chars.length === 1) single.push(chars[0]);
      for (let i = 0; i + 1 < chars.length; i++) han.push(chars[i] + chars[i + 1]);
    }
  }
  // A foreign word in a Chinese question is what it is about.
  if (!HAS_HAN.test(text)) markAsking(latin);
  // "How does caching work?": here the last word is about asking as well.
  const last = latin.at(-1);
  if (last && /^works?$/.test(last.word) && latin.some((w) => w.word === "how")) last.filler = true;

  const said = latin.filter((w) => !w.filler).map((w) => w.word);
  let terms = [...said, ...han];
  if (!terms.length) terms = single;
  // "What is it?", "What is R?": there is nothing else to go by.
  if (!terms.length) terms = latin.map((w) => w.word);
  if (!terms.length) terms = rest;
  if (!terms.length) terms = [...question.toLowerCase()].filter((c) => IS_HAN.test(c));
  return [...new Set(terms)].slice(0, MAX_QUESTION_TERMS);
}

/** Letters and digits only, so it can be told from a part of a longer word. The limit is D1's: a GLOB pattern has at most 50 bytes. */
const WORD = /^[a-z0-9]{1,24}$/;
/** They look like another form of a word and are none: news is not the plural of new. */
const NO_OTHER_FORM = new Set("news series species always perhaps nothing something anything everything".split(" "));

/** What other forms of an English word are found by: `logging` by `logg` (logged, logger) and `log`. */
function reduced(word: string): string[] {
  if (!/^[a-z]{4,24}$/.test(word) || NO_OTHER_FORM.has(word)) return [];
  if (word === "goes" || word === "going") return ["go"];
  if (/^[aeiou][^aeiou](?:ing|ed)$/.test(word)) return [`${word.slice(0, 2)}e`]; // aging, used
  if (/^[^aeiou](?:ying|ied)$/.test(word)) return [`${word[0]}ie`]; // tying, tied
  const [, cut, end] = /^(.{3,})(ing|ed)$/.exec(word) ?? [];
  if (cut) {
    // `string` and `speed` end that way by themselves.
    if (!/[aeiouy]/.test(cut) || (end === "ed" && cut.endsWith("e"))) return [];
    if (end === "ed" && cut.endsWith("i")) return [`${cut.slice(0, -1)}y`, `${cut}e`];
    // sizing, coding: from size and code. If it were cod, the d would be doubled.
    if (/^[^aeiou][aeiou][^aeiouwxy]$/.test(cut)) return [`${cut}e`];
    // easing, edging: whether from eas or ease, a stem this short does not tell.
    if (/^..[cgsvz]$/.test(cut)) return [cut, `${cut}e`];
    return /([^aeiou])\1$/.test(cut) && (cut.length > 4 || !/[lsz]$/.test(cut)) ? [cut, cut.slice(0, -1)] : [cut];
  }
  if (/^..+ies$/.test(word)) return [`${word.slice(0, -3)}y`, word.slice(0, -1)];
  if (/(?:[sxzo]|ch|sh)es$/.test(word)) return [word.slice(0, -2), word.slice(0, -1)];
  if (/ss$/.test(word) || (word.length > 4 && /[ui]s$/.test(word))) return [];
  return word.endsWith("s") ? [word.slice(0, -1)] : [];
}

/** The other way: what `cache` and `query` are no part of, `caching` and `queries`. Other endings leave the word whole. */
function extended(word: string): string[] {
  if (!/^[a-z]{4,24}$/.test(word) || NO_OTHER_FORM.has(word)) return [];
  if (/[^eioy]e$/.test(word)) return [`${word.slice(0, -1)}ing`];
  return /[^aeiou]y$/.test(word) ? [`${word.slice(0, -1)}ie`] : [];
}

/** `ai` is in "said" and `rag` in "storage": letters this few count only as a word of their own, or one of its `inflections`. */
export const isShort = (form: string): boolean => /^[a-z0-9]{1,3}$/.test(form);

/** Is a term told from the longer words it is part of (`exactPattern`)? */
export const isWord = (term: string): boolean => WORD.test(term);

/**
 * A short form and its ordinary endings, whole: `log`, `logs`, `logging`, `logged`. By the rules of
 * spelling alone, so some are no words ("cpued"), which finds nothing and does no harm.
 */
export function inflections(short: string): string[] {
  const [stem, last] = [short.slice(0, -1), short.slice(-1)];
  const plural = short + (/(?:[sxz]|ch|sh|[^aeiou]o)$/.test(short) ? "es" : "s");
  if (/^[a-z]o$/.test(short)) return [short, plural, `${short}ing`]; // going
  if (!/^[a-z]{3}$/.test(short) || !/[aeiouy]/.test(short)) return [short, plural];
  if (/ie$/.test(short)) return [short, plural, `${short}d`, `${short[0]}ying`];
  if (/ee$/.test(short)) return [short, plural, `${short}ing`]; // seed is not from see
  if (last === "e") return [short, plural, `${short}d`, `${stem}ing`];
  if (/[^aeiou]y$/.test(short)) return [short, `${stem}ies`, `${stem}ied`, `${short}ing`];
  const base = /^[^aeiou][aeiou][^aeiouwxy]$/.test(short) ? short + last : short;
  return [short, plural, `${base}ing`, `${base}ed`];
}

/** Besides the word itself. With MAX_QUESTION_TERMS it keeps the longest question within the 100 values D1 takes. */
const MAX_FORMS = 3;

/**
 * All that a term is found by, the most useful first. The word as it was typed is always among them,
 * or a part of it is: whatever is done to a word here, a page that has it is found.
 */
export function formsOf(term: string): string[] {
  const less = reduced(term).filter((f) => f.length > 2 || f === "go");
  const forms = [term, ...[...new Set([...less, ...[term, ...less].flatMap(extended)])].filter((f) => f !== term).slice(0, MAX_FORMS)];
  return forms.filter((f) => !forms.some((other) => other !== f && !isShort(other) && f.includes(other)));
}

const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Finds a term in folded text, in any of its forms, or (`exactPattern`) as it was typed. The
 * Worker asks SQLite the same (worker/src/cloud/search.ts, `holds`).
 */
export function termPattern(term: string): RegExp {
  return new RegExp(formsOf(term).map((f) => (isShort(f) ? `(?:^|[^a-z0-9])(?:${inflections(f).join("|")})(?![a-z0-9])` : literal(f))).join("|"), "g");
}
export const exactPattern = (term: string): RegExp => new RegExp(isWord(term) ? `(?:^|[^a-z0-9])${term}(?![a-z0-9])` : literal(term), "g");
