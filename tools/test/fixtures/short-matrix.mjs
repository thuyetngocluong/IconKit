// Fixture of the short-intent property tests (tools/test/search-short.test.mjs): pack-neutral vocabulary only.
// Nothing here names an icon of a pack. The expectations are read from the pack's own data (preferred lists, catalog names) by helpers/short-matrix.mjs,
// so a pack added later is covered by the same tables without editing this file.

// UI verbs. key = the intent key (tools/emit/skill/synonyms.json) whose preferred list is the pack's icon for the verb; marks = name tokens that mark an
// icon as "that verb applied to something" (image-MINUS, file-PEN), for the icons that carry both the object and the verb.
export const VERBS = [
  { id: 'delete', en: 'delete', vi: 'xóa', key: 'delete', marks: ['x', 'minus', 'trash', 'remove', 'delete', 'cross'] },
  { id: 'edit', en: 'edit', vi: 'sửa', key: 'edit', marks: ['edit', 'pen', 'pencil'] },
  { id: 'save', en: 'save', vi: 'lưu', key: 'save', marks: ['save', 'disk', 'diskette', 'floppy', 'download'] },
  { id: 'copy', en: 'copy', vi: 'sao chép', key: 'copy', marks: ['copy', 'duplicate', 'clipboard'] },
  { id: 'share', en: 'share', vi: 'chia sẻ', key: 'share', marks: ['share', 'export', 'send'] },
  { id: 'send', en: 'send', vi: 'gửi', key: 'send', marks: ['send', 'plane', 'paper', 'output'] },
  { id: 'download', en: 'download', vi: 'tải xuống', key: 'download', marks: ['download', 'down', 'receive'] },
  { id: 'upload', en: 'upload', vi: 'tải lên', key: 'upload', marks: ['upload', 'up', 'send'] },
  { id: 'print', en: 'print', vi: 'in', key: 'print', marks: ['print', 'printer'] },
  { id: 'hide', en: 'hide', vi: 'ẩn', key: 'hide', marks: ['off', 'slash', 'closed', 'hide', 'hidden', 'x'] },
  { id: 'search', en: 'search', vi: 'tìm kiếm', key: 'search', marks: ['search', 'magnifying', 'magnifier', 'scan', 'zoom'] },
  { id: 'filter', en: 'filter', vi: 'lọc', key: 'filter', marks: ['filter', 'funnel'] },
  { id: 'sort', en: 'sort', vi: 'sắp xếp', key: 'sort', marks: ['sort', 'arrows', 'arrow'] },
  { id: 'refresh', en: 'refresh', vi: 'làm mới', key: 'refresh', marks: ['refresh', 'rotate', 'reload', 'clockwise', 'sync'] },
  { id: 'attach', en: 'attach', vi: 'đính kèm', key: 'attach', marks: ['paperclip', 'clip', 'attach'] },
  { id: 'report', en: 'report', vi: 'báo cáo', key: 'bao cao', marks: ['flag', 'report', 'warning', 'danger', 'exclamation', 'alert'] },
  { id: 'block', en: 'block', vi: 'chặn', key: 'block', marks: ['block', 'ban', 'prohibit', 'forbidden', 'slash', 'no', 'x'] },
  { id: 'pin', en: 'pin', vi: 'ghim', key: 'pin', marks: ['pin', 'push', 'thumbtack'] },
  { id: 'lock', en: 'lock', vi: 'khóa', key: 'lock', marks: ['lock', 'keyhole'] },
  { id: 'unlock', en: 'unlock', vi: 'mở khóa', key: 'unlock', marks: ['unlock', 'open', 'lock'] },
  { id: 'like', en: 'like', vi: 'thích', key: 'like', marks: ['heart', 'like', 'thumb', 'thumbs', 'hand'] },
  { id: 'follow', en: 'follow', vi: 'theo dõi', key: 'follow', marks: ['plus', 'follow', 'add', 'bell'] },
  { id: 'reply', en: 'reply', vi: 'trả lời', key: 'reply', marks: ['reply', 'replay', 'uturn', 'bend', 'arrow'] },
  { id: 'close', en: 'close', vi: 'đóng', key: 'close', marks: ['x', 'close', 'cross', 'xmark'] },
  { id: 'scan', en: 'scan', vi: 'quét', key: 'scan', marks: ['scan', 'scanner', 'qr'] },
  { id: 'duplicate', en: 'duplicate', vi: 'nhân bản', key: 'duplicate', marks: ['copy', 'duplicate', 'plus'] },
  { id: 'archive', en: 'archive', vi: 'lưu trữ', key: 'archive', marks: ['archive', 'box', 'tray'] },
  { id: 'restore', en: 'restore', vi: 'khôi phục', key: 'restore', marks: ['restore', 'rotate', 'counter', 'history', 'undo', 'ccw'] },
  { id: 'export', en: 'export', vi: 'xuất', key: 'export', marks: ['export', 'output', 'up', 'share', 'arrow'] },
  { id: 'import', en: 'import', vi: 'nhập khẩu', key: 'import', marks: ['import', 'input', 'down', 'download', 'arrow'] },
  { id: 'sync', en: 'sync', vi: 'đồng bộ', key: 'sync', marks: ['sync', 'refresh', 'rotate', 'arrows', 'clockwise'] },
  { id: 'translate', en: 'translate', vi: 'dịch', key: 'translate', marks: ['translate', 'language', 'languages'] },
]

