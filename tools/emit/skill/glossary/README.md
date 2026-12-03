# Glossary: per-pack icon vocabulary in other languages

Optional. One file per pack and language, named `<pack>.<lang>.json`
(`solar.vi.json`, `solar.fr.json`, ...). `<lang>` is a BCP 47 style code (`vi`, `fr`, `pt-BR`).

```json
{
  "cart": ["giỏ hàng", "xe đẩy hàng"],
  "heart": ["trái tim", "yêu thích"]
}
```

- Keys are canonical icon names of that pack. A key that is not an icon name **fails generation**
  with the file, the key and the nearest names. A file for a pack that is not in `icons.config.json`,
  a file name that does not match `<pack>.<lang>.json`, a value that is not an array of strings,
  an empty phrase, or a phrase longer than 6 words fails too.
- Phrases are short (what a person would type to find the icon), not definitions. List the common
  spellings separately. Missing files, missing icons and several languages at once are all fine;
  the file is never required to cover every icon.
- Generation writes them into the catalog (`catalog/<pack>.json`, 7th element of an icon's row:
  `{"vi": [...], "fr": [...]}`), so the skill is still a self-contained folder.
- This is per-icon vocabulary. The intent table `synonyms.json` is different: it maps a user's
  intent ("xóa", "back button") to English terms (the same for every pack); the icons an intent
  names live per pack in `../preferred/<pack>.json` (see the README there).

## How phrases are matched

Matching is done by `scripts/icons.mjs` and ignores case and diacritics on both sides
(`giỏ hàng`, `gio hang` and `GIỎ HÀNG` are the same phrase; `đ` is `d`). Letters of any script are kept
as typed, so a phrase in another script matches the same text.

A word typed WITH diacritics is Vietnamese. Its stripped form matching an English icon name, alias or tag is a coincidence
(`cúp` trophy is not `cup`, `nón` hat is not `non`, `bàn` table is not `ban`): for that icon it is a weak echo (1.5), never an
exact name, never strong, and it does not count as covering part of the query (so it cannot make a result confident), **unless
that icon's own glossary spells the word with the same diacritics** (Solar's `cup` lists `cúp`, so `cúp` finds it) or a synonym
key names the word. Typed without diacritics (`cup`, `non`, `ban`) the word may be English and matches as always. Loanwords
(`wifi`, `bluetooth`, `pin`, `menu`, `video`, `email`) carry no diacritics and are unaffected. The rest of this section is about phrases:

1. A phrase typed whole (the longest run of query words that equals a phrase) is a first-class
   hit for that icon, as strong as one of its aliases: typed with the same diacritics 22, typed
   without 20. Typed with *different* diacritics (a different Vietnamese word that strips to the
   same letters) it still counts, but only as 8. Compare: a tag is 4, an alias 8, an exact icon
   name 40, the first preferred icon of a synonym 30.
   Old and new tone placement are one spelling (`xoá` = `xóa`, `huỷ` = `hủy`, `khoẻ` = `khỏe`); write the
   modern one (a test checks it), once per entry.
2. A single word of a phrase counts like a tag, slightly better (4.5), so "hàng" alone still finds
   the cart. A word found in many icons' phrases ("con", "tay") counts less (3 above 20 icons, 1.5 above 60),
   and a word typed with diacritics the phrases do not use ("rồng" for "rộng") counts 1.5. A weak echo of
   this kind never counts as covering a part of a multi-part query. Two refinements (detail in `../preferred/README.md`, "Syllables of a phrase, rare words alone"): a syllable typed with diacritics inside a known phrase is consumed by it, and a rare Vietnamese word typed alone ("khói") is counted among the phrases that spell it with its diacritics.
3. Words that appear in phrases are known words: they do not lower the confidence of a search, as typed
   (a word only the glossary knows is not known with other diacritics).
4. Beside a `high` / `medium` answer, a row whose only evidence is a weak echo of ONE glossary word (it covers no part of the query,
   names nothing, and the word occurs in more than 12 icons' phrases: a syllable such as `cà`, `trang`, `mới`) is not listed:
   `mouth` for `thêm mới`, `dessert` for `trang chủ`, `carrot` for `cà phê`. Rows that echo two different query words
   (`cốc cà phê` for `cà phê`), or a word few icons' phrases contain (`bay`, `quét`), stay. When the answer is only a guess the loosely
   related rows are all there is, so nothing is cut.
5. A whole sentence is read with a few general rules before its words are matched (frame dropped, action over object, negation variants, split verbs: `../preferred/README.md`, "Sentences").
6. `info <name>` lists the phrases per language, and `info --json` returns `"glossary": {"vi": [...]}`.
