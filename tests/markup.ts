/**
 * Pages in which pictures and links stand in every kind of HTML: what is shown, what the browser or the
 * sanitiser takes away, and what only looks as if it did either. Made from a number, so that a page
 * that fails can be made again.
 */

/** Every element HTML has or had, those DOMPurify treats in some way of its own, and some it has never heard of. */
export const ELEMENTS = (
  "a abbr acronym address annotation-xml applet area article aside audio b base basefont bdi bdo bgsound big blink blockquote body br button canvas caption center cite code col colgroup " +
  "command content data datalist dd decorator del desc details dfn dialog dir div dl dt element em embed fencedframe fieldset figcaption figure font footer foreignobject form frame frameset h1 h2 h3 h4 h5 h6 " +
  "head header hgroup hr html i iframe image img input ins isindex kbd keygen label legend li link listing main map mark marquee math menu menuitem meta meter mglyph mi mn mo ms mtext nav nobr noembed noframes noscript " +
  "object ol optgroup option output p param picture plaintext pre progress q rb rp rt rtc ruby s samp script search section select selectedcontent shadow slot small source spacer span strike strong style sub summary sup svg " +
  "table tbody td template textarea tfoot th thead time title tr track tt u ul var video wbr xmp g path text switch filter fedropshadow mrow mfrac munder altglyph set animate use x-card callout Tabs lin\u212a"
).split(" ");

/** Widths and heights: of nothing, however that is written, and of something. */
export const NOTHING = ["0", "00", " 0", "+0", "-0", "0.0", ".0", "0px", "0%", "0x9", "1e9", "&#48;", "&#x30;", "&#48", "&#x30", "&#0048;", "&#000000000048;", "&#x00000000030;", "&Tab;0", "&NewLine;0", "&#32;0", "&#9;&#48;", "0&period;0", "&plus;0", "&#48;px", "&#48px", "\n0", "0&#0;", "1"];
export const SOMETHING = ["40", "&#52;0", "50%", " 30px", "auto", "", "&#x34;0"];
/** Tags as they stand in a sentence, meant as words. */
const WORDS = ["path", "file", "image", "option", "head", "body", "html", "text", "your-name", "id", "T", "filter", "video", "title/", "string", "url", "name", "b", "li", "optgroup", "noscript", "use", "a"];
const SVGS = ['<svg width="9"><path d="M0 0"/></svg>', '<svg><title>Icon</title><g><path d="M0"></path></g></svg>', "<svg><style>.a{}</style><circle r=1 /></svg>", "<svg/>", "<svg><desc>x<b>y</b></desc></svg>", "<svg><p>x</svg>", "<svg><g></svg>", "<svg><text>w</text></svg>", "<svg><a href=x><text>w</text></a></svg>", "<svg>\n<path/>\n</svg>", "<svg><![CDATA[ > ]]></svg>", "<svg><!-- > --></svg>", "<svg><title>a<g></title></svg>"];

const NAMES = ["a.png", "b.pdf", "sub/c.png", "../d.docx", "e%20f.png", "g&amp;h.png", "i.png", "k.pdf", "/l.png"];