// Everyday objects. key = intent key of the object (its own icons); nouns = name tokens of any icon that draws the object.
export const OBJECTS = [
  { id: 'photo', en: 'photo', vi: 'ảnh', key: 'photo', nouns: ['image', 'photo', 'picture', 'gallery', 'camera'] },
  { id: 'file', en: 'file', vi: 'tệp', key: 'file', nouns: ['file', 'document'] },
  { id: 'message', en: 'message', vi: 'tin nhắn', key: 'message', nouns: ['message', 'chat', 'bubble', 'envelope', 'mail'] },
  { id: 'comment', en: 'comment', vi: 'bình luận', key: 'comment', nouns: ['message', 'chat', 'bubble', 'comment'] },
  { id: 'post', en: 'post', vi: 'bài viết', key: 'post', nouns: ['article', 'newspaper', 'post', 'posts', 'feed', 'document'] },
  { id: 'invoice', en: 'invoice', vi: 'hóa đơn', key: 'invoice', nouns: ['invoice', 'receipt', 'bill', 'document', 'file'] },
  { id: 'folder', en: 'folder', vi: 'thư mục', key: 'folder', nouns: ['folder'] },
  { id: 'video', en: 'video', vi: 'video', key: 'video', nouns: ['video', 'videocamera', 'film', 'camera'] },
  { id: 'email', en: 'email', vi: 'thư', key: 'email', nouns: ['mail', 'envelope', 'email', 'letter'] },
  { id: 'password', en: 'password', vi: 'mật khẩu', key: 'password', nouns: ['password', 'key', 'keyhole'] },
  { id: 'note', en: 'note', vi: 'ghi chú', key: 'note', nouns: ['note', 'notes', 'notebook', 'notepad', 'sticky', 'document', 'clipboard'] },
  { id: 'link', en: 'link', vi: 'liên kết', key: 'link', nouns: ['link', 'chain'] },
]

