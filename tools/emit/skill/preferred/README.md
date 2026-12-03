# Preferred icons: the per-pack half of the intent table

`../synonyms.json` is the shared, pack-neutral intent table: a key (what a person types, diacritic-stripped,
lower case: `close`, `dang xuat`, `shopping cart`) maps to extra English search terms. It names no icon.

This folder says which icons of each pack answer an intent: one file per configured pack, `<pack>.json`,
the same keys in every file:

```json
{
  "close": ["x", "circle-x"],
  "dang xuat": ["log-out"],
  "yoga": []
}
```

- The list is the icons a UI designer would pick for the intent in that pack, **most conventional first**
  (the first scores highest, each later one a little less). Keep it short, 1 to 3 names.
- An **empty list** says explicitly that the pack has no icon for the intent. The intent's terms still apply
  and the query's own words still count as typed, so a real name or tag match is never ranked lower because
  an intent exists.
- Look the names up in the pack's catalog (`catalog/<pack>.json`, or `icons info <name> --pack <id>`); do not guess.
  When the key is itself an icon name of the pack, list that icon first (a literal name scores 40, above any preferred icon).

Generation (`node tools/cli.mjs gen --only skill`) fails on:

- a name that is not an icon of the pack (the message lists the nearest names);
- a key that is not in `synonyms.json`, or is only a context phrase there (an empty value in no preferred file);
- an intent key that one pack's file has and another pack's file lacks, and a pack with no file while another has one.
  A new pack therefore has to answer every existing intent (a list, or `[]`), and a new intent has to be answered by every pack.

## Review aid: `lint-search`

```sh
node tools/cli.mjs lint-search [--pack <id>]
```

Prints, per pack, every preferred key whose accent-stripped text equals an accent-stripped glossary phrase
(`../glossary/<pack>.<lang>.json`) of an icon that is **not** in that key's list, grouped by key: the key, its preferred
icons, then each `glossary <lang> "<phrase>" -> <icon>`. It is a review aid, not a check: it always exits 0 and never
blocks generation. Whether a pair is a bug depends on whether the accented phrase is the same word the key means, which a
program cannot decide (`sua` is `sửa` = edit, not `sữa` = milk, so `sua -> [pencil]` is right and the `milk` line is noise).
A second list at the end of each pack names every key that **equals an icon name of the pack** (typed with spaces or hyphens, or as one closed word) and does not list that icon
first: `"like" -> [heart, like]   (the icon "like" must come first)`. The engine answers such a key with the icon of that name (a literal name scores 40), so the data must say
the same; the first-pick guard test enforces it for every pack. Unlike the first list this one is always a real error: fix the list, then run the command again until it prints
`0 preferred keys equal an icon name of the pack without listing that icon first` for every pack.

A third list names every **empty key** (`[]`, an explicit "this pack has no icon for it", which tells an agent to stop) whose text equals the name of an icon of the pack, has a word that is a name token of one, or equals a glossary phrase of one
(`"parking" -> [] but sign-no-parking (name token "parking")`). Each such key is an **error** until a person has looked at it: either the pack has the icon and the key lists it (`parking` is `p-square`), or the pack really has no icon for the
intent and the key is recorded with its reason in `../empty-reviewed.json` (`{ pack: { key: why } }`; an entry for a key that is no longer empty or no longer listed is an error too, and so is a missing reason in the test). The last line counts the
errors of every pack (`lint-search: 0 errors`); `tools/test/looks.test.mjs` holds it at 0.

Read the output after you add keys or glossary phrases, and fix the lists that are really wrong. Typical lines that are fine:

- the glossary icon is a sibling of the preferred one (`dong ho -> clock` vs `clock-3`, `cai dat -> settings` vs `settings-2`);
- the accented phrase is a different word (`sua`/`sữa`, `gio`/`gió`, `chay`/`cháy`, `trong`/`trống`);
- two icons answer the same intent and the key lists the more conventional one first.

A pair is a real error when the glossary icon is the better answer (`xe may -> scooter` while `motorbike` has "xe máy").

## Sentences

A whole sentence is read before its words are matched (the same rules for every pack and both languages; the tables are in `scripts/icons.mjs`, nothing is listed per query):

