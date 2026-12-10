/*!
 * CET-6 刷题助手 · 题库解析器
 * 既可在浏览器中直接使用（window.CETParser），也可在 Node 中测试。
 * 目标：把一份“试卷文本 / JSON”尽量准确地拆成分类、题组、题目和答案。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CETParser = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CATEGORIES = {
    listening: {
      id: 'listening', name: '听力理解', en: 'Listening Comprehension',
      color: '#2f6fed', soft: '#e9f0ff', icon: 'headphones'
    },
    reading: {
      id: 'reading', name: '阅读理解', en: 'Reading Comprehension',
      color: '#0f9b8e', soft: '#e4f7f3', icon: 'book'
    },
    writing: {
      id: 'writing', name: '写作', en: 'Writing',
      color: '#d97706', soft: '#fff4df', icon: 'pen'
    },
    translation: {
      id: 'translation', name: '翻译', en: 'Translation',
      color: '#b4538b', soft: '#fbeaf4', icon: 'translate'
    }
  };

  const SUBTYPES = {
    conversation: { id: 'conversation', category: 'listening', name: '长对话', en: 'Conversations' },
    'listening-passage': { id: 'listening-passage', category: 'listening', name: '听力篇章', en: 'Passages' },
    lecture: { id: 'lecture', category: 'listening', name: '讲座/讲话', en: 'Lectures & Talks' },
    'banked-cloze': { id: 'banked-cloze', category: 'reading', name: '选词填空', en: 'Banked Cloze' },
    matching: { id: 'matching', category: 'reading', name: '长篇阅读', en: 'Matching' },
    'careful-reading': { id: 'careful-reading', category: 'reading', name: '仔细阅读', en: 'Careful Reading' },
    essay: { id: 'essay', category: 'writing', name: '议论文', en: 'Essay' },
    letter: { id: 'letter', category: 'writing', name: '应用文', en: 'Letter / Email' },
    chart: { id: 'chart', category: 'writing', name: '图表作文', en: 'Chart Writing' },
    culture: { id: 'culture', category: 'translation', name: '文化类', en: 'Culture' },
    society: { id: 'society', category: 'translation', name: '社会类', en: 'Society' },
    economy: { id: 'economy', category: 'translation', name: '经济类', en: 'Economy' }
  };

  const TOP_CATEGORIES = [
    {
      id: 'listening', name: '听力理解', en: 'Listening', icon: 'headphones',
      categories: ['listening'], desc: '长对话 · 听力篇章 · 讲座/讲话',
      subtypes: ['conversation', 'listening-passage', 'lecture']
    },
    {
      id: 'reading', name: '阅读理解', en: 'Reading', icon: 'book',
      categories: ['reading'], desc: '选词填空 · 长篇阅读 · 仔细阅读',
      subtypes: ['banked-cloze', 'matching', 'careful-reading']
    },
    {
      id: 'writing-translation', name: '写作与翻译', en: 'Writing & Translation', icon: 'pen',
      categories: ['writing', 'translation'], desc: '议论文 · 应用文 · 图表作文 · 文化/社会/经济翻译',
      subtypes: ['essay', 'letter', 'chart', 'culture', 'society', 'economy']
    }
  ];

  const SUBTYPE_ALIASES = {
    '长对话': 'conversation', '对话': 'conversation', 'conversation': 'conversation', 'conversations': 'conversation',
    'dialogue': 'conversation', 'dialogues': 'conversation', '听力对话': 'conversation',
    '听力篇章': 'listening-passage', '听力短文': 'listening-passage', 'passages': 'listening-passage',
    'listening passage': 'listening-passage', 'listening passages': 'listening-passage',
    '讲座': 'lecture', '讲话': 'lecture', '演讲': 'lecture', 'lecture': 'lecture', 'lectures': 'lecture',
    'talk': 'lecture', 'talks': 'lecture',
    '选词填空': 'banked-cloze', 'banked cloze': 'banked-cloze', 'word bank': 'banked-cloze',
    '词汇填空': 'banked-cloze', 'cloze': 'banked-cloze',
    '长篇阅读': 'matching', '信息匹配': 'matching', '段落匹配': 'matching', 'matching': 'matching',
    'paragraph matching': 'matching',
    '仔细阅读': 'careful-reading', 'careful reading': 'careful-reading', '深度阅读': 'careful-reading',
    '议论文': 'essay', '作文': 'essay', '写作': 'essay', 'essay': 'essay', 'writing': 'essay',
    'composition': 'essay', 'short essay': 'essay',
    '应用文': 'letter', '书信': 'letter', '信件': 'letter', 'email': 'letter', 'e-mail': 'letter',
    'letter': 'letter', 'application': 'letter',
    '图表作文': 'chart', '图表': 'chart', 'chart': 'chart', 'graph': 'chart', 'chart writing': 'chart',
    '文化类': 'culture', '文化': 'culture', 'culture': 'culture', 'traditional culture': 'culture',
    '社会类': 'society', '社会': 'society', 'society': 'society', 'social': 'society',
    '经济类': 'economy', '经济': 'economy', 'economy': 'economy', 'economic': 'economy'
  };

  const CATEGORY_ALIASES = {
    '听力': 'listening', '听力理解': 'listening', 'listening': 'listening',
    'listening comprehension': 'listening',
    '阅读': 'reading', '阅读理解': 'reading', 'reading': 'reading',
    'reading comprehension': 'reading',
    '写作': 'writing', '作文': 'writing', 'writing': 'writing', 'composition': 'writing',
    '翻译': 'translation', '汉译英': 'translation', 'translation': 'translation',
    'translating': 'translation'
  };

  const OPTION_LETTERS = 'ABCDEFGHIJKLMNOP';

  /* ------------------------------------------------------------------ */
  /* 基础工具                                                            */
  /* ------------------------------------------------------------------ */

  function fnv1a(str) {
    let h = 0x811c9dc5;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h >>> 0;
  }

  function makeId(prefix, str) {
    return prefix + '_' + fnv1a(str).toString(36);
  }

  function hashText(str) {
    return fnv1a(String(str || '').replace(/\s+/g, ' ').trim()).toString(36);
  }

  function stripMarks(s) {
    return String(s == null ? '' : s)
      .replace(/^\uFEFF/, '')
      .replace(/^#{1,6}\s*/, '')
      .replace(/^\*\*(.*)\*\*$/, '$1')
      .replace(/^__(.*)__$/, '$1')
      .replace(/^[\s*_]+|[\s*_]+$/g, '')
      .trim();
  }

  function normalizeSpace(s) {
    return String(s == null ? '' : s)
      .replace(/\u00a0/g, ' ')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function normalizeCategory(value) {
    if (!value) return null;
    const raw = String(value).trim();
    const low = raw.toLowerCase().replace(/[（(].*?[)）]/g, '').trim();
    if (CATEGORY_ALIASES[low]) return CATEGORY_ALIASES[low];
    if (/听力|listening/i.test(raw)) return 'listening';
    if (/阅读|reading/i.test(raw)) return 'reading';
    if (/写作|作文|writing|composition/i.test(raw)) return 'writing';
    if (/翻译|translation|translate/i.test(raw)) return 'translation';
    return null;
  }

  function normalizeSubtype(value, category) {
    if (!value) return null;
    const raw = String(value).trim().toLowerCase();
    if (SUBTYPE_ALIASES[raw]) return SUBTYPE_ALIASES[raw];
    if (SUBTYPE_ALIASES[raw.replace(/\s*[·/|]\s*/g, ' ')]) return SUBTYPE_ALIASES[raw.replace(/\s*[·/|]\s*/g, ' ')];
    for (const key of Object.keys(SUBTYPE_ALIASES)) {
      if (raw === key.replace(/\s+/g, ' ')) return SUBTYPE_ALIASES[key];
    }
    if (!category) return null;
    if (category === 'listening') {
      if (/对话|conversation|dialogue/.test(raw)) return 'conversation';
      if (/讲座|讲话|lecture|talk/.test(raw)) return 'lecture';
      if (/篇章|passage/.test(raw)) return 'listening-passage';
    }
    if (category === 'reading') {
      if (/选词|banked|cloze|填空/.test(raw)) return 'banked-cloze';
      if (/长篇|匹配|matching|信息/.test(raw)) return 'matching';
      if (/仔细|careful|深度/.test(raw)) return 'careful-reading';
    }
    if (category === 'writing') {
      if (/应用|书信|letter|email/.test(raw)) return 'letter';
      if (/图表|chart|graph/.test(raw)) return 'chart';
      if (/议论|essay|作文|写作/.test(raw)) return 'essay';
    }
    if (category === 'translation') {
      if (/文化|culture/.test(raw)) return 'culture';
      if (/经济|economy|economic/.test(raw)) return 'economy';
      if (/社会|society|social/.test(raw)) return 'society';
    }
    return null;
  }

  function categoryForSubtype(subtype) {
    return SUBTYPES[subtype] ? SUBTYPES[subtype].category : null;
  }

  function categoryName(id) {
    return CATEGORIES[id] ? CATEGORIES[id].name : (id || '未分类');
  }

  function subtypeName(id) {
    return SUBTYPES[id] ? SUBTYPES[id].name : (id || '未细分');
  }

  function isChoiceQuestion(q) {
    return Array.isArray(q.options) && q.options.length >= 2;
  }

  function extractChoiceKey(value) {
    if (value == null) return '';
    let s = String(value).trim();
    if (!s) return '';
    s = s.replace(/^[【\[]?\s*(?:正确|参考)?答案\s*[】\]]?\s*[:：]?\s*/i, '');
    let m = s.match(/^([A-P])(?=$|[^A-Za-z])/i);
    if (m) return m[1].toUpperCase();
    m = s.match(/(?:选|选项|答案(?:是|为)?)\s*([A-P])(?=$|[^A-Za-z])/i);
    if (m) return m[1].toUpperCase();
    m = s.match(/^([A-P])[.、．)）]\s*/i);
    if (m) return m[1].toUpperCase();
    return '';
  }

  /* ------------------------------------------------------------------ */
  /* 选项解析                                                            */
  /* ------------------------------------------------------------------ */

  function optionMarkerRegex() {
    // A. / A、 / A) / A） ，前面必须是行首或空白，避免把英文单词里的 A 当选项
    return /(^|[\s])([A-P])\s*[.、．)）]\s*/g;
  }

  /**
   * 从一行文字中提取选项序列。返回 { prefix, options } 或 null。
   * 支持：A. xx B. xx C. xx；A) xx B) xx；A、xx B、xx
   */
  function splitInlineOptions(text) {
    const src = String(text || '');
    const re = optionMarkerRegex();
    let matches = [];
    let m;
    while ((m = re.exec(src))) {
      const letter = m[2];
      const markerStart = m.index + m[1].length;
      matches.push({
        letter, markerStart,
        textStart: re.lastIndex
      });
    }
    if (!matches.length) return null;

    // 找到从 A 开始的连续字母序列，并要求至少有 2 个选项（或整行就是一个选项）。
    for (let i = 0; i < matches.length; i++) {
      if (matches[i].letter !== 'A') continue;
      const seq = [matches[i]];
      let expect = 1;
      for (let j = i + 1; j < matches.length; j++) {
        if (matches[j].letter === OPTION_LETTERS[expect]) {
          seq.push(matches[j]);
          expect++;
        } else if (matches[j].letter === 'A') {
          break;
        }
      }
      if (seq.length < 2) continue;
      const prefix = src.slice(0, seq[0].markerStart).trim();
      // 如果 A 前面是一大段题干，允许；但如果 A 前面紧邻字母/数字，则不认为它是选项。
      const before = src.slice(Math.max(0, seq[0].markerStart - 1), seq[0].markerStart);
      if (before && /[A-Za-z0-9]/.test(before) && seq[0].markerStart !== 0) continue;
      const options = [];
      for (let k = 0; k < seq.length; k++) {
        const start = seq[k].textStart;
        const end = k + 1 < seq.length ? seq[k + 1].markerStart : src.length;
        options.push({
          key: seq[k].letter,
          text: src.slice(start, end).trim().replace(/[；;]\s*$/, '')
        });
      }
      return { prefix, options };
    }
    return null;
  }

  function parseStandaloneOption(text) {
    const m = String(text || '').match(/^\s*([A-P])\s*[.、．)）]\s*(.*)$/);
    if (!m) return null;
    return { key: m[1].toUpperCase(), text: (m[2] || '').trim() };
  }

  function mergeOptions(target, incoming) {
    if (!incoming || !incoming.length) return target;
    for (const opt of incoming) {
      const found = target.find(x => x.key === opt.key);
      if (found) {
        if (!found.text && opt.text) found.text = opt.text;
      } else {
        target.push({ key: opt.key, text: opt.text || '' });
      }
    }
    target.sort((a, b) => OPTION_LETTERS.indexOf(a.key) - OPTION_LETTERS.indexOf(b.key));
    return target;
  }

  /* ------------------------------------------------------------------ */
  /* 文本解析                                                            */
  /* ------------------------------------------------------------------ */

  function isAnswerKeyHeading(line) {
    const s = stripMarks(line).replace(/[:：]\s*$/, '').trim();
    return /^(参考答案|答案与解析|答案速查|参考答案与解析|答案及解析|answer\s*key|answers?)$/i.test(s);
  }

  function isAnswerMarker(line) {
    const s = stripMarks(line);
    return /^(?:【\s*)?(?:正确|参考)?答案\s*(?:】)?\s*[:：]?\s*/i.test(s) ||
      /^(?:【\s*)?(?:参考)?(?:范文|译文|例文|参考表达)\s*(?:】)?\s*[:：]?\s*/i.test(s) ||
      /^(?:correct\s+)?answer\s*[:：]\s*/i.test(s);
  }

  function isExplanationMarker(line) {
    const s = stripMarks(line);
    return /^(?:【\s*)?(?:答案)?(?:解析|试题解析|答案解析|详解)\s*(?:】)?\s*[:：]?\s*/i.test(s) ||
      /^(?:explanation|analysis)\s*[:：]\s*/i.test(s);
  }

  function markerValue(line, kind) {
    let s = stripMarks(line);
    if (kind === 'answer') {
      s = s.replace(/^(?:【\s*)?(?:正确|参考)?答案\s*(?:】)?\s*[:：]?\s*/i, '');
      s = s.replace(/^(?:【\s*)?(?:参考)?(?:范文|译文|例文|参考表达)\s*(?:】)?\s*[:：]?\s*/i, '');
      s = s.replace(/^(?:correct\s+)?answer\s*[:：]\s*/i, '');
    } else {
      s = s.replace(/^(?:【\s*)?(?:答案)?(?:解析|试题解析|答案解析|详解)\s*(?:】)?\s*[:：]?\s*/i, '');
      s = s.replace(/^(?:explanation|analysis)\s*[:：]\s*/i, '');
    }
    return s.trim();
  }

  function cleanHeadingLine(line) {
    return stripMarks(line)
      .replace(/^Part\s+[IVXLC]+\s*[.、:：-]?\s*/i, '')
      .replace(/^Section\s+[A-C]\s*[.、:：-]?\s*/i, '')
      .replace(/[（(]\s*\d+\s*(?:minutes?|分钟)\s*[)）]\s*$/i, '')
      .replace(/^[一二三四五六七八九十]+\s*[、.．]\s*/, '')
      .replace(/^第[一二三四五六七八九十]+部分\s*[、.．:：]?\s*/, '')
      .trim();
  }

  function isHeadingCandidate(original, line) {
    if (!line || line.length > 110) return false;
    if (/[?？]\s*$/.test(line)) return false;
    if (/^\d{1,3}\s*[.、．)）]/.test(line)) return false;
    if (/^[A-P]\s*[.、．)）]/.test(line)) return false;
    const isMd = /^#{1,6}\s*/.test(original);
    const low = line.toLowerCase();
    const strong = isMd ||
      /^(part|section|directions|module|unit)\b/i.test(line) ||
      /^(第[一二三四五六七八九十]+部分|[一二三四五六七八九十]+[、.．]|module|unit)\b/i.test(line) ||
      /^(听力|阅读|写作|翻译|长对话|听力篇章|讲座|讲话|选词填空|长篇阅读|仔细阅读|conversation|dialogue|passage|lecture|talk|writing|translation|reading|listening)\b/i.test(low) ||
      /(CET|大学英语|六级)/i.test(line) ||
      line.length <= 16;
    return strong;
  }

  function classifyHeading(original, ctx) {
    const line = cleanHeadingLine(original);
    if (!isHeadingCandidate(original, line)) return null;
    if (isAnswerKeyHeading(original)) return { answerKey: true };

    const low = line.toLowerCase();
    let category = null;
    let subtype = null;
    let title = null;
    let newGroup = false;

    if (/写作与翻译|writing\s*(?:and|&)\s*translation/i.test(line)) {
      newGroup = true;
      title = line;
      return { category: null, subtype: null, title, newGroup, mixed: true };
    } else {
      if (/听力理解|listening comprehension|^听力$|^listening$/i.test(line)) category = 'listening';
      else if (/阅读理解|reading comprehension|^阅读$|^reading$/i.test(line)) category = 'reading';
      else if (/写作|作文|^writing$|^composition$/i.test(line)) category = 'writing';
      else if (/翻译|^translation$|汉译英/i.test(line)) category = 'translation';
      else if (/^(?:part|section)\b/i.test(line)) {
        if (/\blistening\b/i.test(line)) category = 'listening';
        else if (/\breading\b/i.test(line)) category = 'reading';
        else if (/\bwriting\b/i.test(line)) category = 'writing';
        else if (/\btranslation\b/i.test(line)) category = 'translation';
      } else if (/^directions?\b/i.test(line)) {
        if (/\bwrite\b|\bessay\b|作文/i.test(line)) category = 'writing';
        else if (/\btranslate\b|翻译/i.test(line)) category = 'translation';
      }
    }

    const sectionMatch = line.match(/^section\s*([A-C])\b/i);
    if (sectionMatch) {
      const letter = sectionMatch[1].toUpperCase();
      const baseCategory = category || ctx.category;
      if (baseCategory === 'listening') {
        subtype = { A: 'conversation', B: 'listening-passage', C: 'lecture' }[letter];
      } else if (baseCategory === 'reading') {
        subtype = { A: 'banked-cloze', B: 'matching', C: 'careful-reading' }[letter];
      } else if (baseCategory === 'writing') {
        subtype = 'essay';
      }
      if (subtype) newGroup = true;
      if (subtype) title = subtypeName(subtype);
    }

    if (/长对话|conversations?\b|dialogues?\b/i.test(line)) subtype = subtype || 'conversation';
    if (/听力篇章|listening passages?\b/i.test(line)) subtype = subtype || 'listening-passage';
    if (/讲座|讲话|lectures?\b|talks?\b/i.test(line)) subtype = subtype || 'lecture';
    if (/选词填空|banked cloze|word bank/i.test(line)) subtype = subtype || 'banked-cloze';
    if (/长篇阅读|信息匹配|段落匹配|matching/i.test(line)) subtype = subtype || 'matching';
    if (/仔细阅读|careful reading/i.test(line)) subtype = subtype || 'careful-reading';
    if (/应用文|书信|信件|\bletter\b|\bemail\b|e-mail/i.test(line)) subtype = subtype || 'letter';
    if (/图表作文|图表|\bchart\b|\bgraph\b/i.test(line)) subtype = subtype || 'chart';
    if (/\bwriting\b|作文|写作|议论文|\bessay\b|composition/i.test(line)) subtype = subtype || 'essay';

    if (!category && subtype) category = categoryForSubtype(subtype);
    if (category && !subtype) {
      if (category === 'writing') subtype = 'essay';
    }

    const conversation = line.match(/^(?:conversation|dialogue)\s*([0-9]+|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten)?\b/i);
    if (conversation) {
      category = 'listening';
      subtype = 'conversation';
      newGroup = true;
      title = line;
    }
    const lecture = line.match(/^(?:lecture|talk)\s*([0-9]+|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten)?\b/i);
    if (lecture) {
      category = 'listening';
      subtype = 'lecture';
      newGroup = true;
      title = line;
    }
    const passage = line.match(/^passage\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/i);
    if (passage) {
      if (ctx.category === 'listening') subtype = 'listening-passage';
      else if (ctx.category === 'reading') subtype = 'careful-reading';
      newGroup = true;
      title = line;
    }

    if (!category && !subtype && !newGroup && !title) return null;
    if (category || subtype) {
      newGroup = true;
      if (!title && subtype) title = subtypeName(subtype);
    }
    return { category, subtype, title, newGroup, keepLine: /^directions?\b/i.test(line) };
  }

  function isQuestionStart(line, ctx) {
    if (ctx.category === 'writing' || ctx.category === 'translation') return null;
    const m = String(line || '').match(/^\s*(?:Question\s*)?(\d{1,3})\s*[.、．)）]\s*(.*)$/i);
    if (!m) return null;
    const n = Number(m[1]);
    if (n < 1 || n > 200) return null;
    return { number: n, rest: m[2] || '' };
  }

  function isQuestionRangeLine(line) {
    return /^\s*Questions?\s+\d{1,3}\s*(?:to|[-–—~至])\s*\d{1,3}\s+(?:are|is)\s+based on/i.test(line) ||
      /^\s*Questions?\s+\d{1,3}\s*(?:to|[-–—~至])\s*\d{1,3}\s*[.、:：]?\s*$/i.test(line);
  }

  function looksLikeAnswerKeyLine(line) {
    const s = String(line || '').trim();
    if (!s || s.length > 300 || /[?？]/.test(s)) return false;
    if (/\d{1,3}\s*[-–—~至]\s*\d{1,3}\s*[:：]?\s*[A-P][A-P\s]{1,}/.test(s)) return true;
    const re = /(?:^|\s)(\d{1,3})\s*[.、．:：)）]?\s*([A-P])(?=\s|$)/g;
    let count = 0;
    while (re.exec(s)) count++;
    return count >= 2;
  }

  function collectGroupBody(lines) {
    const passageLines = [];
    const sharedOptions = [];
    let audio = '';
    let optionBuffer = null;
    for (const raw of lines) {
      const line = String(raw || '').trim();
      if (!line) {
        if (passageLines.length && passageLines[passageLines.length - 1] !== '') passageLines.push('');
        continue;
      }
      const audioMatch = line.match(/^(?:\[音频\]|音频|audio)\s*[:：]?\s+(.+)$/i);
      if (audioMatch) {
        audio = audioMatch[1].trim();
        continue;
      }
      const inline = splitInlineOptions(line);
      if (inline && inline.options.length >= 2 && !inline.prefix) {
        mergeOptions(sharedOptions, inline.options);
        optionBuffer = null;
        continue;
      }
      const single = parseStandaloneOption(line);
      if (single && inline == null) {
        const found = sharedOptions.find(x => x.key === single.key);
        if (found) {
          if (!found.text) found.text = single.text;
        } else {
          sharedOptions.push({ key: single.key, text: single.text });
        }
        optionBuffer = single;
        continue;
      }
      if (optionBuffer) {
        // 上一行是单独选项，当前行是它的续行
        const found = sharedOptions.find(x => x.key === optionBuffer.key);
        if (found && !/^[A-P]\s*[.、．)）]/.test(line)) {
          found.text = (found.text ? found.text + ' ' : '') + line;
          continue;
        }
      }
      passageLines.push(line);
    }
    sharedOptions.sort((a, b) => OPTION_LETTERS.indexOf(a.key) - OPTION_LETTERS.indexOf(b.key));
    return { passage: passageLines.join('\n').trim(), sharedOptions, audio };
  }

  function parseQuestionBody(lines) {
    let answerRaw = '';
    let answerSegments = [];
    let explanationSegments = [];
    const bodyLines = [];
    let mode = 'body'; // body | answer | explanation

    for (const raw of lines) {
      let line = String(raw == null ? '' : raw).trim();
      if (!line) {
        if (mode === 'body') bodyLines.push('');
        else if (mode === 'answer') answerSegments.push('');
        else explanationSegments.push('');
        continue;
      }

      // 同一行同时出现“答案：A 解析：……”（注意不能用非贪婪正则从行首切）
      const expPos = line.search(/(?:【\s*)?(?:答案)?(?:解析|答案解析|试题解析|详解)\s*(?:】)?\s*[:：]?/i);
      if (expPos > 0) {
        const prefix = line.slice(0, expPos).trim();
        const explanation = line.slice(expPos).replace(/^(?:【\s*)?(?:答案)?(?:解析|答案解析|试题解析|详解)\s*(?:】)?\s*[:：]?\s*/i, '').trim();
        if (isAnswerMarker(prefix) || /^[A-P]$/i.test(prefix) || /^[A-P]\s*[.、．)）]/.test(prefix)) {
          if (isAnswerMarker(prefix)) answerRaw = markerValue(prefix, 'answer');
          else answerRaw = extractChoiceKey(prefix);
          if (explanation) explanationSegments.push(explanation);
          mode = 'explanation';
          continue;
        }
      }

      if (isAnswerMarker(line)) {
        const value = markerValue(line, 'answer');
        if (mode === 'body') answerRaw = value;
        else answerSegments.push(value);
        mode = 'answer';
        continue;
      }
      if (isExplanationMarker(line)) {
        explanationSegments.push(markerValue(line, 'explanation'));
        mode = 'explanation';
        continue;
      }

      if (mode === 'answer') {
        // 答案行后面紧跟 A. B. C. 选项，说明答案部分已经结束（少见格式）
        if (splitInlineOptions(line) || parseStandaloneOption(line)) {
          mode = 'body';
        } else {
          answerSegments.push(line);
          continue;
        }
      }
      if (mode === 'explanation') {
        explanationSegments.push(line);
        continue;
      }
      bodyLines.push(line);
    }

    // 解析 body：题干 + 选项
    const stemParts = [];
    const options = [];
    let optionMode = false;
    let currentOption = null;

    for (const line of bodyLines) {
      if (!line.trim()) {
        if (optionMode) continue;
        if (stemParts.length) stemParts.push('');
        continue;
      }
      const inline = splitInlineOptions(line);
      if (inline && inline.options.length) {
        if (!optionMode && inline.prefix) stemParts.push(inline.prefix);
        mergeOptions(options, inline.options);
        optionMode = true;
        currentOption = options[options.length - 1] || null;
        continue;
      }
      const single = parseStandaloneOption(line);
      if (single) {
        const found = options.find(x => x.key === single.key);
        if (!found) options.push({ key: single.key, text: single.text });
        else if (!found.text) found.text = single.text;
        optionMode = true;
        currentOption = options.find(x => x.key === single.key) || null;
        continue;
      }
      if (optionMode && currentOption) {
        // 选项的续行
        if (!isAnswerMarker(line) && !isExplanationMarker(line)) {
          currentOption.text = (currentOption.text ? currentOption.text + ' ' : '') + line.trim();
          continue;
        }
      }
      if (!optionMode) stemParts.push(line);
      else stemParts.push(line);
    }

    let answer = '';
    let answerText = '';
    if (options.length >= 2) {
      answer = extractChoiceKey(answerRaw);
      if (!answer && answerSegments.length) answer = extractChoiceKey(answerSegments[0]);
    } else {
      answerText = [answerRaw, ...answerSegments].filter(Boolean).join('\n').trim();
      answer = extractChoiceKey(answerText);
      if (answer && /^[A-P]$/.test(answer) && /^[A-P]\s*$/.test(answerText.trim())) {
        // 无选项但答案是字母，保留为答案键，交给后续使用
      }
    }

    return {
      stem: stemParts.join('\n').trim(),
      options,
      answer,
      answerText,
      explanation: explanationSegments.join('\n').trim()
    };
  }

  function inferCategoryForGroup(group) {
    if (group.category) return group.category;
    const title = (group.title || '').toLowerCase();
    const text = [
      group.title || '',
      (group.passage || '').slice(0, 1200),
      ...(group.questions || []).slice(0, 3).map(q => q.stem || '')
    ].join('\n');
    const low = text.toLowerCase();

    if (/写作与翻译|writing\s*(?:and|&)\s*translation/.test(low)) return null;
    if (/(?:^|\n)\s*(?:directions?\s*:)?[^\n]*\bwrite\b[^\n]*(?:essay|composition|letter|words?)/i.test(text) ||
      /写作|作文|write an essay|writing\s*\(/i.test(title)) return 'writing';
    if (/\btranslate\b|translation|汉译英|翻译/i.test(title) && !/阅读理解/.test(title)) return 'translation';
    if (/听力|listening|conversation|dialogue|lecture|talk|听力篇章|长对话|讲座|讲话/i.test(title)) return 'listening';
    if (/阅读理解|reading|选词填空|长篇阅读|仔细阅读|banked cloze|careful reading/i.test(title)) return 'reading';
    if (/conversation|dialogue|lecture|listening|heard|听力|长对话|讲座|讲话/i.test(low.slice(0, 600))) return 'listening';
    if (/\btranslate\b|translation|汉译英|翻译/i.test(low)) return 'translation';
    if (/write an essay|writing|作文|写作/i.test(low) && !(group.questions || []).some(q => q.options && q.options.length >= 2)) return 'writing';
    if ((group.questions || []).some(q => q.options && q.options.length >= 2)) return 'reading';
    return 'reading';
  }

  function inferSubtypeForGroup(group) {
    if (group.subtype) return group.subtype;
    const cat = group.category;
    const title = (group.title || '').toLowerCase();
    const stems = (group.questions || []).map(q => q.stem || '').join('\n').toLowerCase();
    if (cat === 'listening') {
      if (/conversation|dialogue|长对话|对话/.test(title + stems)) return 'conversation';
      if (/lecture|talk|讲座|讲话/.test(title + stems)) return 'lecture';
      return 'listening-passage';
    }
    if (cat === 'reading') {
      if (/matching|长篇阅读|信息匹配|paragraph/.test(title + stems)) return 'matching';
      if (/banked|cloze|选词填空/.test(title) || /_{2,}/.test(stems) ||
        (group.sharedOptions && group.sharedOptions.length >= 8)) return 'banked-cloze';
      return 'careful-reading';
    }
    if (cat === 'writing') {
      if (/letter|email|书信|应用文/.test(title + stems)) return 'letter';
      if (/chart|graph|图表/.test(title + stems)) return 'chart';
      return 'essay';
    }
    if (cat === 'translation') {
      if (/culture|文化/.test(title + stems)) return 'culture';
      if (/economy|economic|经济/.test(title + stems)) return 'economy';
      return 'society';
    }
    return null;
  }

  function defaultGroupTitle(group) {
    if (group.title) return group.title;
    if (group.subtype) return subtypeName(group.subtype);
    return categoryName(group.category) + '练习';
  }

  function finalizeGroup(group, options) {
    options = options || {};
    if (!group.questions) group.questions = [];

    if (!group.questions.length && (group.category === 'writing' || group.category === 'translation') && group.lines && group.lines.length) {
      const parsed = parseQuestionBody(group.lines);
      if (parsed.stem || parsed.answerText) {
        group.questions.push({
          number: 1,
          stem: parsed.stem,
          options: [],
          answer: '',
          answerText: parsed.answerText,
          explanation: parsed.explanation
        });
      }
    }

    const body = collectGroupBody(group.lines || []);
    if (!group.passage && body.passage) group.passage = body.passage;
    if (!group.audio && body.audio) group.audio = body.audio;
    if ((!group.sharedOptions || !group.sharedOptions.length) && body.sharedOptions.length) {
      group.sharedOptions = body.sharedOptions;
    }

    for (const q of group.questions) {
      if (!q.options) q.options = [];
      if (q.stem == null) q.stem = '';
      q.stem = String(q.stem).trim();
      q.explanation = String(q.explanation || '').trim();
      q.answerText = String(q.answerText || '').trim();
      const hasShared = !!(group.sharedOptions && group.sharedOptions.length >= 2);
      if (isChoiceQuestion(q) || hasShared) {
        q.answer = extractChoiceKey(q.answer) || extractChoiceKey(q.answerText);
        q.answerText = '';
        if (!q.answer && q.explanation) {
          const fromExp = q.explanation.match(/(?:答案|answer)\s*[:：]?\s*([A-P])\b/i);
          if (fromExp) q.answer = fromExp[1].toUpperCase();
        }
      }
    }

    group.questions = group.questions.filter(q => q.stem || q.answerText || (q.options && q.options.length));
    if (!group.questions.length && !group.passage) return null;

    if (!group.category) group.category = inferCategoryForGroup(group);
    if (!group.category) return null;
    if (!group.subtype) group.subtype = inferSubtypeForGroup(group);
    if (group.category === 'writing' && !group.subtype) group.subtype = 'essay';
    if (group.category === 'translation' && !group.subtype) group.subtype = 'society';

    // 信息匹配题常把 A–G 段落写在题目之前，容易被当成“共享选项”。
    // 如果选项文本很长，就把它们还原成带段落标签的文章。
    if (group.subtype === 'matching' && group.sharedOptions && group.sharedOptions.length >= 5 &&
      group.sharedOptions.filter(o => o.text && o.text.length > 20).length >= Math.max(4, Math.floor(group.sharedOptions.length * 0.6))) {
      const block = group.sharedOptions.map(o => o.key + '. ' + o.text).join('\n\n');
      if (!group.passage) group.passage = block;
      else if (!group.passage.includes(group.sharedOptions[0].text.slice(0, 40))) group.passage = group.passage + '\n\n' + block;
      group.sharedOptions = group.sharedOptions.map(o => ({ key: o.key, text: o.key + ' 段' }));
    }

    group.title = defaultGroupTitle(group);
    group.passage = String(group.passage || '').trim();
    if (group.category === 'writing' || group.category === 'translation') {
      // 写作/翻译的参考答案不属于“阅读文章”，避免在页面上重复展示。
      group.passage = '';
    }
    if (group.category === 'listening') group.transcript = group.passage;

    for (const q of group.questions) {
      q.category = group.category;
      q.subtype = group.subtype;
      if (!q.number) q.number = group.questions.indexOf(q) + 1;
      if (!q.id) {
        const sig = [group.category, q.number, q.stem, (q.options || []).map(o => o.key + o.text).join('|')].join('||');
        q.id = makeId('q', sig);
      }
      if (!q.answer) q.answer = '';
      if (!q.answerText) q.answerText = '';
    }

    group.passage = group.passage.replace(/\n{3,}/g, '\n\n');
    if (!group.id) {
      const sig = [group.category, group.subtype, group.title, (group.questions[0] && group.questions[0].stem) || '', group.passage.slice(0, 120)].join('||');
      group.id = makeId('g', sig);
    }
    group.source = group.source || options.source || 'text';
    group.createdAt = group.createdAt || Date.now();
    return group;
  }

  function parseAnswerKeyLines(lines, groups) {
    const all = [];
    for (const g of groups) for (const q of g.questions) all.push(q);
    const entries = [];
    for (const raw of lines) {
      const line = String(raw || '').trim();
      if (!line) continue;
      // 1-5 ABCDA / 1-5: A B C D A
      const rangeRe = /(\d{1,3})\s*[-–—~至]\s*(\d{1,3})\s*[:：]?\s*([A-P][A-P\s]{1,})/g;
      let rm;
      while ((rm = rangeRe.exec(line))) {
        const start = Number(rm[1]);
        const end = Number(rm[2]);
        const letters = rm[3].replace(/\s+/g, '').split('');
        if (end >= start && letters.length) {
          for (let i = 0; i <= end - start && i < letters.length; i++) {
            entries.push({ number: start + i, answer: letters[i].toUpperCase() });
          }
        }
      }
      // 1. A 2. B ...
      const pairRe = /(\d{1,3})\s*[.、．:：)）]\s*([A-P])(?![A-Za-z])/g;
      let pm;
      while ((pm = pairRe.exec(line))) entries.push({ number: Number(pm[1]), answer: pm[2].toUpperCase() });
      // 1 A 2 B（无标点）
      if (!pairRe.test(line) && /\d\s+[A-P]/.test(line)) {
        const loose = /(\d{1,3})\s+([A-P])(?![A-Za-z])/g;
        let lm;
        while ((lm = loose.exec(line))) entries.push({ number: Number(lm[1]), answer: lm[2].toUpperCase() });
      }
    }
    let applied = 0;
    let matched = 0;
    for (const e of entries) {
      const matches = all.filter(q => Number(q.number) === e.number &&
        q.category !== 'writing' && q.category !== 'translation');
      if (matches.length) matched++;
      for (const q of matches) {
        if (!q.answer) {
          q.answer = e.answer;
          q.answerSource = 'key';
          applied++;
        }
      }
    }
    return { entries, applied, matched };
  }

  function parseText(text, opts) {
    opts = opts || {};
    const raw = normalizeSpace(text);
    if (!raw) return { bank: { version: 1, groups: [], meta: { name: '空题库' } }, warnings: ['没有可解析的内容'], groups: [] };
    const lines = raw.split('\n');
    const groups = [];
    const warnings = [];
    const keyLines = [];
    let ctx = { category: null, subtype: null };
    let group = null;
    let currentQ = null;
    let pendingTitle = '';
    let answerKeyMode = false;
    let prelude = '';

    function ensureGroup() {
      if (!group) {
        group = {
          title: pendingTitle || '',
          category: ctx.category,
          subtype: ctx.subtype,
          passage: '',
          lines: [],
          questions: [],
          sharedOptions: []
        };
        pendingTitle = '';
      }
      return group;
    }

    function flushQuestion() {
      if (!currentQ) return;
      const parsed = parseQuestionBody(currentQ.lines);
      const q = {
        number: currentQ.number,
        stem: parsed.stem,
        options: parsed.options,
        answer: parsed.answer,
        answerText: parsed.answerText,
        explanation: parsed.explanation
      };
      if (!q.stem && !q.answerText) q.stem = currentQ.rest || '';
      const g = ensureGroup();
      g.questions.push(q);
      currentQ = null;
    }

    function flushGroup() {
      flushQuestion();
      if (!group) return;
      const finalized = finalizeGroup(group, { source: opts.source || 'text' });
      if (finalized && (finalized.questions.length || finalized.passage)) groups.push(finalized);
      group = null;
    }

    for (let i = 0; i < lines.length; i++) {
      const original = lines[i];
      const line = original.trim();
      if (!line) {
        if (group) {
          if (currentQ) currentQ.lines.push('');
          else group.lines.push('');
        }
        continue;
      }

      // 跳过常见页眉页脚
      if (/^第\s*\d+\s*页\s*(?:共\s*\d+\s*页)?$/.test(line) ||
        /^-\s*\d+\s*-$/.test(line) ||
        /^Page\s+\d+(\s+of\s+\d+)?$/i.test(line)) continue;

      if (isAnswerKeyHeading(line)) {
        flushGroup();
        answerKeyMode = true;
        continue;
      }

      const heading = classifyHeading(original, ctx);
      if (heading && !heading.answerKey) {
        if (answerKeyMode) answerKeyMode = false;
        if (heading.category || heading.subtype || heading.newGroup || heading.title) {
          flushGroup();
          if (heading.mixed) {
            ctx.category = null;
            ctx.subtype = null;
          } else {
            if (heading.category) {
              if (heading.category !== ctx.category) ctx.subtype = null;
              ctx.category = heading.category;
            }
            if (heading.subtype) ctx.subtype = heading.subtype;
            if (!ctx.category && ctx.subtype) ctx.category = categoryForSubtype(ctx.subtype);
          }
          pendingTitle = heading.title || (ctx.subtype ? subtypeName(ctx.subtype) : '');
          if (heading.keepLine) {
            ensureGroup();
            group.lines.push(line);
          }
          continue;
        }
      }

      if (answerKeyMode) {
        keyLines.push(line);
        continue;
      }

      if (isQuestionRangeLine(line)) {
        if (group && (group.questions.length || currentQ)) {
          flushGroup();
        }
        ensureGroup();
        group.lines.push(line);
        continue;
      }

      // 有些试卷没有“参考答案”小标题，直接在文末写“1.A 2.B 3.C”。
      if (group && (group.questions.length || currentQ) && looksLikeAnswerKeyLine(line)) {
        flushGroup();
        keyLines.push(line);
        answerKeyMode = true;
        continue;
      }

      const qStart = isQuestionStart(line, ctx);
      if (qStart) {
        ensureGroup();
        flushQuestion();
        currentQ = { number: qStart.number, rest: qStart.rest, lines: [qStart.rest] };
        continue;
      }

      if (!ctx.category && !ctx.subtype && !group) {
        // 试卷开头/页眉，暂时忽略，避免污染第一篇文章
        if (line.length < 120 && !/[。.!?？]/.test(line)) prelude = line;
        continue;
      }

      ensureGroup();
      if (currentQ) currentQ.lines.push(line);
      else group.lines.push(line);
    }

    flushGroup();

    if (answerKeyMode || keyLines.length) {
      const keyResult = parseAnswerKeyLines(keyLines, groups);
      if (keyLines.length && !keyResult.matched) {
        warnings.push('检测到答案区，但没有匹配到题目编号，请检查答案格式。');
      }
    }

    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi];
      if (!g.questions.length) {
        warnings.push('第 ' + (gi + 1) + ' 组「' + g.title + '」没有识别到题目。');
        continue;
      }
      const missing = g.questions.filter(q => {
        if (g.category === 'writing' || g.category === 'translation') return false;
        return !q.answer && !(g.sharedOptions && g.sharedOptions.length);
      });
      if (missing.length) {
        warnings.push('第 ' + (gi + 1) + ' 组有 ' + missing.length + ' 题缺少答案（可导入后到“题库”导出补全）。');
      }
      const noOptions = g.questions.filter(q => {
        if (g.category === 'writing' || g.category === 'translation') return false;
        return !(q.options && q.options.length >= 2) && !(g.sharedOptions && g.sharedOptions.length >= 2);
      });
      if (noOptions.length) {
        warnings.push('第 ' + (gi + 1) + ' 组有 ' + noOptions.length + ' 题没有识别到选项。');
      }
    }

    if (!groups.length) warnings.push('未能识别出题目。请确认题目编号形如“1.”，答案形如“答案：A”。');
    return {
      bank: {
        version: 1,
        groups,
        meta: { name: opts.name || '导入题库', createdAt: Date.now(), source: opts.source || 'text' }
      },
      groups,
      warnings,
      stats: bankStats({ groups })
    };
  }

  /* ------------------------------------------------------------------ */
  /* JSON 题库规范化                                                     */
  /* ------------------------------------------------------------------ */

  function normalizeOptions(raw) {
    if (!raw) return [];
    let list = [];
    if (Array.isArray(raw)) {
      if (raw.length && typeof raw[0] === 'object' && raw[0] !== null) {
        list = raw.map((o, i) => {
          if (Array.isArray(o)) return { key: OPTION_LETTERS[i], text: String(o[0] == null ? '' : o[0]) };
          const key = o.key || o.label || o.letter || o.id || OPTION_LETTERS[i];
          const text = o.text != null ? o.text : (o.value != null ? o.value : (o.content != null ? o.content : ''));
          return { key: String(key).replace(/[^A-Pa-p]/g, '').toUpperCase() || OPTION_LETTERS[i], text: String(text) };
        });
      } else {
        list = raw.map((text, i) => ({ key: OPTION_LETTERS[i], text: String(text == null ? '' : text) }));
      }
    } else if (typeof raw === 'object') {
      list = Object.keys(raw).map((key, i) => ({
        key: /^[A-Pa-p]$/.test(key) ? key.toUpperCase() : OPTION_LETTERS[i],
        text: String(raw[key] == null ? '' : raw[key])
      }));
    } else if (typeof raw === 'string') {
      const inline = splitInlineOptions(raw);
      if (inline && inline.options.length) list = inline.options;
    }
    // 处理 "A. xxx" 这种带前缀的选项文本
    list = list.map((o, i) => {
      const key = (o.key || OPTION_LETTERS[i]).toUpperCase();
      let text = String(o.text || '').trim();
      const m = text.match(/^[A-P]\s*[.、．)）]\s*(.*)$/);
      if (m) text = m[1].trim();
      return { key, text };
    }).filter(o => o.text !== '' || list.length > 0);
    const seen = new Set();
    list = list.filter(o => {
      if (!/^[A-P]$/.test(o.key) || seen.has(o.key)) return false;
      seen.add(o.key);
      return true;
    });
    list.sort((a, b) => OPTION_LETTERS.indexOf(a.key) - OPTION_LETTERS.indexOf(b.key));
    return list;
  }

  function normalizeAnswer(raw, options) {
    if (raw == null) return { answer: '', answerText: '' };
    if (Array.isArray(raw)) raw = raw.join(' ');
    if (typeof raw === 'number' && options && options[raw]) return { answer: options[raw].key, answerText: '' };
    const str = String(raw).trim();
    if (!str) return { answer: '', answerText: '' };
    if (/^[A-P]$/i.test(str)) return { answer: str.toUpperCase(), answerText: '' };
    const key = extractChoiceKey(str);
    if (key && options && options.some(o => o.key === key)) return { answer: key, answerText: '' };
    if (options && options.length) {
      const byText = options.find(o => o.text && (o.text === str || str.includes(o.text)));
      if (byText) return { answer: byText.key, answerText: '' };
    }
    return { answer: key || '', answerText: str };
  }

  function normalizeQuestion(raw, groupDefaults) {
    raw = raw || {};
    groupDefaults = groupDefaults || {};
    const options = normalizeOptions(raw.options || raw.choices || raw.answersOptions || []);
    let answerRaw = raw.answer != null ? raw.answer : (raw.correctAnswer != null ? raw.correctAnswer : raw.correct);
    let answerText = raw.answerText || raw.reference || raw.sampleAnswer || raw.modelAnswer || raw.translation || '';
    let answer = '';
    if (answerRaw != null && answerRaw !== '') {
      const norm = normalizeAnswer(answerRaw, options);
      answer = norm.answer;
      if (!answerText) answerText = norm.answerText;
    }
    if (!answer && answerText && options.length) {
      const norm = normalizeAnswer(answerText, options);
      if (norm.answer) {
        answer = norm.answer;
        answerText = '';
      }
    }
    let stem = raw.stem != null ? raw.stem : (raw.question != null ? raw.question : (raw.text != null ? raw.text : (raw.prompt || '')));
    if (Array.isArray(stem)) stem = stem.join('\n');
    return {
      id: raw.id || '',
      number: Number(raw.number || raw.no || raw.index || groupDefaults.nextNumber || 1),
      stem: String(stem || '').trim(),
      stemZh: String(raw.stemZh || raw.stemTranslation || '').trim(),
      options,
      optionsZh: raw.optionsZh || raw.optionTranslations || null,
      answer: String(answer || '').toUpperCase(),
      answerText: String(answerText || '').trim(),
      explanation: String(raw.explanation || raw.analysis || raw.parse || raw.note || '').trim(),
      category: groupDefaults.category || normalizeCategory(raw.category) || '',
      subtype: groupDefaults.subtype || normalizeSubtype(raw.subtype, groupDefaults.category) || '',
      audio: raw.audio || raw.audioUrl || '',
      source: raw.source || ''
    };
  }

  function normalizeGroup(raw, defaults) {
    raw = raw || {};
    defaults = defaults || {};
    let category = normalizeCategory(raw.category || raw.type || raw.section || raw.part || defaults.category);
    let subtype = normalizeSubtype(raw.subtype || raw.questionType || raw.type, category);
    if (subtype && !category) category = categoryForSubtype(subtype);
    if (subtype && category && categoryForSubtype(subtype) !== category) {
      // 子类信息更具体，以子类为准
      category = categoryForSubtype(subtype);
    }

    let questionsRaw = raw.questions || raw.items || raw.questionsList || [];
    if (!Array.isArray(questionsRaw)) questionsRaw = [];
    const passage = raw.passage != null ? raw.passage : (raw.transcript != null ? raw.transcript : (raw.article != null ? raw.article : (raw.text || '')));
    const sharedOptions = normalizeOptions(raw.sharedOptions || raw.wordBank || raw.bank || raw.optionBank || []);
    const group = {
      id: raw.id || '',
      title: String(raw.title || raw.name || raw.heading || '').trim(),
      category,
      subtype,
      passage: Array.isArray(passage) ? passage.join('\n') : String(passage || '').trim(),
      transcript: String(raw.transcript || '').trim(),
      sharedOptions,
      audio: raw.audio || raw.audioUrl || '',
      source: raw.source || defaults.source || 'json',
      questions: []
    };
    if (!group.passage && group.transcript) group.passage = group.transcript;

    let next = 1;
    for (const rq of questionsRaw) {
      const q = normalizeQuestion(rq, {
        category, subtype,
        nextNumber: next++
      });
      if (!q.number || Number.isNaN(q.number)) q.number = next - 1;
      group.questions.push(q);
    }

    if (!group.questions.length && (category === 'writing' || category === 'translation')) {
      const prompt = raw.prompt || raw.stem || raw.passage || raw.text || '';
      if (prompt) {
        group.questions.push(normalizeQuestion({
          number: 1,
          stem: prompt,
          answer: '',
          answerText: raw.answerText || raw.reference || raw.sampleAnswer || raw.modelAnswer || '',
          explanation: raw.explanation || raw.analysis || ''
        }, { category, subtype, nextNumber: 1 }));
      }
    }

    if (!category) category = inferCategoryForGroup(group);
    group.category = category;
    if (!subtype) subtype = inferSubtypeForGroup(group);
    group.subtype = subtype;
    if (!group.title) group.title = defaultGroupTitle(group);

    for (const q of group.questions) {
      q.category = group.category;
      q.subtype = group.subtype;
      if (!q.id) {
        q.id = makeId('q', [group.category, q.number, q.stem, (q.options || []).map(o => o.key + o.text).join('|')].join('||'));
      }
    }
    if (!group.id) {
      group.id = makeId('g', [group.category, group.subtype, group.title, (group.questions[0] && group.questions[0].stem) || '', group.passage.slice(0, 120)].join('||'));
    }
    return finalizeGroup(group, { source: group.source });
  }

  function groupFlatQuestions(questions, defaults) {
    const map = new Map();
    for (const raw of questions) {
      const category = normalizeCategory(raw.category || raw.type || defaults.category) || 'reading';
      const subtype = normalizeSubtype(raw.subtype || raw.questionType, category);
      const key = raw.groupId || raw.group || raw.groupTitle || raw.passage || raw.transcript ||
        (category + '|' + (subtype || ''));
      if (!map.has(key)) {
        map.set(key, {
          title: raw.groupTitle || raw.group || raw.title || '',
          category, subtype,
          passage: raw.passage || raw.transcript || '',
          transcript: raw.transcript || '',
          sharedOptions: raw.sharedOptions || raw.wordBank || [],
          audio: raw.audio || raw.audioUrl || '',
          source: raw.source || defaults.source || 'json',
          questions: []
        });
      }
      map.get(key).questions.push(raw);
    }
    return Array.from(map.values()).map(g => normalizeGroup(g, defaults)).filter(Boolean);
  }

  function extractRawGroups(input) {
    if (!input) return [];
    if (input.bank && input.bank.groups) return input.bank.groups;
    if (input.data && input.data.groups) return input.data.groups;
    if (Array.isArray(input.groups)) return input.groups;
    if (Array.isArray(input)) {
      if (input.some(x => x && Array.isArray(x.questions))) return input;
      if (input.some(x => x && x.groups)) return input.flatMap(x => x.groups || []);
      const flat = input.filter(x => x && (x.stem || x.question || x.prompt));
      if (flat.length) return flat;
      return input;
    }
    if (Array.isArray(input.questions)) return input.questions;
    if (Array.isArray(input.items)) return input.items;

    const categoryKeys = ['listening', 'reading', 'writing', 'translation', '听力', '阅读', '写作', '翻译'];
    const found = [];
    for (const key of categoryKeys) {
      if (Array.isArray(input[key])) {
        for (const item of input[key]) {
          if (item && Array.isArray(item.questions)) found.push(Object.assign({ category: key }, item));
          else found.push(Object.assign({ category: key, questions: [item] }));
        }
      } else if (input[key] && Array.isArray(input[key].questions)) {
        found.push(Object.assign({ category: key }, input[key]));
      }
    }
    if (found.length) return found;
    if (Array.isArray(input.sections)) return input.sections;
    return [];
  }

  function normalizeBank(input, opts) {
    opts = opts || {};
    const warnings = [];
    let groups = [];
    const rawGroups = extractRawGroups(input);
    if (!rawGroups.length) {
      return {
        bank: { version: 1, groups: [], meta: { name: opts.name || '空题库' } },
        warnings: ['JSON 中未找到题目数组（支持 groups / questions / listening 等字段）。'],
        groups: []
      };
    }
    // 若数组里明显是扁平题目
    const isFlat = rawGroups.every(x => x && !Array.isArray(x.questions) && (x.stem || x.question || x.prompt));
    if (isFlat) {
      groups = groupFlatQuestions(rawGroups, { source: opts.source || 'json' });
    } else {
      for (const raw of rawGroups) {
        if (!raw || typeof raw !== 'object') continue;
        const g = normalizeGroup(raw, { source: opts.source || 'json' });
        if (g) groups.push(g);
      }
    }

    for (const g of groups) {
      for (const q of g.questions) {
        if ((g.category === 'reading' || g.category === 'listening') && !q.answer && !(g.sharedOptions && g.sharedOptions.length)) {
          warnings.push('「' + g.title + '」第 ' + q.number + ' 题缺少答案。');
        }
        if ((g.category === 'reading' || g.category === 'listening') && !(q.options && q.options.length >= 2) && !(g.sharedOptions && g.sharedOptions.length >= 2)) {
          warnings.push('「' + g.title + '」第 ' + q.number + ' 题缺少选项。');
        }
      }
    }
    return {
      bank: {
        version: 1,
        groups,
        meta: Object.assign({ name: (input && input.meta && input.meta.name) || opts.name || '导入题库', createdAt: Date.now() }, input && input.meta ? input.meta : {})
      },
      groups,
      warnings,
      stats: bankStats({ groups })
    };
  }

  function parseAny(text, opts) {
    const s = String(text || '').trim();
    if (!s) return parseText('', opts);
    if (s[0] === '{' || s[0] === '[') {
      try {
        const obj = JSON.parse(s);
        const result = normalizeBank(obj, opts);
        result.sourceType = 'json';
        return result;
      } catch (err) {
        // 如果不是合法 JSON，继续按文本解析
        const result = parseText(text, opts);
        result.sourceType = 'text';
        result.warnings.unshift('JSON 解析失败（' + err.message + '），已改按文本格式解析。');
        return result;
      }
    }
    const result = parseText(text, opts);
    result.sourceType = 'text';
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* 统计                                                                */
  /* ------------------------------------------------------------------ */

  function bankStats(bank) {
    const groups = bank && bank.groups ? bank.groups : [];
    const byCategory = {};
    const bySubtype = {};
    let total = 0;
    for (const g of groups) {
      byCategory[g.category] = (byCategory[g.category] || 0) + g.questions.length;
      bySubtype[g.subtype] = (bySubtype[g.subtype] || 0) + g.questions.length;
      total += g.questions.length;
    }
    return { total, groups: groups.length, byCategory, bySubtype };
  }

  return {
    CATEGORIES,
    SUBTYPES,
    TOP_CATEGORIES,
    OPTION_LETTERS,
    normalizeCategory,
    normalizeSubtype,
    normalizeOptions,
    normalizeAnswer,
    normalizeBank,
    parseText,
    parseAny,
    bankStats,
    categoryForSubtype,
    categoryName,
    subtypeName,
    extractChoiceKey,
    makeQuestionId: (text) => makeId('q', text),
    hashText,
    _internal: {
      splitInlineOptions,
      parseStandaloneOption,
      parseQuestionBody,
      classifyHeading,
      isQuestionStart,
      inferCategoryForGroup,
      inferSubtypeForGroup,
      parseAnswerKeyLines
    }
  };
});