// Status words. key = the intent key of the status icon; marks = name tokens of an icon that carries the status.
export const STATUSES = {
  success: { key: 'success', marks: ['check', 'verified', 'tick', 'done'] },
  error: { key: 'error', marks: ['x', 'close', 'cross', 'danger', 'warning', 'exclamation', 'alert', 'error', 'corrupted', 'problem'] },
  warning: { key: 'warning', marks: ['warning', 'danger', 'exclamation', 'alert'] },
  info: { key: 'info', marks: ['info', 'information'] },
  loading: { key: 'loading', marks: ['loader', 'spinner', 'loading', 'hourglass', 'refresh'] },
  // (a crossed-out icon is never an emptied variant: -off, -slash, -x, -none mean disabled / unavailable / turned off, see the "A" tests of search-rules.test.mjs)
  empty: { key: 'empty', marks: ['empty', '0'] },
}
// Objects a status is said of (about 10). The words in front of / behind the object per language: [english forms], [vietnamese forms]; `{o}` is the object.
export const STATUS_FORMS = {
  success: { en: ['{o} success', '{o} successful'], vi: ['{o} thành công'] },
  error: { en: ['{o} failed', '{o} error'], vi: ['{o} thất bại', 'lỗi {o}'] },
  warning: { en: ['{o} warning'], vi: ['cảnh báo {o}'] },
  info: { en: ['{o} info'], vi: ['thông tin {o}'] },
  loading: { en: ['loading {o}'], vi: ['đang tải {o}'] },
  empty: { en: ['empty {o}'], vi: ['{o} trống'] },
}
export const STATUS_OBJECTS = [
  { id: 'upload', en: 'upload', vi: 'tải lên', key: 'upload', nouns: ['upload', 'cloud', 'file', 'document'], statuses: ['success', 'error', 'warning'] },
  { id: 'download', en: 'download', vi: 'tải xuống', key: 'download', nouns: ['download', 'cloud', 'file', 'document'], statuses: ['success', 'error'] },
  { id: 'backup', en: 'backup', vi: 'sao lưu', key: 'backup', nouns: ['backup', 'cloud', 'database', 'server', 'archive'], statuses: ['success', 'error', 'warning', 'loading'] },
  { id: 'payment', en: 'payment', vi: 'thanh toán', key: 'payment', nouns: ['payment', 'card', 'credit', 'bill', 'banknote', 'wallet', 'money', 'cash', 'receipt', 'invoice'], statuses: ['success', 'error', 'warning', 'loading'] },
  { id: 'order', en: 'order', vi: 'đơn hàng', key: 'order', nouns: ['order', 'package', 'box', 'cart', 'bag', 'basket', 'receipt', 'clipboard'], statuses: ['success', 'error', 'empty', 'loading'] },
  { id: 'message', en: 'message', vi: 'tin nhắn', key: 'message', nouns: ['message', 'chat', 'bubble', 'envelope', 'mail'], statuses: ['success', 'error', 'empty', 'warning'] },
  { id: 'photo', en: 'photo', vi: 'ảnh', key: 'photo', nouns: ['image', 'photo', 'picture', 'gallery'], statuses: ['error', 'empty', 'loading'] },
  { id: 'cart', en: 'cart', vi: 'giỏ hàng', key: 'cart', nouns: ['cart', 'basket', 'bag', 'shopping'], statuses: ['empty', 'error'] },
  { id: 'product', en: 'products', vi: 'sản phẩm', key: 'product', nouns: ['package', 'box', 'product', 'tag', 'bag', 'cube', 'cart', 'shopping'], statuses: ['empty', 'loading', 'error'] },
  { id: 'notification', en: 'notifications', vi: 'thông báo', key: 'notification', nouns: ['bell', 'notification', 'notifications'], statuses: ['empty', 'info', 'warning'] },
  // sync is a state of two devices or a device and a server, not a cloud: its failure is the sync glyph with an alert or the generic error icon, never a cloud (the cloud icons answer the cloud operations: upload, backup, cloud)
  { id: 'sync', en: 'sync', vi: 'đồng bộ', key: 'sync', nouns: ['sync', 'refresh', 'rotate', 'arrows', 'arrow', 'repeat', 'reload', 'restart', 'path'], statuses: ['success', 'error', 'warning'] },
  { id: 'login', en: 'login', vi: 'đăng nhập', key: 'login', nouns: ['login', 'user', 'lock', 'key', 'enter'], statuses: ['success', 'error'] },
]

// Off states. plain = intent key of the object's own (on) icon; the engine must not answer an off request with it.
// A crossed-out variant is found in the pack by structure (same first name token as a plain icon + off / slash / x / none / mute ...), not listed here.
export const OFF_TOKENS = ['off', 'slash', 'x', 'none', 'mute', 'muted', 'closed', 'cross', 'disabled', 'zero']
export const OFF_OBJECTS = [
  { id: 'volume', plain: 'volume', offKeys: ['mute', 'tat tieng', 'volume off'], en: ['volume muted', 'volume off', 'volume disabled', 'sound off'], vi: ['tắt tiếng', 'tắt âm thanh', 'âm lượng tắt'] },
  { id: 'wifi', plain: 'wifi', en: ['wifi disconnected', 'wifi off', 'wifi disabled'], vi: ['tắt wifi', 'mất kết nối wifi'] },
  { id: 'location', plain: 'location', heads: ['locate', 'gps', 'navigation', 'crosshair'], en: ['location off', 'location disabled'], vi: ['tắt định vị', 'tắt vị trí'] },
  { id: 'microphone', plain: 'microphone', en: ['microphone muted', 'mic off', 'microphone off'], vi: ['tắt micro', 'tắt mic'] },
  { id: 'notifications', plain: 'notification', offKeys: ['tat thong bao', 'mute notifications'], en: ['notifications off', 'notifications muted'], vi: ['tắt thông báo'] },
  { id: 'camera', plain: 'camera', en: ['camera off', 'camera disabled'], vi: ['tắt camera'] },
  { id: 'bluetooth', plain: 'bluetooth', en: ['bluetooth off', 'bluetooth disconnected'], vi: ['tắt bluetooth'] },
  { id: 'video', plain: 'video', en: ['video off', 'video disabled'], vi: ['tắt video'] },
]