- the request frame around the word `icon` / `biểu tượng` / `symbol` / `something` is dropped, not scored: verbs and pronouns right before it (`give me`, `I need`, `tìm`, `tôi cần`) and meta words right after it (`for`, `that represents`, `thể hiện`, `dùng ... gì`). `tìm` is a verb only next to the word icon; `tìm kiếm`, `find` or `button` alone are still the query;
- an ACTION word (save, send, upload, download, delete, edit, share, search, filter, close, show/hide, ...) beside an object noun makes the action's own first preferred icon outrank the object's, and an icon whose name carries the object's noun and the action's mark (`cloud-arrow-up`, `file-arrow-down`, `file-pen`) outrank both; the object's icon stays in the list. An English `-ed` form (`saved posts`) or a Vietnamese `đã` / `được` before the word makes it a state, not an action;
- a NEGATION word (`no`, `without`, `not`, `không`, `không có`, `off`, `tắt`) picks the pack's crossed-out variant (`-off`, `-slash`, `-x`, `-none`, in that order) of the thing the sentence names, and `low` picks `-low` / `-empty` / `-0`;
- a Vietnamese verb split around its object (`tải ... xuống`, `tải ... lên`, `đăng ... lên`) is read as the one verb (`tải xuống`), the words after the direction word are a place (half weight); `bật ... lên`, `tắt ... đi` lose the particle; a phrase this glossary or the intent table spells as typed (`đang tải lên`) is never split;
- the words after `để` / `for` / `cho` and after a location word are context; a function word typed with its own diacritics (`có`, `cần`, `tôi`) is never the concept its stripped form names (`cờ`);
- a sentence answered only through its object noun (the action is not covered), or through a plain icon while it asks for a negation, is never `high`;
- a STATUS word in the main clause (success, error / failed, warning, info, loading, empty; `thành công`, `lỗi`, `thất bại`, `cảnh báo`, `thông tin`, `trống`; table `STATUS_FAMILIES`) is the head of the request. The key it names (`success`, `error`, `warning`, `info`, ...) must keep a list in every pack, because the pack's first pick is the answer. That icon ranks above every icon whose only support is the context: the nouns of the thing the status is about (`payment`, `account`), the frame noun next to it (`message`, `notice`, `banner`, `thông báo`: a frame only beside a status word; `thông báo` alone stays the bell) and the subordinate clause (`after`, `when`, `khi`, `sau khi`, `trước khi`; after `next to` / `bên cạnh` comes a place). The order, decided by what a UI builder wants: the generic status icon first (a toast, a banner, a form field wants the pack's check / error / warning glyph), an icon that carries the object AND the status mark (`file-x`, `bill-check`, `save-check`: a variant of the object) stays above it when the sentence names that object next to the status ("file upload failed"), and stays in the top three otherwise. Three readings are left as they were: a control word in the main clause ("chỉnh sửa thông tin cá nhân" is an edit), a clause that states the thing's own state ("a warning when the battery is LOW" is `battery-low`), and a noun whose first pick is already the thing in a state ("cảnh báo pin yếu");
- a NEGATOR in front of a status word negates it (round 6): `chưa` / `not` / `not yet` (and `chưa được`, `not been`) before a word of any status family, or the prefix `un` on an English one (`unverified`, `unapproved`), is read as `not yet` (the family `notyet`, key `not yet`: the pack's hourglass / clock) plus whatever object stands beside it (`readNegatedStatus` in `../icons.mjs.tpl`). It never leads with the check mark of the negated status (a success mark is demoted below every row with evidence), is never `high`, and carries the note `negated_status`; a key that already spells the request (`chưa thanh toán`, `unpaid`, `unread`, `chưa đọc`, `chưa kết nối`) is answered by its own list. The Vietnamese families spell their words with a leading `đã` / `được` / `bị`: the bare word after `chưa` (`chưa duyệt`, `chưa giao`) is that family's word too. `tools/test/search-round6.test.mjs` generates negator x every status word of the engine's families x every pack;
- `active` is a modifier only in front of a noun (`active users`, `active filter`): it is set aside into `ignored` and only when the rest of the request is matched (next to a word this set does not know it is an ordinary word and is reported once, in `unmatched`: an unknown word is never in `ignored`). After an object at the end of the request (`account active`, `user active`, `subscription active`) it is a status of that object, like `activated`: the answer shows a check or an on icon, or is not `high` and carries `status_not_shown`;
- a FAILURE word (`fail*`, `error`, `lỗi`, `thất bại`) is a status, not a negation: it picks the pack's error icon or the object's x / alert variant (`cloud-x`, `bill-x`, `file-x`), never an `-off` / `-slash` / `-none` icon. Keep it so in the data too: no failure intent lists a crossed-out icon (a test audits it), and the engine lowers such an icon and never answers `high` with one that carries no error mark;
- a NAVIGATION verb (`open`, `go to`, `mở`) at the start, followed by a destination the tables know, is only a weak verb: the destination is the answer, and its own functional words (`cài đặt`, `settings`, `user`) are content ("mở cài đặt ứng dụng" is the settings icon). Alone, or before words nobody knows, it is the query;
- the SOCIAL verbs (like, follow, comment, reply, bookmark, subscribe, rate, report, block, pin; `thích`, `theo dõi`, `bình luận`, `trả lời`, `đăng ký`, `đánh giá`, `báo cáo`, `chặn`, `ghim`) are ACTION words like the others, so the control's pick outranks the post or user it acts on. A verb that is also a noun (comment, reply, report, pin, block, rate: `soft` in the table) is only the control when no other action word is in the sentence and no content stands before it; `report`'s own pick is the pack's `bao cao` list (the flag);
- the words after a LOCATION word (`on`, `in`, `from`, `trong`, `trên`, `của`, `next to`, `bên cạnh`) name a place: a third in coverage and a third in ranking. A place noun is never the object of a combined icon (searching IN the contact list is `search`, not `mail-search`), and an icon that names every part of the request still earns its "covers all of it" bonus when it does not draw the place; the bonus needs at least half of the parts matched by more than a shared use-case word;
- an unknown word is never forgiven (round 6; round 5 forgave place and modifier words, and that let `ignored` swallow the head: "a durian fruit for the tropical fruit category" answered `avocado`). A word no table knows goes to `unmatched` as typed, with its diacritics, and the answer is not confident. The only words left out on purpose are the explicit shared lists in `IGNORE` (adjectives that never change the icon: colours, sizes, how often, `later`) and `UI_CONTAINERS` (`popup`, `banner`, `indicator`, `category`, ...), and the Vietnamese modifier `chính`; they are reported in `ignored` and never hide the thing asked for. Quantifier, degree and container words (`each`, `almost`, `after`, ...) are shared vocabulary in `STOP` / `FUNC`, in every pack. A word that strips to a stop word but is typed with diacritics (`lá` leaf, `não` brain, `dừng` stop, `đăng` post) is a content word: only the spellings in `STOP_TYPED` (`là`, `của`, `tại`, ...) are function words;
- a Vietnamese noun is not the sum of its syllables: two single syllables side by side ("cá" fish + "heo" pig), each answered by a different icon, with no icon and no known phrase that covers them together, are no evidence ("con cá heo" is a dolphin). The answer is not confident and the uncovered phrase is reported whole in `unmatched` (`cá heo`). A verb and its object ("xem ảnh", the verbs of `VI_VERBS`), a classifier ("con") and a known phrase ("tàu điện ngầm", "giỏ hàng") are unaffected. A longer known phrase also wins over a shorter one whose tail would be left over as a function word ("mở thư mục" is `thư mục`, not `mở thư` + `mục`).

## The short form is the supported path

A request of one to three things and at most five typed words, with no request frame ("delete photo", "xóa ảnh", "backup success", "wifi disconnected", "ẩn bài viết") is read as a short form, and `tools/test/search-short.test.mjs` holds it to a property matrix for every configured pack (about 3,800 generated queries, none naming an icon; the vocabulary is `tools/test/fixtures/short-matrix.mjs`, the expectations are read from each pack's own preferred lists and catalog):

- **verb + object**: the verb's own icon (the first of its list) or an icon that carries both the object's noun and the verb's mark (`image-minus`, `file-pen`) comes first, never the bare object at high confidence; where the pack has no icon for the verb (an explicit `[]`) the answer is never confident. The verbs of `ACTION_FAMILIES` marked `short: true` (attach, duplicate, archive, restore, export, import, sync, translate, reject, approve, accept, confirm, cancel, verify, invite, pay, play, pause, rotate, tag, forward) act as controls only in a short form: in a sentence they are as often a noun or a modifier ("the invite link", "sync failed");
- **object + status** ("upload failed", "tải lên thất bại", "backup success", "loading products"): the pack's status icon or an icon carrying both the object and the status mark; a status word makes the control beside it the object of the status; an icon of the weather category or of `misleading.json` is never a status variant (Solar's `cloud-x` is a weather glyph: "download failed" is the error icon). **`empty` is the exception**: an empty state shows what is empty, so "empty cart" / "giỏ hàng trống" is the cart (or its emptied variant), and the generic box / inbox is the fallback; "empty" alone stays the box. A crossed-out variant (`-off`, `-slash`, `-x`, `-none`: `shopping-cart-off`) is never the emptied one: it means disabled, unavailable or turned off, so no glossary phrase of one says "trống" / "rỗng" and no "empty" intent lists one first (tests `search-rules.test.mjs`: the data audit, and "empty <X>" / "<X> trống" for every sibling pair of every pack); a status of "sync" is the sync glyph with an alert or the generic status icon, and a cloud icon answers only the cloud operations (upload, backup, cloud), never the failure of a sync, a download or a payment;
- **object + off state** ("volume muted", "wifi disconnected", "tắt định vị", "mic off"): the crossed-out variant of the object when the pack has one (`-off`, `-slash`, `-x`, `-none`), found by structure in the catalog and answered by the per-pack intents `wifi off`, `location off`, `microphone off`, `camera off`, `bluetooth off`, `video off` (a list, or `[]` where the pack has none). The plain icon of a pack with no crossed-out variant says the opposite of the request: such an answer is `low`, never `medium` or `high`;
- **ambiguous words**: see `../ambiguous.json`. A word with several meanings among the actions and states (`report`: abuse or document; `block`, `pin`, `record`, `note`) answers every meaning when it is searched bare: the best icon of each sense takes the top places, one sense after the other, the answer is never `high` (also when the word is an icon's name), and a note says "has N meanings" and names the searches that choose one ("report abuse", "report document"). Next to other words it is the sense those words name (`cues`), else the first sense: "report comment" is the flag, "sales report" the document. A new pack must answer every sense key in its preferred file (a list, or `[]`); generation checks the keys, a test checks every pack.
- **a word with a second common meaning** (`_seeAlso` in `../ambiguous.json`: `word -> other meaning -> search hint`, generic over packs): "save" / "lưu" is the floppy disk and stays first, at `high`, because that is
  what nearly everybody means; "save for later" is the bookmark. The search keeps the usual answer and puts the first icon of the other meaning (the pack's own list for the entry's `key`, here `luu dau trang`) in the top three
  with a note: `see also: for "save for later" use bookmark: search "bookmark"`. A cue word of the other meaning in the query ("save for later", "lưu để xem sau") makes it the first answer; a pack whose list for the key is `[]` gets
  neither the row nor the note. Today: `save` (the bookmark), `theo dõi` (tracking an order), `post` (a post as content in a feed). Add a word only when both meanings are common in UI requests and the pack has an icon for the second one;
  generation fails on a key that is not in `synonyms.json` or that a pack has no list for.

## Syllables of a phrase, rare words alone

- **A known phrase consumes the syllables typed with diacritics** (round 8). "đồng" inside "đồng bộ" (sync) is not the currency: it finds no icon through a name, an alias or a tag, not even `currency-dong`, whose own glossary spells "đồng"
  (`search "đồng bộ"` no longer lists it; "đồng" typed alone still does). The icons that carry the phrase itself keep every syllable: the pack's picks for it, and an icon whose glossary has the phrase as a run of words ("tải lên đám mây"
  carries "đám mây"). A syllable still echoes the words of other icons' glossary phrases at the weak weight of rule 2 of `../glossary/README.md`, and the tail floor lists such a row only beside a guess or when two words echo ("hủy đơn hàng" keeps
  `bill-x`, a regression-set icon): a two-syllable echo row of a sync query (`hourglass`, from "đồng hồ cát" and "bộ đếm giờ cát") is a known remainder.