export function markupPage(seed: number): string {
  let state = (seed * 7919 + 17) % 2147483647;
  const below = (n: number) => (state = (state * 48271) % 2147483647) % n;
  const pick = <T>(all: readonly T[]): T => all[below(all.length)];
  const file = () => pick(NAMES);
  const gap = () => pick(["\n\n", "\n\n", "\n", " ", ""]);
  const link = (): string =>
    pick([
      () => `[w](${file()})`, () => `![w](${file()})`, () => `![](${file()})`, () => `[[${file()}]]`, () => `![[${file()}|30]]`, () => `[](${file()})`, () => `[\u200b](${file()})`, () => `[[${file()}|\u200b]]`, () => `[![w](${file()})](${file()})`,
      () => `<img src="${file()}">`, () => `<img src=${file()} alt="">`, () => `<img src="${file()}" width=0>`, () => `<img ${pick(["width", "height"])}="${pick(NOTHING)}" src="${file()}">`, () => `<img src="${file()}" ${pick(["width", "height"])}="${pick(SOMETHING)}">`,
      () => `[\\ ](${file()})`, () => `[&amp;](${file()})`, () => `[&#8203;](${file()})`, () => `[\\*](${file()})`, () => `![\u200b|300](${file()})`, () => `[[${file()}|\u200b|300]]`, () => `[[${file()}|300]]`, () => `![a/b](${file()})`, () => `[![](https://example.org/b.svg)](${file()})`, () => `[![ ](x.svg)](${file()})`,
      () => `<a href="${file()}"><img src="${pick(["https://example.org/b.svg", "x.svg", "data:image/png;base64,AA", "", "y.png", "javascript:1"])}"${pick(["", ' alt=""', ' alt="PDF"', ' alt=" "', ' alt="&nbsp;"', ` width="${pick(NOTHING)}"`, ` height="${pick(SOMETHING)}"`, " hidden"])}></a>`,
      () => `<a href="${file()}">\n<${pick(["div", "picture", "p", "h3"])}>\n<source srcset="x">${link()}</${pick(["div", "picture", "p", "h3"])}></a>`, () => `<a href="${file()}"><picture><source srcset="x"><img src="https://example.org/b.svg"></picture></a>`, () => `<a href="${file()}"><div${pick(["", " hidden"])}>w</div></a>`,
      () => `<a href="${file()}"><img></a>`, () => `<a href="${file()}">${pick(SVGS)}</a>`, () => `<a href="${file()}">${pick(SVGS)} w</a>`, () => `<img hidden src='${file()}'>`, () => `<a href="${file()}">w</a>`, () => `<a href="${file()}"></a>`, () => `<a href="${file()}">w`,
      () => `<a href="${file()}"><!-- c -->w &lt;b</a>`, () => `<a href="${file()}#-->">w</a>`, () => `<a href="${file()}"><b>w</b></a>`, () => `<a href="${file()}">&nbsp;</a>`, () => `[<b>w](${file()})`, () => `[</span>w](${file()})`, () => `[<span hidden>w</span>](${file()})`, () => `\`[w](${file()})\``,
    ])();
  const tag = (name: string, more = "") => `<${name}${more}${pick(["", "", "", " hidden", " class=x", ' title="<!--"', " title='-->'", ' data-x="a>b"', "/", " HIDDEN=no"])}>`;
  const part = (depth: number): string => {
    const inner = () => (depth ? Array.from({ length: 1 + below(3) }, () => part(depth - 1)).join(gap()) : link());
    return pick([
      link, link, () => `${link()} words ${link()}`, () => `- ${link()}\n- ${link()}`, () => `> ${link()}`, () => `| ${link()} | b |\n|---|---|\n| c | ${link()} |`, () => `text[^1]\n\n[^1]: ${link()}`,
      () => { const name = pick(ELEMENTS); return `${tag(name)}${gap()}${inner()}${gap()}</${name}>`; },
      () => { const name = pick(ELEMENTS); return `<div>\n${tag(name)}${gap()}${inner()}${gap()}</${name}>\n</div>`; },
      () => { const name = pick(ELEMENTS); return `${tag(name)}${gap()}${inner()}`; },
      () => `${tag(pick(ELEMENTS))}${gap()}${inner()}${gap()}</${pick(ELEMENTS)}>`,
      () => `</${pick(ELEMENTS)}>${gap()}${inner()}`,
      () => `Copy <${pick(WORDS)}> ${pick(["to", "**to", "*to* <b>x</b>", "`to`", ""])} <${pick(WORDS)}>${pick(["", "**", " there", ` </${pick(WORDS)}>`, "\nand on"])}${pick(["\n\n", "\n\n", " ", "\n"])}${inner()}`,
      () => `${pick(["- ", "1. ", "> ", "# ", "- a\n  - ", "| "])}a <${pick(WORDS)}> b${pick(["\n", "\n\n", " | b |\n|---|---|\n| ", "\n  - "])}${inner()}`,
      () => `${pick(["*", "**", "[", "==", "~~"])}a <${pick(WORDS)}> b${pick(["*", "**", "](x.md)", "==", "~~"])} ${inner()}`,
      () => `${pick(["", "Words ", "- "])}${pick(SVGS)}${gap()}${inner()}`,
      () => `${pick(["", "Words "])}${pick(["<?xml version='1.0'?>", "<!x>", "<!>", "<?php a > b ?>", "</>", "</ x>", "<!DOCTYPE html>", "<![CDATA[ x > y ]]>", "<!ELEMENT a (b)>"])}${gap()}${inner()}`,
      () => `${pick(["<div>\n", "<p>", "<details>\n<summary>S</summary>\n", ""])}${pick(["<!--", "<!-- ", "<!-->", "<!--->", "<!---", "<!--!>", "<!--[if IE]>", "<!-", "<!", "<![CDATA[", "<?php ", "<!DOCTYPE html>"])}${gap()}${inner()}${gap()}${pick(["-->", "-->", "--!>", "->", "<!-->", "<![endif]-->", "]]>", "?>", "", "\n\n<b>--></b>", "\n\n<div>\n-->\n</div>"])}${gap()}${link()}`,
      () => { const name = pick(["script", "style", "iframe", "title", "textarea", "xmp", "noembed", "noframes"]); return `words <${name}>${pick(["", "x", "<!--", "<!-- <script>", "</b>"])}${gap()}${inner()}${gap()}${pick([`</${name}>`, `</${name}>`, `</${name} x>`, `</${name}`, `</${name}y>`, `--></${name}>`, ""])} ${link()}`; },
      () => `<div ${pick(["title=\"", "title='", "title=", "a", "hidden", "/"])}${gap()}${inner()}${gap()}${pick(['">', "'>", ">", ""])}`,
      () => `<table>${gap()}${pick(["", "<tr>", "<tr><td>", "<colgroup>", "<caption>"])}${gap()}${inner()}${gap()}${pick(["</table>", "</td></tr></table>", "</div></table>", ""])}`,
      () => `<svg>${gap()}${pick(["<desc>", "<title>", "<foreignObject>", "<style>", "<p>", "<g>", ""])}${gap()}${inner()}${gap()}${pick(["</svg>", "</desc></svg>", "</foreignObject></svg>", ""])}`,
      () => `<math>${gap()}${pick(["<mi>", "<annotation-xml encoding='text/html'>", "<mtext>", ""])}${gap()}${inner()}${gap()}${pick(["</math>", ""])}`,
      () => `*${pick(ELEMENTS.map((e) => `<${e} hidden>`))}${link()}* ${link()}${gap()}</${pick(ELEMENTS)}>`,
    ])();
  };
  return Array.from({ length: 1 + below(4) }, () => part(below(3))).join(pick(["\n\n", "\n"]));
}
