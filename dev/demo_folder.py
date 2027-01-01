"""Write a synthetic agent2kb KB (pages, concepts, digests) into a folder.

Never touches a bucket. Used by `npm run demo` (dev/demo.mjs) and the e2e checks. Usage:
    python3 dev/demo_folder.py OUT_DIR [--areas caching,agents]
    python3 dev/demo_folder.py OUT_DIR --notes mixed [--articles 350] [--concepts 2600]

Without `--notes` it is the English KB of demo_english.py (the README's screenshots). `mixed` is
of any size, with Chinese and English in the same pages: the browser checks need both, and count
its pages, so leave it as it is.
"""

import argparse
import random
import sys
from pathlib import Path

import demo_english
from demo_files import bars_png, page_pdf

PREFIX = "kbs/notes/"
TOPICS = [
    ("Redis Cluster", "Redis 叢集"), ("Vector Search", "向量搜尋"), ("Hash Slots", "雜湊槽"),
    ("Agent Memory", "代理記憶"), ("Prompt Caching", "提示快取"), ("Knowledge Graph", "知識圖譜"),
    ("Object Storage", "物件儲存"), ("Retrieval", "檢索"), ("Embeddings", "嵌入向量"),
    ("Reranking", "重新排序"), ("Wiki Compiler", "維基編譯器"), ("Backlinks", "反向連結"),
    ("Offline Sync", "離線同步"), ("Service Worker", "服務工作線程"), ("Markdown", "標記語言"),
    ("Tokenizer", "分詞器"), ("Rate Limit", "速率限制"), ("Sandbox", "沙盒"),
]
TAGS = ["ai-tools", "databases", "agents", "search", "storage", "workflow", "frontend", "security"]