// Words with two senses among the action and status vocabulary. Each sense: the intent key whose preferred list is that sense's icons, and phrases that must
// answer with it (the two-word forms). The shipped counterpart is tools/emit/skill/ambiguous.json (the engine's own list); this one is what the test expects.
export const AMBIGUOUS = [
  { word: 'report', alt: ['báo cáo'], senses: [
    { say: 'report abuse', key: 'report abuse', phrases: ['report abuse', 'report comment', 'report user', 'report post', 'báo cáo vi phạm', 'báo cáo bình luận'] },
    { say: 'report document', key: 'report document', phrases: ['report document', 'monthly report', 'sales report', 'báo cáo doanh thu', 'báo cáo tháng'] },
  ] },
  { word: 'block', alt: [], senses: [
    { say: 'block user', key: 'block user', phrases: ['block user', 'block account', 'block comment', 'chặn người dùng'] },
    { say: 'building block', key: 'building block', phrases: ['block element', 'block layout', 'content block', 'building block'] },
  ] },
  { word: 'pin', alt: [], senses: [
    { say: 'pin message', key: 'pin message', phrases: ['pin message', 'pin comment', 'pin post', 'ghim tin nhắn'] },
    { say: 'map pin', key: 'map pin', phrases: ['pin location', 'pin on map', 'map pin', 'pin address'] },
    { say: 'pin điện thoại', key: 'pin dien', phrases: ['pin điện thoại', 'pin phone'] },
  ] },
  { word: 'record', alt: [], senses: [
    { say: 'record audio', key: 'record audio', phrases: ['record audio', 'record button'] },
    { say: 'vinyl record', key: 'vinyl record', phrases: ['vinyl record', 'record player', 'music record', 'record album'] },
  ] },
  { word: 'like', alt: ['thích'], senses: [
    { say: 'like heart', key: 'like heart', phrases: ['like heart', 'heart like'] },
    { say: 'thumbs up', key: 'thumbs up', phrases: ['thumbs up', 'thumb up'] },
  ] },
  { word: 'hr', alt: [], senses: [
    { say: 'horizontal rule', key: 'horizontal rule', phrases: ['horizontal rule', 'hr divider', 'hr separator', 'hr line'] },
    { say: 'human resources', key: 'human resources', phrases: ['human resources', 'hr department', 'hr staff', 'phòng nhân sự'] },
  ] },
  { word: 'note', alt: [], senses: [
    { say: 'text note', key: 'text note', phrases: ['text note', 'note text'] },
    { say: 'music note', key: 'music note', phrases: ['music note', 'musical note', 'note song'] },
  ] },
  { word: 'hail', alt: [], senses: [
    { say: 'hail storm', key: 'hail storm', phrases: ['hail storm', 'weather hail'] },
    { say: 'hail a taxi', key: 'hail taxi', phrases: ['hail taxi', 'hail a taxi'] },
  ] },
  { word: 'album', alt: [], senses: [
    { say: 'photo album', key: 'photo album', phrases: ['photo album', 'photo albums'] },
    { say: 'music album', key: 'vinyl record', phrases: ['music album', 'album music'] },
  ] },
  { word: 'blind', alt: [], senses: [
    { say: 'window blind', key: 'window blind', phrases: ['window blind', 'blind for the window', 'roller blind'] },
    { say: 'blind person', key: 'blind person', phrases: ['blind person', 'blind man'] },
  ] },
]

// A second word for the two-word phrases of the vocabulary audit (tools/test/fixtures/ui-vocabulary.json), rotated per entry.
export const VOCAB_PARTNERS = {
  en: [['file', 'file'], ['photo', 'photo'], ['message', 'message'], ['note', 'note'], ['folder', 'folder']],
  vi: [['tệp', 'file'], ['ảnh', 'photo'], ['tin nhắn', 'message'], ['ghi chú', 'note'], ['thư mục', 'folder']],
}