- **A rare Vietnamese word typed alone finds its icons.** The count of icons whose glossary phrases contain a word is made on the diacritic-stripped form ("khoi" is also "khối", "khôi", "khỏi", "khởi": 98 icons in Tabler, so the word was a
  syllable of weight 1.5 and its row fell below zero after the unmatched name tokens were subtracted). A word of at most 12 icons (`ECHO_RARE`) typed with diacritics is now counted on the exact form: "khói" is in 3 icons' phrases, weighs 4.5, and finds
  `alarm-smoke` (`low`, never `high`: a word of a phrase is not the icon's own phrase). A common syllable ("bàn", "mới") keeps the stripped count and stays a syllable.

## `--style` never substitutes silently (a pack whose style covers only some icons)

`search --style <s>` is ranked first WITHOUT the style filter. If the best answer has the style, the answer is the filtered list as before. If it lacks it ("map", "bản đồ", "route", "truck delivery", "wallet filled" with Tabler `filled`),
the first row is that icon, marked `hasStyle:false` (text: `NOT available in filled`), the confidence is `low`, the `style_unavailable` note says what `get --style` says (the icon exists, it has the styles X only, keep it in an available
style and change colour or weight, never substitute another icon), and the rows below are other icons that do have the style (`hasStyle:true`, only real candidates). A word is unknown only when it is unknown without the filter. The
Vietnamese words for a style are read like the English ids, for a style id the searched pack has: "tô đặc" / "dạng đặc" / "kiểu đặc" (the fill-kind style: `filled`, `fill` or `solid`), "viền" / "nét viền" / "dạng viền" (`outline`),
"đậm" (`bold`), "mảnh" (`thin`, else `light`); never when the words are part of a longer phrase the tables know ("chữ viền", "kẻ viền dưới ô", "tô màu"). The table is `VI_STYLE_WORDS` in `../icons.mjs.tpl`, keyed by style id.

## Decorated variants of one base

When two or more of the first 8 rows are variants of the same base (the name of another icon of the pack plus one more word: `clock-plus`, `clock-x`, `clock-share` of `clock`; the base itself is not in the first 8) and their scores tie or nearly tie
(within 5% of the best of them, all above the evidence floor), the best of them keeps its place and the others move to just below the next different icon, so the first rows show different candidates ("lịch hẹn" listed three clock variants
above the calendar). Never moved: an icon the query spells as its name, a crossed variant the query asks for, the pack's own picks for the intent and the owners of a glossary phrase typed whole; and only when the next different icon scores
at least half of the moved rows. The first row never changes, so the confidence does not either.

## Long requests

A request of 6 typed words or more (`LONG_REQUEST_WORDS`; stop words and Vietnamese syllables count) is a long request. It is answered with the rules above, but never as a short intent would be: the result carries `longRequest: {words, heads}` and a `long_request` note ("search again with the short intent: the action or status word, plus the object only when the combined icon matters", with the head words the engine saw), and it is `high` only when the top icon is the pack's own pick or an exact name, not a tag or a shared word. An AI agent reduces "toast saying the cloud backup completed successfully" to "backup success" far better than a rule table can; the note says so.

The tables behind these rules (`ICON_WORD`, `FRAME_PRE` / `FRAME_POST`, `ACTION_FAMILIES`, `STATUS_FAMILIES`, `SUBORD`, `NEG_TOKENS`, `SPLIT_VERBS` in `../icons.mjs.tpl`) are small and general: a new action verb or a new
language's frame words is one line there, never a per-query entry. The intent keys an action family names (`send`, `gui`, `upload`, `tai len`, ...) must keep a preferred list in every pack,
because the action's own icon is that list's first name.

## Icons whose name says one thing and whose drawing another: `../misleading.json`

The engine ranks an exact icon name first. For an icon whose name is a common UI intent but whose drawing means something else (Lucide `delete` is the backspace key, `cross` a medical cross, `bolt` a hex nut) that rule gives the wrong answer, so `../misleading.json` lists, per pack, `"<icon>": {"draws": "what it really draws", "use": ["icon of the common meaning", ...]}`. Search then puts the first `use` icon first and the named icon directly after it with a one-line note; `get` and `info` print the note; `verify` and `get <name>` still work on the exact name. The key of this folder that equals the icon's name must list one of the `use` icons first (not the icon itself): `lint-search` prints the exceptions and flags a key that does not, and the first-pick guard test accepts nothing it does not find in the file. Add an entry only after drawing the icon and looking at it.