def seed(s3, n_articles: int, n_concepts: int, prefix: str = PREFIX) -> None:
    PREFIX = prefix  # noqa: N806 - this KB's prefix, shadowing the module default
    rnd = random.Random(7)
    concepts = []
    for i in range(n_concepts):
        en, zh = TOPICS[i % len(TOPICS)]
        suffix = "" if i < len(TOPICS) else f" {i // len(TOPICS)}"
        concepts.append((f"{en}{suffix}", f"{zh}{suffix}", f"{en}{suffix}-{zh}{suffix}".replace(" ", "-")))
    articles = []
    for i in range(n_articles):
        en, zh = TOPICS[i % len(TOPICS)]
        day = 1 + (i % 28)
        month = 1 + (i // 28) % 11
        date = f"2026-{month:02d}-{day:02d}"
        stem = f"{date.replace('-', '')}-{en.replace(' ', '-')}-notes-{i:04d}"
        articles.append((stem, f"{en} 實戰筆記 #{i}", date, zh))

    # Subject areas: pages link mostly inside their own, as a real KB does. Without that
    # the link graph has no shape and the map has nothing to show.
    areas = 12
    by_area = [[c for k, c in enumerate(concepts) if k % areas == a] for a in range(areas)]
    articles_by_area = [[x for k, x in enumerate(articles) if k % areas == a] for a in range(areas)]

    s3.upload(f"{PREFIX}wiki/files/latency.png", bars_png([88, 71, 64, 52, 31]))
    s3.upload(f"{PREFIX}wiki/files/measurements.pdf", page_pdf("Latency by option, 5 runs each (invented)"))

    newest = max(range(n_articles), key=lambda i: articles[i][2])
    index = ["# Notes — Index", "", f"## Past 7 Days ({min(4, n_articles)} articles)", ""]
    for stem, title, date, _ in articles[-4:]:
        index.append(f"- {date} [[{stem}|{title}]]")
    index += ["", "## Articles", ""]
    for i, (stem, title, date, zh) in enumerate(articles):
        tags = rnd.sample(TAGS, 3)
        own = by_area[i % areas]
        linked = rnd.sample(own, min(6, len(own))) + rnd.sample(concepts, min(2, len(concepts)))
        links = "、".join(f"[[{c[2]}|{c[0]}]]" for c in linked)
        ghost = f"[[Future Topic {i % 40}]]"
        body = (
            f"---\ntitle: \"{title}\"\nsource: raw/{stem}-{i:08x}.md\ndate: {date}\n"
            f"tags: [{', '.join(tags)}]\noriginal_link: https://example.org/posts/{i}\n"
            f"source_kind: article\n---\n\n> 來源:[example.org](https://example.org/posts/{i}) · {date}\n\n# {title}\n\n"
            f"呢篇文章講 **{zh}** 嘅實際做法,重點係點樣喺 production 用得穩陣。相關概念:{links}。\n\n"
            f"## 重點\n\n- 第一點:設計要簡單,先量度再優化。\n- 第二點:留意 {ghost} 呢個未有頁面嘅題目。\n"
            f"- 第三點:參考 [官方文件](https://example.org/docs/{i})。\n\n"
            "## 例子\n\n```bash\na2kb -p notes ingest --url https://example.org/some-article\na2kb -p notes compile\n```\n\n"
            "| 方案 | 優點 | 缺點 |\n|---|---|---|\n| A | 快 | 貴 |\n| B | 平 | 慢 |\n\n"
            f"## 延伸\n\n上一篇:[[{articles[i - 1][0]}|{articles[i - 1][1]}]]。\n\n"
            + ("詳細內容。" * rnd.randint(40, 400)) + "\n"
        )
        if i == newest:  # the first page most people open
            body = body.replace("## 延伸\n", "## 量度結果\n\n![每個方案嘅延遲](files/latency.png)\n\n原始數字:[量度報告](files/measurements.pdf)。\n\n## 延伸\n")
        s3.upload(f"{PREFIX}wiki/{stem}.md", body)
        s3.upload(
            f"{PREFIX}raw/{stem}-{i:08x}.md",
            f"---\ntitle: \"{title} (source)\"\nsource: https://example.org/posts/{i}\ndate: {date}\n"
            f"original_link: https://example.org/posts/{i}\nsource_kind: raw\n---\n\n"
            f"Original text of post {i} about {articles[i][3]}. " + ("Raw paragraph. " * 200) + "\n",
        )
        index.append(f"- {date} [[{stem}|{title}]] " + " ".join(f"`{t}`" for t in tags))
    index += ["", "## Concepts", ""]
    for i, (en, zh, slug) in enumerate(concepts):
        near = articles_by_area[i % areas]
        refs = rnd.sample(near, min(3, len(near))) + rnd.sample(articles, min(1, len(articles)))
        own = by_area[i % areas]
        related = rnd.sample(own, min(4, len(own))) + rnd.sample(concepts, min(1, len(concepts)))
        body = (
            f"---\ntitle: \"{en} / {zh}\"\ndate: 2026-06-01\ntags: [concept]\nsource_kind: concept\n---\n\n"
            f"**Definition**\n\n{zh}({en})係一個喺多篇文章都出現嘅概念,用嚟描述系統入面一個常見嘅做法。\n\n**Related Articles**\n\n"
            + "\n".join(f"- [[{a[0]}|{a[1]}]] — 提到 {zh}" for a in refs)
            + "\n\n**Related Concepts**\n\n" + "\n".join(f"- [[{c[2]}]]" for c in related) + "\n"
        )
        s3.upload(f"{PREFIX}wiki/concepts/{slug}.md", body)
        index.append(f"- [[concepts/{slug}]] — {en} / {zh} ({len(refs)})")
    s3.upload(f"{PREFIX}wiki/index.md", "\n".join(index) + "\n")
    s3.upload(f"{PREFIX}wiki/log.md", "# Log\n\n- 2026-11-01 compile: ok\n")
    s3.upload(
        f"{PREFIX}outputs/20261101-090000-what-is-redis-cluster.md",
        "---\ntitle: \"What is Redis Cluster?\"\ndate: 2026-11-01\nsource: kb query\n"
        f"source_kind: query_output\n---\n\nRedis Cluster 用 hash slots 分片 [1]。\n\n## Sources\n\n- [1] [[{articles[0][0]}]]\n",
    )
    for week, date in ((42, "2026-10-18"), (43, "2026-10-25"), (44, "2026-11-01")):
        entities = "\n".join(f"- [[{c[2]}|{c[0]}]] — 出現喺 {3 + k} 篇文章" for k, c in enumerate(concepts[:6]))
        s3.upload(
            f"{PREFIX}outputs/weekly/2026-W{week}.md",
            f"---\ntitle: \"KB Digest — Week {week}, 2026\"\ndate: {date}\nsource_kind: digest\n---\n\n"
            f"# KB Digest — Week {week}, 2026\n\n## Headline\n\n第 {week} 週嘅重點係檢索同儲存兩條線開始匯合。\n\n"
            f"## What dominated\n\n今個星期多數文章都圍繞 [[{concepts[0][2]}|{concepts[0][0]}]] 嘅實際部署。"
            "有幾篇由成本角度比較唔同做法,結論大致一致。\n\n另一條線係離線同步,重點喺衝突處理。\n\n"
            f"## Top entities\n\n{entities}\n\n## Suggested follow-ups\n\n- 補一篇講容量規劃。\n- 比較兩種索引。\n",
        )


class FolderWriter:
    """Stands in for an S3 client: `upload` writes the file under a folder instead."""

    def __init__(self, root: Path, prefix: str):
        self.root = root
        self.prefix = prefix

    def upload(self, key: str, body: str | bytes) -> None:
        rel = key[len(self.prefix):] if key.startswith(self.prefix) else key
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body if isinstance(body, bytes) else body.encode("utf-8"))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("out", type=Path)
    ap.add_argument("--notes", choices=["english", "mixed"], default="english")
    ap.add_argument("--areas", help="of the English notes only these subjects, comma-separated")
    ap.add_argument("--articles", type=int, help="with --notes mixed: how many (350)")
    ap.add_argument("--concepts", type=int, help="with --notes mixed: how many (2600)")
    args = ap.parse_args()
    if args.notes == "english" and (args.articles is not None or args.concepts is not None):
        ap.error("--articles and --concepts need --notes mixed")
    if args.notes == "mixed" and args.areas:
        ap.error("--areas is for the English notes")
    args.out.mkdir(parents=True, exist_ok=True)
    if args.notes == "english":
        demo_english.seed(FolderWriter(args.out, PREFIX), PREFIX, args.areas.split(",") if args.areas else None)
    else:
        seed(FolderWriter(args.out, PREFIX), 350 if args.articles is None else args.articles, 2600 if args.concepts is None else args.concepts)
    print(f"demo KB written to {args.out}", file=sys.stderr)


if __name__ == "__main__":
    main()