// The objects whose success / failure is never a cloud icon (a cloud answers only the cloud operations: upload, backup, "cloud" itself).
export const NON_CLOUD_OBJECTS = ['sync', 'download', 'payment', 'message', 'photo', 'order', 'product', 'cart', 'notification', 'login']

// STATUS WORDS NEXT TO AN OBJECT ("transfer completed", "đơn hàng bị hủy"). A status word is never silently absorbed: the top row shows the status (the pack's own icon for it, or an icon that carries
// the status mark) or the confidence is not high; a row whose decoration says the opposite (a check for a cancel, an x for a success) is never first. `key` = the intent key whose list is the pack's
// plain status icon; `marks` = name tokens that show the status; `opposite` = name tokens that say the contrary. Pack-neutral: the lists are read from each pack's own data.
const OK_MARKS = ['check', 'checks', 'checkmark', 'tick', 'verified', 'done', 'seal', 'badge']
const NO_MARKS = ['x', 'close', 'cross', 'xmark', 'danger', 'warning', 'exclamation', 'alert', 'error', 'corrupted', 'ban', 'prohibit', 'forbidden', 'cancel']
export const STATUS_WORDS = [
  { id: 'completed', key: 'completed', marks: OK_MARKS, opposite: NO_MARKS, en: ['{o} completed', '{o} finished', '{o} approved', '{o} done'], vi: ['{o} hoàn thành', '{o} đã duyệt', '{o} xong'] },
  { id: 'cancelled', key: 'cancelled', marks: NO_MARKS, opposite: OK_MARKS, en: ['{o} cancelled', '{o} canceled'], vi: ['{o} bị hủy', '{o} đã hủy'] },
  { id: 'declined', key: 'declined', marks: NO_MARKS, opposite: OK_MARKS, en: ['{o} declined', '{o} rejected', '{o} denied'], vi: ['{o} bị từ chối'] },
  { id: 'failed', key: 'failed', marks: NO_MARKS, opposite: OK_MARKS, en: ['{o} failed'], vi: ['{o} thất bại'] },
  { id: 'expired', key: 'expired', marks: ['hourglass', 'clock', 'calendar', 'timer', 'x', 'alert', 'warning', 'exclamation', 'danger', 'history', 'countdown'], opposite: OK_MARKS, en: ['{o} expired'], vi: ['{o} hết hạn'] },
  { id: 'pending', key: 'pending', marks: ['hourglass', 'clock', 'timer', 'loader', 'history', 'countdown', 'dots', 'ellipsis', 'wait', 'waiting', 'pause', 'dashed'], opposite: [], en: ['{o} pending'], vi: ['{o} đang chờ'] },
]
// A sample of object nouns of the intent table (none of them carries a status mark in its own icon names).
export const STATUS_WORD_OBJECTS = [
  { id: 'transfer', en: 'transfer', vi: 'chuyển khoản', key: 'transfer' }, { id: 'upload', en: 'upload', vi: 'tải lên', key: 'upload' }, { id: 'payment', en: 'payment', vi: 'thanh toán', key: 'payment' },
  { id: 'order', en: 'order', vi: 'đơn hàng', key: 'order' }, { id: 'message', en: 'message', vi: 'tin nhắn', key: 'message' }, { id: 'photo', en: 'photo', vi: 'ảnh', key: 'photo' },
  { id: 'file', en: 'file', vi: 'tệp', key: 'file' }, { id: 'folder', en: 'folder', vi: 'thư mục', key: 'folder' }, { id: 'invoice', en: 'invoice', vi: 'hóa đơn', key: 'invoice' },
  { id: 'cart', en: 'cart', vi: 'giỏ hàng', key: 'cart' }, { id: 'email', en: 'email', vi: 'thư', key: 'email' }, 
  { id: 'account', en: 'account', vi: 'tài khoản', key: 'account' }, { id: 'subscription', en: 'subscription', vi: 'gói đăng ký', key: 'subscription' },
  { id: 'download', en: 'download', vi: 'tải xuống', key: 'download' }, { id: 'delivery', en: 'delivery', vi: 'giao hàng', key: 'delivery' }, 
  { id: 'document', en: 'document', vi: 'tài liệu', key: 'document' }, 
  { id: 'comment', en: 'comment', vi: 'bình luận', key: 'comment' },
]
